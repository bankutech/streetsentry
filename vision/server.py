"""
StreetSentry Vision — FastAPI Microservice

Provides:
  - Camera CRUD registration (POST/GET/DELETE /api/v1/cameras)
  - Pipeline start/stop control
  - WebSocket /ws/vision/events for real-time vehicle events
  - WebSocket /ws/vision/frames/{camera_id} for MJPEG-style frame streaming
  - GET /api/v1/cameras/{id}/status for connection health
  - GET /health for service readiness

Camera credentials are stored in memory only and never logged.
"""

from __future__ import annotations
import asyncio
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import (
    CameraRegistration, CameraCalibration, CameraStatus,
    SourceType, StreamProtocol, VehicleEvent, VirtualDetectionLine,
)
from .pipeline import VisionPipeline
from .srm_bridge import SrmDigitalTwinBridge

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(name)s] %(levelname)s %(message)s")
logger = logging.getLogger("streetsentry.visionserver")

srm_bridge = SrmDigitalTwinBridge(os.environ.get("SRM_GATEWAY_URL", "http://localhost:3000"))


# --- In-memory state ---
cameras: dict[str, CameraRegistration] = {}
pipelines: dict[str, VisionPipeline] = {}
event_subscribers: list[asyncio.Queue] = []
frame_subscribers: dict[str, list[asyncio.Queue]] = {}  # camera_id → queues

# Async event loop reference (set at startup)
_loop: asyncio.AbstractEventLoop | None = None


def _broadcast_event(evt: VehicleEvent):
    """Thread-safe callback: push event into all subscriber queues and forward to SRM KTR bridge."""
    if os.environ.get("SRM_GATEWAY_ENABLED", "0") == "1":
        srm_bridge.forward_event(evt)
    if _loop is None:
        return
    data = json.dumps(evt.to_dict())
    for q in event_subscribers:
        try:
            _loop.call_soon_threadsafe(q.put_nowait, data)
        except asyncio.QueueFull:
            pass  # drop if consumer is slow


def _broadcast_frame(camera_id: str, jpeg_bytes: bytes):
    """Thread-safe callback: push frame into camera-specific queues."""
    if _loop is None or camera_id not in frame_subscribers:
        return
    import base64
    b64 = base64.b64encode(jpeg_bytes).decode("ascii")
    for q in frame_subscribers.get(camera_id, []):
        try:
            _loop.call_soon_threadsafe(q.put_nowait, b64)
        except asyncio.QueueFull:
            pass


# --- Pydantic request/response models ---

class CalibrationRefPoint(BaseModel):
    pixel_x: float
    pixel_y: float
    road_x_m: float
    road_z_m: float


class DetectionLineSpec(BaseModel):
    line_id: str = ""
    x1: float = 0
    y1: float = 0
    x2: float = 0
    y2: float = 0
    direction_label: str = "unknown"


class CameraCreateRequest(BaseModel):
    label: str = "Traffic Camera"
    stream_url: str
    protocol: str = "RTSP"
    resolution_width: int = 1280
    resolution_height: int = 720
    fps: float = 25.0
    latitude: float = 0.0
    longitude: float = 0.0
    mounting_height_m: float = 6.0
    orientation_deg: float = 0.0
    road_segment_id: str = ""
    lane_ids: list[str] = Field(default_factory=list)
    reference_points: list[CalibrationRefPoint] = Field(default_factory=list)
    detection_lines: list[DetectionLineSpec] = Field(default_factory=list)


class CameraResponse(BaseModel):
    camera_id: str
    label: str
    status: str
    protocol: str
    resolution: str
    fps: float
    road_segment_id: str
    is_calibrated: bool
    detection_lines: int
    total_counted: int
    active_tracks: int
    inference_time_ms: float
    last_frame_age_sec: float


# --- Lifespan ---

@asynccontextmanager
async def lifespan(app: FastAPI):
    global _loop
    _loop = asyncio.get_running_loop()
    logger.info("StreetSentry Vision Service starting...")
    yield
    # Shutdown: stop all pipelines
    for pid, pipe in pipelines.items():
        pipe.stop()
    pipelines.clear()
    logger.info("StreetSentry Vision Service stopped.")


# --- App ---

