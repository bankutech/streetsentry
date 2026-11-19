"""
StreetSentry Vision — Virtual Line Crossing Counter

Counts vehicles as they cross configurable virtual detection lines.
Each track is counted at most once per line using the signed-crossing method.
Direction is determined by which side of the line the vehicle crosses from.
"""

from __future__ import annotations
import logging
from .config import VirtualDetectionLine

logger = logging.getLogger("streetsentry.counter")


def _cross_product_sign(
    lx1: float, ly1: float, lx2: float, ly2: float, px: float, py: float
) -> float:
    """Sign of cross product (line_vec × point_vec). Positive = left side."""
    return (lx2 - lx1) * (py - ly1) - (ly2 - ly1) * (px - lx1)


class LineCrossingCounter:
    """
    Tracks whether each vehicle has crossed each detection line.
    Returns crossing events when a track's foot-point transitions
    from one side of the line to the other.
    """

    def __init__(self, lines: list[VirtualDetectionLine]):
        self.lines = {line.line_id: line for line in lines}
        # track_id → { line_id → last_sign }
        self._history: dict[int, dict[str, float]] = {}
        # Cumulative counts per line per direction
        self.counts: dict[str, dict[str, int]] = {}
        for line in lines:
            self.counts[line.line_id] = {}

    def check_crossing(
        self,
        track_id: int,
        foot_x: float,
        foot_y: float,
    ) -> list[tuple[str, str]]:
        """
        Check if the vehicle track has crossed any detection line.
        foot_x, foot_y are the foot-point in image pixel coordinates.

        Returns list of (line_id, direction_label) for each newly crossed line.
        """
        crossings: list[tuple[str, str]] = []

        if track_id not in self._history:
            self._history[track_id] = {}

        for line_id, line in self.lines.items():
            sign = _cross_product_sign(
                line.x1, line.y1, line.x2, line.y2, foot_x, foot_y
            )

            if line_id not in self._history[track_id]:
                # First observation for this track on this line
                self._history[track_id][line_id] = sign
                continue

            prev_sign = self._history[track_id][line_id]

            # Crossing detected when sign changes (from positive to negative or vice versa)
            if prev_sign * sign < 0:
                direction = line.direction_label
                # Distinguish direction by sign transition
                if prev_sign > 0:
                    direction = f"{direction}_forward"
                else:
                    direction = f"{direction}_reverse"

                crossings.append((line_id, direction))

                # Record count
                if direction not in self.counts[line_id]:
                    self.counts[line_id][direction] = 0
                self.counts[line_id][direction] += 1

                logger.debug(
                    "Track %d crossed line %s direction=%s (total=%d)",
                    track_id, line_id, direction, self.counts[line_id][direction],
                )

            self._history[track_id][line_id] = sign

        return crossings

    def remove_track(self, track_id: int) -> None:
        """Clean up crossing history when a track is removed."""
        self._history.pop(track_id, None)

    def get_total_count(self) -> int:
        """Total vehicles counted across all lines and directions."""
        return sum(
            sum(dirs.values())
            for dirs in self.counts.values()
        )

    def get_counts_by_line(self) -> dict[str, int]:
        return {
            lid: sum(dirs.values())
            for lid, dirs in self.counts.items()
        }

    def reset(self) -> None:
        self._history.clear()
        for lid in self.counts:
            self.counts[lid] = {}
