"""
StreetSentry Vision — Video Stream Ingestion

Opens RTSP, HLS, or file-based video streams via OpenCV VideoCapture.
Handles reconnection, buffering, frame health monitoring, and
graceful degradation to CAMERA OFFLINE status.
"""

from __future__ import annotations
import logging
import time
import threading
import numpy as np
import cv2
from .config import CameraRegistration, CameraStatus, StreamProtocol

logger = logging.getLogger("streetsentry.ingestion")

# Reconnection parameters
RECONNECT_BASE_DELAY = 2.0
RECONNECT_MAX_DELAY = 30.0
STALE_FRAME_THRESHOLD = 5.0  # seconds with no new frame → stale


class VideoStream:
    """
    Threaded video stream reader for a single camera.
    Maintains the latest frame in a thread-safe buffer.
    """

    def __init__(self, registration: CameraRegistration):
        self.registration = registration
        self._cap: cv2.VideoCapture | None = None
        self._frame: np.ndarray | None = None
        self._frame_time: float = 0.0
        self._frame_count: int = 0
        self._lock = threading.Lock()
        self._running = False
        self._thread: threading.Thread | None = None
        self._reconnect_attempts = 0
        self._fps_measured: float = 0.0

    @property
    def camera_id(self) -> str:
        return self.registration.camera_id

    def start(self) -> bool:
        """Start the stream reader thread."""
        if self._running:
            return True

        success = self._open_stream()
        if not success:
            self.registration.status = CameraStatus.OFFLINE
            return False

        self._running = True
        self._thread = threading.Thread(
            target=self._read_loop, daemon=True, name=f"stream-{self.camera_id}"
        )
        self._thread.start()
        return True

    def stop(self) -> None:
        """Stop the stream reader and release resources."""
        self._running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)
        if self._cap:
            self._cap.release()
            self._cap = None
        self.registration.status = CameraStatus.OFFLINE
        logger.info("Stream stopped: %s", self.camera_id)

    def get_frame(self) -> tuple[np.ndarray | None, float]:
        """Return the latest frame and its timestamp. Thread-safe."""
        with self._lock:
            if self._frame is None:
                return None, 0.0
            return self._frame.copy(), self._frame_time

    @property
    def is_stale(self) -> bool:
        with self._lock:
            if self._frame_time == 0:
                return True
            return (time.time() - self._frame_time) > STALE_FRAME_THRESHOLD

    @property
    def fps(self) -> float:
        return self._fps_measured

    @property
    def frame_count(self) -> int:
        return self._frame_count

    def _open_stream(self) -> bool:
        """Open the video stream via OpenCV."""
        url = self.registration.stream_url
        if not url:
            logger.error("No stream URL for camera %s", self.camera_id)
            self.registration.status = CameraStatus.ERROR
            return False

        self.registration.status = CameraStatus.CONNECTING
        logger.info("Opening stream: %s (%s)", self.camera_id, url[:80])

        try:
            if self.registration.protocol == StreamProtocol.RTSP:
                # Use FFMPEG backend for RTSP; TCP transport for reliability
                self._cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
                self._cap.set(cv2.CAP_PROP_BUFFERSIZE, 2)
            elif self.registration.protocol == StreamProtocol.HLS:
                self._cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
            elif self.registration.protocol == StreamProtocol.FILE:
                self._cap = cv2.VideoCapture(url)
            else:
                self._cap = cv2.VideoCapture(url)

            if not self._cap.isOpened():
                logger.warning("Failed to open stream: %s", url[:80])
                self.registration.status = CameraStatus.OFFLINE
                return False

            self.registration.status = CameraStatus.ONLINE
            self.registration.last_frame_at = time.time()
            self._reconnect_attempts = 0

            # Read actual FPS from stream metadata
            stream_fps = self._cap.get(cv2.CAP_PROP_FPS)
            if stream_fps > 0:
                self._fps_measured = stream_fps

            logger.info(
                "Stream opened: %s (%.1f fps)", self.camera_id, self._fps_measured
            )
            return True

        except Exception as e:
            logger.error("Error opening stream %s: %s", self.camera_id, e)
            self.registration.status = CameraStatus.ERROR
            return False

    def _read_loop(self) -> None:
        """Continuously read frames from the stream."""
        fps_counter = 0
        fps_start = time.time()

        while self._running:
            if self._cap is None or not self._cap.isOpened():
                self._handle_reconnect()
                continue

            ret, frame = self._cap.read()
            if not ret or frame is None:
                self._handle_reconnect()
                continue

            now = time.time()
            with self._lock:
                self._frame = frame
                self._frame_time = now
                self._frame_count += 1

            self.registration.last_frame_at = now
            self.registration.status = CameraStatus.ONLINE

            # Measure actual FPS
            fps_counter += 1
            elapsed = now - fps_start
            if elapsed >= 2.0:
                self._fps_measured = fps_counter / elapsed
                fps_counter = 0
                fps_start = now

            # Throttle to avoid spinning faster than source FPS
            target_delay = 1.0 / max(1, self.registration.fps)
            time.sleep(max(0.001, target_delay * 0.5))

    def _handle_reconnect(self) -> None:
        """Attempt reconnection with exponential backoff."""
        self.registration.status = CameraStatus.OFFLINE
        self._reconnect_attempts += 1

        delay = min(
            RECONNECT_BASE_DELAY * (2 ** min(self._reconnect_attempts, 5)),
            RECONNECT_MAX_DELAY,
        )
        logger.warning(
            "Stream %s disconnected. Reconnecting in %.1fs (attempt %d)...",
            self.camera_id, delay, self._reconnect_attempts,
        )
        time.sleep(delay)

        if self._cap:
            self._cap.release()
            self._cap = None

        self._open_stream()