app = FastAPI(
    title="StreetSentry Vision Service",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Routes ---

@app.get("/health")
def health():
    active_cams = sum(1 for c in cameras.values() if c.status == CameraStatus.ONLINE)
    return {
        "status": "ok",
        "service": "StreetSentry Vision Service",
        "cameras_registered": len(cameras),
        "cameras_online": active_cams,
        "pipelines_running": len(pipelines),
        "privacy_policy": {
            "face_recognition_disabled": True,
            "anpr_plate_recognition_disabled": True,
            "credentials_redacted": True,
        },
        "srm_gateway_forwarding": os.environ.get("SRM_GATEWAY_ENABLED", "0") == "1",
    }


@app.post("/api/v1/cameras")
def register_camera(req: CameraCreateRequest):
    """Register a new camera feed. Does NOT store the stream_url in logs."""
    try:
        proto = StreamProtocol(req.protocol.upper())
    except ValueError:
        raise HTTPException(400, f"Invalid protocol: {req.protocol}")

    cal = CameraCalibration(
        cx=req.resolution_width / 2.0,
        cy=req.resolution_height / 2.0,
        reference_points=[
            (rp.pixel_x, rp.pixel_y, rp.road_x_m, rp.road_z_m)
            for rp in req.reference_points
        ],
    )

    lines = [
        VirtualDetectionLine(
            line_id=dl.line_id or f"LINE-{i}",
            x1=dl.x1, y1=dl.y1, x2=dl.x2, y2=dl.y2,
            direction_label=dl.direction_label,
        )
        for i, dl in enumerate(req.detection_lines)
    ]

    cam = CameraRegistration(
        label=req.label,
        stream_url=req.stream_url,
        protocol=proto,
        resolution_width=req.resolution_width,
        resolution_height=req.resolution_height,
        fps=req.fps,
        latitude=req.latitude,
        longitude=req.longitude,
        mounting_height_m=req.mounting_height_m,
        orientation_deg=req.orientation_deg,
        road_segment_id=req.road_segment_id,
        lane_ids=req.lane_ids,
        calibration=cal,
        detection_lines=lines,
    )

    cameras[cam.camera_id] = cam
    # Credentials are NOT logged
    logger.info("Camera registered: %s (%s) — protocol=%s", cam.camera_id, cam.label, proto.value)
    return {"camera_id": cam.camera_id, "status": cam.status.value}


@app.get("/api/v1/cameras")
def list_cameras():
    result = []
    for cam_id, cam in cameras.items():
        pipe = pipelines.get(cam_id)
        result.append(_camera_response(cam, pipe))
    return result


@app.get("/api/v1/cameras/{camera_id}")
def get_camera(camera_id: str):
    cam = cameras.get(camera_id)
    if not cam:
        raise HTTPException(404, f"Camera {camera_id} not found")
    pipe = pipelines.get(camera_id)
    return _camera_response(cam, pipe)


@app.delete("/api/v1/cameras/{camera_id}")
def remove_camera(camera_id: str):
    if camera_id in pipelines:
        pipelines[camera_id].stop()
        del pipelines[camera_id]
    if camera_id in cameras:
        del cameras[camera_id]
        return {"deleted": camera_id}
    raise HTTPException(404, f"Camera {camera_id} not found")


@app.post("/api/v1/cameras/{camera_id}/start")
def start_pipeline(camera_id: str):
    cam = cameras.get(camera_id)
    if not cam:
        raise HTTPException(404, f"Camera {camera_id} not found")

    if camera_id in pipelines:
        return {"camera_id": camera_id, "status": "already_running"}

    pipe = VisionPipeline(
        registration=cam,
        on_event=_broadcast_event,
        on_frame=_broadcast_frame,
    )
    success = pipe.start()
    if not success:
        return {"camera_id": camera_id, "status": "failed", "error": "Could not open stream"}

    pipelines[camera_id] = pipe
    return {"camera_id": camera_id, "status": "started"}


@app.post("/api/v1/cameras/{camera_id}/stop")
def stop_pipeline(camera_id: str):
    if camera_id in pipelines:
        pipelines[camera_id].stop()
        del pipelines[camera_id]
        if os.environ.get("SRM_GATEWAY_ENABLED", "0") == "1":
            srm_bridge.notify_camera_status(camera_id, "OFFLINE")
        return {"camera_id": camera_id, "status": "stopped"}
    raise HTTPException(404, f"Pipeline {camera_id} not running")


@app.websocket("/ws/vision/events")
async def ws_events(websocket: WebSocket):
    """Stream real-time vehicle events to connected clients."""
    await websocket.accept()
    queue: asyncio.Queue = asyncio.Queue(maxsize=200)
    event_subscribers.append(queue)
    logger.info("Vision event subscriber connected")

    try:
        while True:
            data = await queue.get()
            await websocket.send_text(data)
    except WebSocketDisconnect:
        pass
    finally:
        event_subscribers.remove(queue)
        logger.info("Vision event subscriber disconnected")


@app.websocket("/ws/vision/frames/{camera_id}")
async def ws_frames(websocket: WebSocket, camera_id: str):
    """Stream annotated JPEG frames as base64 for a specific camera."""
    if camera_id not in cameras:
        await websocket.close(code=4004, reason="Camera not found")
        return

    await websocket.accept()
    queue: asyncio.Queue = asyncio.Queue(maxsize=10)

    if camera_id not in frame_subscribers:
        frame_subscribers[camera_id] = []
    frame_subscribers[camera_id].append(queue)

    try:
        while True:
            b64_frame = await queue.get()
            await websocket.send_text(b64_frame)
    except WebSocketDisconnect:
        pass
    finally:
        frame_subscribers[camera_id].remove(queue)


def _camera_response(cam: CameraRegistration, pipe: VisionPipeline | None) -> dict:
    now = time.time()
    return CameraResponse(
        camera_id=cam.camera_id,
        label=cam.label,
        status=cam.status.value,
        protocol=cam.protocol.value,
        resolution=f"{cam.resolution_width}x{cam.resolution_height}",
        fps=pipe._stream.fps if pipe else cam.fps,
        road_segment_id=cam.road_segment_id,
        is_calibrated=pipe._projector.is_calibrated if pipe else False,
        detection_lines=len(cam.detection_lines),
        total_counted=pipe.total_counted if pipe else 0,
        active_tracks=pipe.active_tracks if pipe else 0,
        inference_time_ms=pipe.inference_time_ms if pipe else 0,
        last_frame_age_sec=round(now - cam.last_frame_at, 1) if cam.last_frame_at > 0 else -1,
    ).model_dump()
