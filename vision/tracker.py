"""
StreetSentry Vision — ByteTrack Multi-Object Tracker

Pure-NumPy implementation of ByteTrack (Zhang et al. 2022).
Two-stage association: high-confidence detections first, then low-confidence
recovery for occluded targets. Maintains per-track state across frames
so each physical vehicle receives exactly one persistent track_id.
"""

from __future__ import annotations
import numpy as np
from dataclasses import dataclass, field
from .config import Detection

# Tunable parameters
HIGH_THRESHOLD = 0.5
LOW_THRESHOLD = 0.1
MATCH_THRESHOLD = 0.3   # IoU threshold for assignment
MAX_LOST_FRAMES = 30     # frames before a lost track is removed
MIN_HITS = 3             # minimum detections before a track is confirmed


def _iou_batch(boxes_a: np.ndarray, boxes_b: np.ndarray) -> np.ndarray:
    """Compute IoU matrix between two sets of [x1, y1, x2, y2] boxes."""
    if len(boxes_a) == 0 or len(boxes_b) == 0:
        return np.zeros((len(boxes_a), len(boxes_b)))

    x1 = np.maximum(boxes_a[:, 0:1], boxes_b[:, 0].T)
    y1 = np.maximum(boxes_a[:, 1:2], boxes_b[:, 1].T)
    x2 = np.minimum(boxes_a[:, 2:3], boxes_b[:, 2].T)
    y2 = np.minimum(boxes_a[:, 3:4], boxes_b[:, 3].T)

    inter = np.maximum(0, x2 - x1) * np.maximum(0, y2 - y1)
    area_a = (boxes_a[:, 2] - boxes_a[:, 0]) * (boxes_a[:, 3] - boxes_a[:, 1])
    area_b = (boxes_b[:, 2] - boxes_b[:, 0]) * (boxes_b[:, 3] - boxes_b[:, 1])

    union = area_a[:, None] + area_b[None, :] - inter
    return inter / np.maximum(union, 1e-6)


def _linear_assignment(cost_matrix: np.ndarray, threshold: float):
    """
    Greedy assignment on a cost matrix (IoU, so higher = better).
    Returns matched pairs and indices of unmatched rows / columns.
    """
    matches = []
    unmatched_rows = list(range(cost_matrix.shape[0]))
    unmatched_cols = list(range(cost_matrix.shape[1]))

    if cost_matrix.size == 0:
        return matches, unmatched_rows, unmatched_cols

    # Greedy: pick best remaining pair until below threshold
    cost = cost_matrix.copy()
    while True:
        idx = np.unravel_index(np.argmax(cost), cost.shape)
        if cost[idx] < threshold:
            break
        r, c = int(idx[0]), int(idx[1])
        matches.append((r, c))
        cost[r, :] = -1
        cost[:, c] = -1
        if r in unmatched_rows:
            unmatched_rows.remove(r)
        if c in unmatched_cols:
            unmatched_cols.remove(c)

    return matches, unmatched_rows, unmatched_cols


@dataclass
class Track:
    track_id: int
    bbox: np.ndarray           # [x1, y1, x2, y2]
    score: float
    class_id: int
    class_name: str
    hits: int = 1
    age: int = 0               # frames since last detection match
    total_frames: int = 1
    confirmed: bool = False
    # Simple velocity for prediction
    velocity: np.ndarray = field(default_factory=lambda: np.zeros(4))

    def predict(self) -> np.ndarray:
        """Predict next position using constant velocity."""
        return self.bbox + self.velocity

    def update(self, det_bbox: np.ndarray, score: float, class_id: int, class_name: str):
        old = self.bbox.copy()
        self.velocity = det_bbox - old
        self.bbox = det_bbox
        self.score = score
        self.class_id = class_id
        self.class_name = class_name
        self.hits += 1
        self.age = 0
        self.total_frames += 1
        if self.hits >= MIN_HITS:
            self.confirmed = True


