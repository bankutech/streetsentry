"""
StreetSentry Vision — Pipeline Orchestrator

Connects ingestion → detection → tracking → calibration → counting → events.
One pipeline instance per camera. Runs in its own thread and emits VehicleEvents
through a callback whenever a tracked vehicle updates or crosses a counting line.
"""

from __future__ import annotations
import logging
import time
import threading
import base64
from typing import Callable
import numpy as np
import cv2
from .config import (
    CameraRegistration, CameraStatus, SourceType,
    VehicleEvent, TrackedVehicle,
)
from .detector import YOLODetector
from .tracker import ByteTracker
from .calibration import CameraProjector, bbox_foot_point, setup_default_calibration
from .counter import LineCrossingCounter
from .ingestion import VideoStream

logger = logging.getLogger("streetsentry.pipeline")

# Shared detector instance (model loaded once, used by all pipelines)
_shared_detector: YOLODetector | None = None
_detector_lock = threading.Lock()


def get_shared_detector() -> YOLODetector:
    global _shared_detector
    with _detector_lock:
        if _shared_detector is None:
            _shared_detector = YOLODetector()
        return _shared_detector


class VisionPipeline:
    """
    Full camera-to-event pipeline for one camera feed.

    Architecture:
      VideoStream → YOLODetector → ByteTracker → CameraProjector
        → LineCrossingCounter → VehicleEvent callback
    """

    def __init__(
        self,
        registration: CameraRegistration,
        on_event: Callable[[VehicleEvent], None] | None = None,
        on_frame: Callable[[str, bytes], None] | None = None,
        process_every_n: int = 2,  # process every Nth frame (skip for speed)
    ):
        self.registration = registration
        self.on_event = on_event
        self.on_frame = on_frame  # (camera_id, jpeg_bytes)
        self.process_every_n = process_every_n

        self._stream = VideoStream(registration)
        self._detector = get_shared_detector()
        self._tracker = ByteTracker()
        self._projector = CameraProjector(registration)
        self._counter = LineCrossingCounter(registration.detection_lines)

        # Track state for speed estimation
        self._prev_positions: dict[int, tuple[float, float, float]] = {}  # track_id → (road_x, road_z, time)
        self._tracked_vehicles: dict[int, TrackedVehicle] = {}

        self._running = False
        self._thread: threading.Thread | None = None
        self._frame_index = 0

        # Telemetry
        self.inference_time_ms: float = 0.0
        self.total_detections: int = 0
        self.total_counted: int = 0
        self.active_tracks: int = 0

    def start(self) -> bool:
        """Start the pipeline."""
        # Set up calibration
        if not self.registration.calibration.reference_points:
            setup_default_calibration(self.registration)
        self._projector.calibrate()

        # Start video stream
        if not self._stream.start():
            logger.error("Cannot start pipeline: stream failed for %s", self.registration.camera_id)
            return False

        self._running = True
        self._thread = threading.Thread(
            target=self._process_loop, daemon=True,
            name=f"pipeline-{self.registration.camera_id}",
        )
        self._thread.start()
        logger.info("Vision pipeline started: %s", self.registration.camera_id)
        return True

    def stop(self) -> None:
        self._running = False
        self._stream.stop()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=5.0)
        logger.info("Vision pipeline stopped: %s", self.registration.camera_id)

    @property
    def status(self) -> CameraStatus:
        return self.registration.status

    def get_latest_frame_jpeg(self) -> bytes | None:
        """Get the latest frame as JPEG bytes for streaming to the frontend."""
        frame, _ = self._stream.get_frame()
        if frame is None:
            return None
        _, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
        return buf.tobytes()

    def get_tracked_vehicles(self) -> list[TrackedVehicle]:
        """Current tracked vehicles with road coordinates."""
        return list(self._tracked_vehicles.values())

    def _process_loop(self) -> None:
        """Main processing loop: grab frame → detect → track → project → count → emit."""
        while self._running:
            frame, frame_time = self._stream.get_frame()
            if frame is None:
                time.sleep(0.05)
                continue

            self._frame_index += 1

            # Skip frames for performance (process every Nth)
            if self._frame_index % self.process_every_n != 0:
                # Still stream the raw frame if callback is set
                if self.on_frame and self._frame_index % 3 == 0:
                    _, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 65])
                    self.on_frame(self.registration.camera_id, buf.tobytes())
                time.sleep(0.01)
                continue

            t0 = time.time()

            # 1. Detect
            detections = self._detector.detect(frame)
            self.total_detections += len(detections)

            # 2. Track
            confirmed_tracks = self._tracker.update(detections)
            self.active_tracks = len(confirmed_tracks)

            # 3. Project to road coordinates and estimate speed
            now = time.time()
            current_vehicles: dict[int, TrackedVehicle] = {}

            for track in confirmed_tracks:
                bbox = tuple(track.bbox.tolist())
                road_x, road_z = self._projector.project_bbox(bbox)

                # Estimate speed from previous position
                speed = 0.0
                if track.track_id in self._prev_positions:
                    prev_rx, prev_rz, prev_t = self._prev_positions[track.track_id]
                    dt = now - prev_t
                    if dt > 0.01 and self._projector.is_calibrated:
                        speed = self._projector.estimate_speed(
                            (prev_rx, prev_rz), (road_x, road_z), dt
                        )
                        # Clamp unrealistic speeds (sensor noise)
                        speed = min(speed, 200.0)

                self._prev_positions[track.track_id] = (road_x, road_z, now)

                # 4. Check line crossings
                foot_px, foot_py = bbox_foot_point(bbox)
                crossings = self._counter.check_crossing(track.track_id, foot_px, foot_py)

                vehicle = TrackedVehicle(
                    track_id=track.track_id,
                    class_name=track.class_name,
                    class_id=track.class_id,
                    bbox=bbox,
                    confidence=track.score,
                    road_x=road_x,
                    road_z=road_z,
                    speed_kmh=speed,
                    last_seen=now,
                )

                # Emit crossing events
                for line_id, direction in crossings:
                    vehicle.crossed_lines.add(line_id)
                    vehicle.direction = direction
                    self.total_counted += 1

                    if self.on_event:
                        evt = VehicleEvent(
                            source_type=SourceType.REAL,
                            source_id=self.registration.camera_id,
                            event_type="vehicle.counted",
                            observed_at=frame_time,
                            ingested_at=now,
                            track_id=track.track_id,
                            class_name=track.class_name,
                            class_id=track.class_id,
                            confidence=track.score,
                            road_x=road_x,
                            road_z=road_z,
                            speed_kmh=speed,
                            direction=direction,
                            line_id=line_id,
                        )
                        self.on_event(evt)

                current_vehicles[track.track_id] = vehicle

            # Emit position update events for all tracked vehicles
            if self.on_event:
                for tv in current_vehicles.values():
                    evt = VehicleEvent(
                        source_type=SourceType.REAL,
                        source_id=self.registration.camera_id,
                        event_type="vehicle.update",
                        observed_at=frame_time,
                        ingested_at=now,
                        track_id=tv.track_id,
                        class_name=tv.class_name,
                        class_id=tv.class_id,
                        confidence=tv.confidence,
                        road_x=tv.road_x,
                        road_z=tv.road_z,
                        speed_kmh=tv.speed_kmh,
                        direction=tv.direction,
                    )
                    self.on_event(evt)

            self._tracked_vehicles = current_vehicles
            self.inference_time_ms = (time.time() - t0) * 1000

            # Stream annotated frame
            if self.on_frame:
                annotated = self._annotate_frame(frame, confirmed_tracks)
                _, buf = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 70])
                self.on_frame(self.registration.camera_id, buf.tobytes())

            # Pace the loop
            time.sleep(0.01)

    def _annotate_frame(self, frame: np.ndarray, tracks) -> np.ndarray:
        """Draw bounding boxes, track IDs, and detection lines on the frame."""
        annotated = frame.copy()

        # Draw detection lines
        for line in self.registration.detection_lines:
            cv2.line(
                annotated,
                (int(line.x1), int(line.y1)),
                (int(line.x2), int(line.y2)),
                (0, 255, 255), 2,
            )
            cv2.putText(
                annotated, line.direction_label,
                (int(line.x1) + 5, int(line.y1) - 8),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1,
            )

        # Draw tracked vehicles
        for track in tracks:
            if not track.confirmed:
                continue
            x1, y1, x2, y2 = track.bbox.astype(int)
            color = (0, 255, 0)  # green for confirmed tracks
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
            label = f"#{track.track_id} {track.class_name} {track.score:.2f}"
            cv2.putText(
                annotated, label, (x1, y1 - 6),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, color, 1,
            )

        # Draw telemetry overlay
        cv2.putText(
            annotated,
            f"SOURCE: REAL | TRACKS: {self.active_tracks} | COUNTED: {self.total_counted} | INF: {self.inference_time_ms:.0f}ms",
            (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1,
        )

        return annotated
