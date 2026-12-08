"""
StreetSentry Vision — Camera Calibration & Road Coordinate Projection

Computes a planar homography from surveyed reference points (pixel ↔ road-meter),
then projects detected vehicle bounding-box foot-points from image space into
real road coordinates. Speed is estimated from successive projections.
"""

from __future__ import annotations
import logging
import numpy as np
import cv2
from .config import CameraCalibration, CameraRegistration

logger = logging.getLogger("streetsentry.calibration")


def compute_homography(cal: CameraCalibration) -> np.ndarray | None:
    """
    Compute 3×3 homography matrix from ≥ 4 reference point correspondences.
    reference_points: list of (pixel_x, pixel_y, road_x_m, road_z_m)
    """
    if len(cal.reference_points) < 4:
        logger.warning(
            "Need at least 4 reference points for homography, got %d",
            len(cal.reference_points),
        )
        return None

    src = np.array([[p[0], p[1]] for p in cal.reference_points], dtype=np.float64)
    dst = np.array([[p[2], p[3]] for p in cal.reference_points], dtype=np.float64)

    H, status = cv2.findHomography(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0)
    if H is None:
        logger.error("Homography computation failed")
        return None

    # Verify reprojection error
    src_h = np.hstack([src, np.ones((len(src), 1))])
    projected = (H @ src_h.T).T
    projected = projected[:, :2] / projected[:, 2:3]
    errors = np.linalg.norm(projected - dst, axis=1)
    mean_err = float(np.mean(errors))
    logger.info(
        "Homography computed: mean reprojection error = %.4f meters (%d reference points)",
        mean_err, len(cal.reference_points),
    )

    return H


def pixel_to_road(
    px: float, py: float, homography: np.ndarray
) -> tuple[float, float]:
    """Project a single image point to road-plane coordinates (meters)."""
    pt = np.array([px, py, 1.0], dtype=np.float64)
    result = homography @ pt
    if abs(result[2]) < 1e-10:
        return 0.0, 0.0
    return float(result[0] / result[2]), float(result[1] / result[2])


def bbox_foot_point(bbox: tuple[float, float, float, float]) -> tuple[float, float]:
    """
    Bottom-center of a bounding box — the point where the vehicle
    contacts the road surface. This is what we project through the
    homography, not the box center (which is at windshield height).
    """
    x1, y1, x2, y2 = bbox
    return (x1 + x2) / 2.0, y2


class CameraProjector:
    """Manages calibration and projection for a single camera."""

    def __init__(self, registration: CameraRegistration):
        self.registration = registration
        self.homography: np.ndarray | None = None
        self._calibrated = False

    def calibrate(self) -> bool:
        """Compute homography from the camera's reference points."""
        cal = self.registration.calibration
        H = compute_homography(cal)
        if H is not None:
            self.homography = H
            cal.homography_matrix = H.flatten().tolist()
            self._calibrated = True
            return True
        return False

    @property
    def is_calibrated(self) -> bool:
        return self._calibrated and self.homography is not None

    def project_bbox(
        self, bbox: tuple[float, float, float, float]
    ) -> tuple[float, float]:
        """
        Project a vehicle bounding box to road coordinates.
        Returns (road_x, road_z) in meters relative to the camera's
        road-segment origin.
        """
        if not self.is_calibrated:
            # Return raw pixel center as a fallback; clearly not real coordinates
            return bbox_foot_point(bbox)

        px, py = bbox_foot_point(bbox)
        return pixel_to_road(px, py, self.homography)

    def estimate_speed(
        self,
        prev_road_pos: tuple[float, float],
        curr_road_pos: tuple[float, float],
        dt_seconds: float,
    ) -> float:
        """
        Estimate speed (km/h) from two successive road-plane positions.
        dt_seconds is the time between the two observations.
        """
        if dt_seconds <= 0:
            return 0.0

        dx = curr_road_pos[0] - prev_road_pos[0]
        dz = curr_road_pos[1] - prev_road_pos[1]
        dist_m = (dx ** 2 + dz ** 2) ** 0.5
        speed_ms = dist_m / dt_seconds
        return speed_ms * 3.6  # m/s → km/h


def setup_default_calibration(cam: CameraRegistration) -> None:
    """
    Set up a reasonable default calibration for a typical overhead
    traffic camera at ~6m height looking down a straight road segment.
    Uses four corners of the visible road mapped to a 20m × 10m patch.
    """
    w = cam.resolution_width
    h = cam.resolution_height

    cam.calibration.reference_points = [
        # (pixel_x, pixel_y, road_x_m, road_z_m)
        (w * 0.2, h * 0.5, -5.0, 0.0),    # left-mid → road left edge
        (w * 0.8, h * 0.5, 5.0, 0.0),     # right-mid → road right edge
        (w * 0.35, h * 0.3, -3.0, 20.0),   # upper-left → far road left
        (w * 0.65, h * 0.3, 3.0, 20.0),    # upper-right → far road right
    ]
