"""
SRM KTR Smart Campus — Vision-to-Digital-Twin Bridge

Forwards verified YOLO + ByteTrack detections from the Python FastAPI vision microservice
into the StreetSentry Node.js Campus Gateway (/api/v1/campus/ingest/detections) for
homography road-coordinate mapping, virtual line-crossing counting, and live 3D sync.

Privacy Guarantee:
- Processes vehicle classes ONLY (car, motorcycle, bus, truck, bicycle).
- Facial recognition and ANPR license-plate OCR are strictly disabled.
"""

from __future__ import annotations
import json
import logging
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone
from typing import Iterable

from .config import CameraRegistration, TrackedVehicle

logger = logging.getLogger("streetsentry.srm_bridge")


class SrmDigitalTwinBridge:
    """HTTP bridge forwarding real tracked vehicle frames to the SRM KTR 3D Twin."""

    def __init__(self, gateway_base_url: str = "http://localhost:3000"):
        self.gateway_base_url = gateway_base_url.rstrip("/")

    def forward_tracks(
        self,
        camera: CameraRegistration,
        tracks: Iterable[TrackedVehicle],
    ) -> dict:
        now_iso = datetime.now(timezone.utc).isoformat()
        detections = []
        for tv in tracks:
            x1, y1, x2, y2 = tv.bbox
            detections.append(
                {
                    "event_id": f"PY-{camera.camera_id}-{tv.track_id}-{int(tv.last_seen * 1000)}",
                    "camera_id": camera.camera_id,
                    "track_id": tv.track_id,
                    "vehicle_type": tv.class_name,
                    "confidence": round(float(tv.confidence), 3),
                    "bbox": [float(x1), float(y1), float(x2), float(y2)],
                    "observed_at": now_iso,
                    "source": "real",
                }
            )

        if not detections:
            return {"acceptedCount": 0, "skipped": True}

        url = f"{self.gateway_base_url}/api/v1/campus/ingest/detections"
        body = json.dumps({"cameraId": camera.camera_id, "detections": detections}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.URLError as exc:
            logger.warning("SRM Campus gateway unreachable at %s: %s", url, exc)
            return {"error": str(exc), "acceptedCount": 0}

    def notify_disconnect(self, camera_id: str) -> None:
        """Immediately notify the digital twin when an authorized RTSP/HLS feed drops."""
        url = f"{self.gateway_base_url}/api/v1/campus/cameras/{camera_id}/status"
        body = json.dumps({"status": "OFFLINE"}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(req, timeout=2.0).close()
        except urllib.error.URLError:
            pass
