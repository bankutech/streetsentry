"""
StreetSentry Vision Pipeline — Configuration & Data Models

Camera registration, calibration parameters, detection events, and
tracking state. Every struct carries source_type so real observations
are never confused with synthetic data.
"""

from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional
import time
import uuid


class SourceType(str, Enum):
    REAL = "REAL"
    SIMULATION = "SIMULATION"


class CameraStatus(str, Enum):
    ONLINE = "ONLINE"
    OFFLINE = "OFFLINE"
    CONNECTING = "CONNECTING"
    ERROR = "ERROR"
    DEMO = "DEMO"


class StreamProtocol(str, Enum):
    RTSP = "RTSP"
    HLS = "HLS"
    WEBRTC = "WEBRTC"
    FILE = "FILE"  # local video file for development/testing


# COCO class IDs that map to road vehicles
VEHICLE_CLASSES = {
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
    1: "bicycle",
}

VEHICLE_CLASS_IDS = set(VEHICLE_CLASSES.keys())


@dataclass
class CameraCalibration:
    """Intrinsic + extrinsic camera parameters and surveyed reference points."""

    # Intrinsic matrix (3x3 flattened row-major)
    fx: float = 800.0
    fy: float = 800.0
    cx: float = 640.0  # principal point x (half of resolution width)
    cy: float = 360.0  # principal point y (half of resolution height)

    # Distortion coefficients (k1, k2, p1, p2, k3)
    dist_coeffs: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0, 0.0, 0.0])

    # Homography: four image-space points mapped to four road-space points (meters)
    # Each entry: (pixel_x, pixel_y, road_x_m, road_z_m)
    reference_points: list[tuple[float, float, float, float]] = field(default_factory=list)

    # Pre-computed 3x3 homography matrix (image → road), row-major.
    # Computed from reference_points when calibration runs.
    homography_matrix: Optional[list[float]] = None


@dataclass
class VirtualDetectionLine:
    """A virtual line in image space. Vehicles crossing it are counted once."""
    line_id: str = ""
    # Two endpoints in pixel coordinates
    x1: float = 0.0
    y1: float = 0.0
    x2: float = 0.0
    y2: float = 0.0
    # Direction label (e.g. "northbound", "southbound")
    direction_label: str = "unknown"


@dataclass
class CameraRegistration:
    """Full registration record for one authorized camera feed."""

    camera_id: str = field(default_factory=lambda: f"CAM-{uuid.uuid4().hex[:8].upper()}")
    label: str = "Unnamed Camera"
    stream_url: str = ""  # RTSP/HLS URL or local file path
    protocol: StreamProtocol = StreamProtocol.RTSP
    resolution_width: int = 1280
    resolution_height: int = 720
    fps: float = 25.0

    # Physical placement
    latitude: float = 0.0
    longitude: float = 0.0
    mounting_height_m: float = 6.0
    orientation_deg: float = 0.0  # compass bearing the camera faces

    # Road association
    road_segment_id: str = ""
    lane_ids: list[str] = field(default_factory=list)

    # Calibration
    calibration: CameraCalibration = field(default_factory=CameraCalibration)

    # Virtual counting lines
    detection_lines: list[VirtualDetectionLine] = field(default_factory=list)

    # Runtime state (not persisted to config)
    status: CameraStatus = CameraStatus.OFFLINE
    last_frame_at: float = 0.0
    authorized: bool = True


@dataclass
class Detection:
    """A single YOLO detection in one frame."""
    bbox: tuple[float, float, float, float]  # x1, y1, x2, y2 in pixels
    confidence: float
    class_id: int
    class_name: str


@dataclass
class TrackedVehicle:
    """A tracked vehicle maintained by ByteTrack across frames."""
    track_id: int
    class_name: str
    class_id: int
    bbox: tuple[float, float, float, float]  # current pixel bbox
    confidence: float

    # Road-space position (after homography projection)
    road_x: float = 0.0
    road_z: float = 0.0
    speed_kmh: float = 0.0

    # Counting state
    crossed_lines: set[str] = field(default_factory=set)
    direction: str = "unknown"

    # Timestamps
    first_seen: float = field(default_factory=time.time)
    last_seen: float = field(default_factory=time.time)
    frame_count: int = 1


@dataclass
class VehicleEvent:
    """An event emitted when a tracked vehicle crosses a detection line or updates."""
    event_id: str = field(default_factory=lambda: f"EVT-{uuid.uuid4().hex[:12].upper()}")
    source_type: SourceType = SourceType.REAL
    source_id: str = ""  # camera_id
    event_type: str = "vehicle.update"  # vehicle.update | vehicle.counted | vehicle.lost
    observed_at: float = field(default_factory=time.time)
    ingested_at: float = field(default_factory=time.time)

    track_id: int = 0
    class_name: str = ""
    class_id: int = 0
    confidence: float = 0.0
    road_x: float = 0.0
    road_z: float = 0.0
    speed_kmh: float = 0.0
    direction: str = "unknown"
    line_id: str = ""

    def to_dict(self) -> dict:
        return {
            "event_id": self.event_id,
            "source_type": self.source_type.value,
            "source_id": self.source_id,
            "event_type": self.event_type,
            "observed_at": self.observed_at,
            "ingested_at": self.ingested_at,
            "track_id": self.track_id,
            "class_name": self.class_name,
            "class_id": self.class_id,
            "confidence": round(self.confidence, 3),
            "road_x": round(self.road_x, 3),
            "road_z": round(self.road_z, 3),
            "speed_kmh": round(self.speed_kmh, 1),
            "direction": self.direction,
            "line_id": self.line_id,
        }