class ByteTracker:
    """
    ByteTrack: two-stage association for high and low confidence detections.
    """

    def __init__(
        self,
        high_thresh: float = HIGH_THRESHOLD,
        low_thresh: float = LOW_THRESHOLD,
        match_thresh: float = MATCH_THRESHOLD,
        max_lost: int = MAX_LOST_FRAMES,
    ):
        self.high_thresh = high_thresh
        self.low_thresh = low_thresh
        self.match_thresh = match_thresh
        self.max_lost = max_lost
        self._next_id = 1
        self.active_tracks: list[Track] = []
        self.lost_tracks: list[Track] = []

    def _new_id(self) -> int:
        tid = self._next_id
        self._next_id += 1
        return tid

    def update(self, detections: list[Detection]) -> list[Track]:
        """
        Process one frame of detections. Returns all confirmed active tracks.
        """
        # Split detections into high and low confidence
        high_dets = [d for d in detections if d.confidence >= self.high_thresh]
        low_dets = [d for d in detections if self.low_thresh <= d.confidence < self.high_thresh]

        # Predict current track positions
        for t in self.active_tracks:
            t.bbox = t.predict()

        # Stage 1: match high-confidence detections to active tracks
        if self.active_tracks and high_dets:
            track_boxes = np.array([t.bbox for t in self.active_tracks])
            det_boxes = np.array([d.bbox for d in high_dets])
            iou_matrix = _iou_batch(track_boxes, det_boxes)
            matched, unmatched_tracks, unmatched_dets = _linear_assignment(
                iou_matrix, self.match_thresh
            )

            for t_idx, d_idx in matched:
                d = high_dets[d_idx]
                self.active_tracks[t_idx].update(
                    np.array(d.bbox), d.confidence, d.class_id, d.class_name
                )
        else:
            unmatched_tracks = list(range(len(self.active_tracks)))
            unmatched_dets = list(range(len(high_dets)))

        # Stage 2: match low-confidence detections to remaining unmatched tracks
        remaining_tracks = [self.active_tracks[i] for i in unmatched_tracks]
        if remaining_tracks and low_dets:
            track_boxes = np.array([t.bbox for t in remaining_tracks])
            det_boxes = np.array([d.bbox for d in low_dets])
            iou_matrix = _iou_batch(track_boxes, det_boxes)
            matched2, still_unmatched, _ = _linear_assignment(iou_matrix, self.match_thresh)

            for t_idx, d_idx in matched2:
                d = low_dets[d_idx]
                remaining_tracks[t_idx].update(
                    np.array(d.bbox), d.confidence, d.class_id, d.class_name
                )
                # Remove from unmatched list
                orig_idx = unmatched_tracks[t_idx]
                if orig_idx in unmatched_tracks:
                    pass  # already handled by the remaining_tracks mapping

            # Tracks that are truly unmatched after both stages
            final_unmatched = [unmatched_tracks[i] for i in still_unmatched]
        else:
            final_unmatched = unmatched_tracks

        # Mark unmatched tracks as aging
        newly_lost = []
        for idx in final_unmatched:
            t = self.active_tracks[idx]
            t.age += 1
            t.total_frames += 1
            if t.age > self.max_lost:
                newly_lost.append(idx)

        # Remove dead tracks
        for idx in sorted(newly_lost, reverse=True):
            self.active_tracks.pop(idx)

        # Create new tracks from unmatched high-confidence detections
        for d_idx in unmatched_dets:
            d = high_dets[d_idx]
            t = Track(
                track_id=self._new_id(),
                bbox=np.array(d.bbox),
                score=d.confidence,
                class_id=d.class_id,
                class_name=d.class_name,
            )
            self.active_tracks.append(t)

        # Return only confirmed tracks
        return [t for t in self.active_tracks if t.confirmed]

    def reset(self):
        self.active_tracks.clear()
        self.lost_tracks.clear()
        self._next_id = 1
