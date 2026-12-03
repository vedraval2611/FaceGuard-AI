"""Multi-object IoU + centroid tracker with violation cooldown deduplication."""

from __future__ import annotations

from dataclasses import dataclass, field


def compute_iou(box_a: list[int], box_b: list[int]) -> float:
    """Compute Intersection-over-Union between two [x1, y1, x2, y2] boxes."""
    x_left = max(box_a[0], box_b[0])
    y_top = max(box_a[1], box_b[1])
    x_right = min(box_a[2], box_b[2])
    y_bottom = min(box_a[3], box_b[3])

    if x_right <= x_left or y_bottom <= y_top:
        return 0.0

    inter_area = float((x_right - x_left) * (y_bottom - y_top))
    area_a = float(max(1, (box_a[2] - box_a[0]) * (box_a[3] - box_a[1])))
    area_b = float(max(1, (box_b[2] - box_b[0]) * (box_b[3] - box_b[1])))
    return inter_area / max(1e-6, area_a + area_b - inter_area)


@dataclass
class TrackState:
    track_id: int
    bbox: list[int]
    last_seen_frame: int
    missed_frames: int = 0
    last_logged_at: dict[str, float] = field(default_factory=dict)


class CentroidIoUTracker:
    """Lightweight tracker assigning stable IDs and managing alert cooldowns."""

    def __init__(self, iou_threshold: float = 0.30, max_missed: int = 12) -> None:
        self.iou_threshold = iou_threshold
        self.max_missed = max_missed
        self._next_id = 1
        self._tracks: dict[int, TrackState] = {}

    def update(self, boxes: list[list[int]], frame_index: int) -> list[int]:
        """Match current frame boxes to existing tracks and return track IDs in input order."""
        assigned_ids = [-1] * len(boxes)
        used_tracks: set[int] = set()

        # Greedy best-IoU matching
        candidates: list[tuple[float, int, int]] = []
        for det_idx, box in enumerate(boxes):
            for tid, state in self._tracks.items():
                iou = compute_iou(box, state.bbox)
                if iou >= self.iou_threshold:
                    candidates.append((iou, det_idx, tid))

        candidates.sort(key=lambda item: item[0], reverse=True)
        for _, det_idx, tid in candidates:
            if assigned_ids[det_idx] != -1 or tid in used_tracks:
                continue
            assigned_ids[det_idx] = tid
            used_tracks.add(tid)
            self._tracks[tid].bbox = boxes[det_idx]
            self._tracks[tid].last_seen_frame = frame_index
            self._tracks[tid].missed_frames = 0

        # Age unmatched tracks
        expired: list[int] = []
        for tid, state in self._tracks.items():
            if tid not in used_tracks:
                state.missed_frames += 1
                if state.missed_frames > self.max_missed:
                    expired.append(tid)
        for tid in expired:
            del self._tracks[tid]

        # Create new tracks for unmatched detections
        for det_idx, box in enumerate(boxes):
            if assigned_ids[det_idx] == -1:
                tid = self._next_id
                self._next_id += 1
                self._tracks[tid] = TrackState(
                    track_id=tid,
                    bbox=box,
                    last_seen_frame=frame_index,
                )
                assigned_ids[det_idx] = tid

        return assigned_ids

    def should_log(
        self,
        track_id: int,
        violation_key: str,
        timestamp_sec: float,
        cooldown_sec: float,
    ) -> bool:
        """Return True if this track+violation combo is outside its cooldown window."""
        state = self._tracks.get(track_id)
        if state is None:
            return True
        prev_ts = state.last_logged_at.get(violation_key)
        if prev_ts is not None and (timestamp_sec - prev_ts) < cooldown_sec:
            return False
        state.last_logged_at[violation_key] = timestamp_sec
        return True
