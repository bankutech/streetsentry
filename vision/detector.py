"""
StreetSentry Vision — YOLO Object Detection via OpenCV DNN

Loads a YOLOv8 ONNX model through OpenCV's DNN module (no PyTorch needed).
Falls back to downloading yolov8n.onnx from Ultralytics if not present.
"""

from __future__ import annotations
import os
import logging
import numpy as np
import cv2
from .config import Detection, VEHICLE_CLASSES, VEHICLE_CLASS_IDS

logger = logging.getLogger("streetsentry.detector")

MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")
DEFAULT_ONNX = os.path.join(MODEL_DIR, "yolov8n.onnx")
INPUT_SIZE = 640
CONFIDENCE_THRESHOLD = 0.35
NMS_THRESHOLD = 0.45


def _ensure_model() -> str:
    """Return path to the ONNX model, exporting from ultralytics if needed."""
    if os.path.isfile(DEFAULT_ONNX):
        return DEFAULT_ONNX

    os.makedirs(MODEL_DIR, exist_ok=True)
    logger.info("ONNX model not found at %s — exporting from ultralytics...", DEFAULT_ONNX)

    try:
        from ultralytics import YOLO
        model = YOLO("yolov8n.pt")
        exported = model.export(format="onnx", imgsz=INPUT_SIZE, opset=12)
        # ultralytics exports next to the .pt; move it
        if exported and os.path.isfile(exported):
            import shutil
            shutil.move(str(exported), DEFAULT_ONNX)
            logger.info("Exported ONNX model to %s", DEFAULT_ONNX)
        return DEFAULT_ONNX
    except Exception as e:
        logger.error("Failed to export ONNX model: %s", e)
        raise RuntimeError(
            f"YOLOv8 ONNX model not found at {DEFAULT_ONNX} and auto-export failed. "
            "Download yolov8n.onnx manually from https://github.com/ultralytics/assets/releases "
            f"and place it at {DEFAULT_ONNX}"
        ) from e


class YOLODetector:
    """Runs YOLOv8 inference through OpenCV DNN on each video frame."""

    def __init__(
        self,
        model_path: str | None = None,
        confidence: float = CONFIDENCE_THRESHOLD,
        nms: float = NMS_THRESHOLD,
        input_size: int = INPUT_SIZE,
        vehicle_only: bool = True,
    ):
        self.confidence = confidence
        self.nms = nms
        self.input_size = input_size
        self.vehicle_only = vehicle_only
        self._net: cv2.dnn.Net | None = None
        self._model_path = model_path or DEFAULT_ONNX
        self._loaded = False

    def load(self) -> None:
        """Load the ONNX model into OpenCV DNN. Called lazily on first detect()."""
        path = self._model_path
        if not os.path.isfile(path):
            path = _ensure_model()

        logger.info("Loading YOLOv8 ONNX model from %s via OpenCV DNN...", path)
        self._net = cv2.dnn.readNetFromONNX(path)
        # Prefer CPU for portability; CUDA can be set if available
        self._net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
        self._net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
        self._loaded = True
        logger.info("YOLOv8 detector ready (backend=OpenCV DNN, target=CPU)")

    def detect(self, frame: np.ndarray) -> list[Detection]:
        """
        Run detection on a BGR frame. Returns list of Detection objects.
        YOLOv8 ONNX output shape: (1, 84, 8400) — transposed to (8400, 84).
        First 4 values are cx, cy, w, h; remaining 80 are class scores.
        """
        if not self._loaded:
            self.load()

        h, w = frame.shape[:2]

        # Letterbox resize to square input
        blob = cv2.dnn.blobFromImage(
            frame,
            scalefactor=1.0 / 255.0,
            size=(self.input_size, self.input_size),
            swapRB=True,
            crop=False,
        )

        self._net.setInput(blob)
        outputs = self._net.forward()

        # outputs shape: (1, 84, N) where N is typically 8400
        # Transpose to (N, 84)
        preds = outputs[0].T  # (8400, 84)

        detections: list[Detection] = []
        boxes = []
        confidences = []
        class_ids = []

        scale_x = w / self.input_size
        scale_y = h / self.input_size

        for row in preds:
            cx, cy, bw, bh = row[0], row[1], row[2], row[3]
            class_scores = row[4:]
            class_id = int(np.argmax(class_scores))
            score = float(class_scores[class_id])

            if score < self.confidence:
                continue

            if self.vehicle_only and class_id not in VEHICLE_CLASS_IDS:
                continue

            # Convert from center to corner coordinates and scale back
            x1 = (cx - bw / 2) * scale_x
            y1 = (cy - bh / 2) * scale_y
            x2 = (cx + bw / 2) * scale_x
            y2 = (cy + bh / 2) * scale_y

            boxes.append([float(x1), float(y1), float(x2 - x1), float(y2 - y1)])
            confidences.append(score)
            class_ids.append(class_id)

        # Non-maximum suppression
        if boxes:
            indices = cv2.dnn.NMSBoxes(boxes, confidences, self.confidence, self.nms)
            if len(indices) > 0:
                for i in indices.flatten():
                    bx, by, bw, bh = boxes[i]
                    cid = class_ids[i]
                    detections.append(Detection(
                        bbox=(bx, by, bx + bw, by + bh),
                        confidence=confidences[i],
                        class_id=cid,
                        class_name=VEHICLE_CLASSES.get(cid, f"class_{cid}"),
                    ))

        return detections
