"""Background video extraction, PPE analysis, evidence saving, timeline JSON, and video export."""

from __future__ import annotations

import json
import logging
import threading
from datetime import datetime, timezone

import cv2
import numpy as np

from app.core.config import EVIDENCE_DIR, PROCESSED_DIR
from app.db.database import SessionLocal
from app.db.models import AnalysisSession, AuthorizedPerson, SystemSetting, ViolationEvent
from app.services.face_engine import GalleryEntry
from app.services.ppe_engine import ppe_pipeline
from app.services.tracker import CentroidIoUTracker

logger = logging.getLogger(__name__)


def format_video_timestamp(seconds: float) -> str:
    """Format seconds into HH:MM:SS.mmm string."""
    seconds = max(0.0, seconds)
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    millis = int(round((seconds - int(seconds)) * 1000)) % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{millis:03d}"


def load_active_gallery(db) -> list[GalleryEntry]:
    """Load active personnel embeddings from SQLite."""
    rows = db.query(AuthorizedPerson).filter(AuthorizedPerson.is_active.is_(True)).all()
    entries: list[GalleryEntry] = []
    for row in rows:
        try:
            vec = np.array(json.loads(row.embedding_json), dtype=np.float32)
            entries.append(
                GalleryEntry(
                    person_id=row.id,
                    employee_code=row.employee_code,
                    full_name=row.full_name,
                    embedding=vec,
                    embedding_model=row.embedding_model,
                )
            )
        except Exception as exc:
            logger.warning("Skipping invalid embedding for %s: %s", row.employee_code, exc)
    return entries


def _open_mp4_writer(
    session_id: str, fps: float, width: int, height: int
) -> tuple[cv2.VideoWriter | None, str | None]:
    """Open an MP4 VideoWriter (avc1 if available, otherwise mp4v)."""
    for fourcc_str in ("avc1", "mp4v"):
        filename = f"{session_id}.mp4"
        out_path = PROCESSED_DIR / filename
        writer = cv2.VideoWriter(
            str(out_path),
            cv2.VideoWriter_fourcc(*fourcc_str),
            max(1.0, fps),
            (width, height),
        )
        if writer.isOpened():
            return writer, f"/storage/processed/{filename}"
        writer.release()
    return None, None


def process_video_session(session_id: str) -> None:
    """Process an uploaded video file frame-by-frame in a background worker thread."""
    db = SessionLocal()
    cap = None
    writer = None
    try:
        session = db.get(AnalysisSession, session_id)
        if session is None or not session.input_path:
            return

        settings = db.get(SystemSetting, 1) or SystemSetting(id=1)
        gallery = load_active_gallery(db)
        tracker = CentroidIoUTracker()

        session.status = "processing"
        session.progress = 2.0
        db.commit()

        cap = cv2.VideoCapture(session.input_path)
        if not cap.isOpened():
            raise RuntimeError("Unable to open uploaded video file with OpenCV.")

        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if fps <= 0.1 or fps > 120.0:
            fps = 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 480)
        duration_sec = (total_frames / fps) if total_frames > 0 else 0.0

        session.fps = fps
        session.total_frames = total_frames
        session.duration_sec = round(duration_sec, 2)
        db.commit()

        stride = max(1, session.frame_stride or settings.frame_stride)
        output_fps = max(1.0, fps / stride)
        writer, output_rel_url = _open_mp4_writer(session_id, output_fps, width, height)

        timeline_frames: list[dict] = []
        frame_idx = 0
        processed = 0
        total_detections = 0
        compliant_count = 0
        violation_count = 0
        helmet_v = 0
        mask_v = 0
        unauth_v = 0

        while True:
            ret, frame = cap.read()
            if not ret:
                break

            if frame_idx % stride == 0:
                timestamp_sec = frame_idx / fps
                ts_label = format_video_timestamp(timestamp_sec)

                annotated, analyses, stats = ppe_pipeline.analyze_frame(
                    frame,
                    gallery=gallery,
                    tracker=tracker,
                    frame_idx=frame_idx,
                    helmet_conf_thresh=settings.helmet_conf_threshold,
                    mask_conf_thresh=settings.mask_conf_threshold,
                    face_sim_thresh=settings.face_similarity_threshold,
                    enable_helmet=settings.enable_helmet,
                    enable_mask=settings.enable_mask,
                    enable_face_auth=settings.enable_face_auth,
                    strict_zero_trust=settings.strict_zero_trust,
                    draw_overlay=True,
                )

                if writer is not None:
                    writer.write(annotated)

                timeline_frames.append(
                    {
                        "frame_number": frame_idx,
                        "timestamp_sec": round(timestamp_sec, 3),
                        "detections": [
                            {
                                "track_id": a.track_id,
                                "bbox": a.bbox,
                                "face_bbox": a.face_bbox,
                                "helmet_status": a.helmet_status,
                                "helmet_conf": a.helmet_conf,
                                "mask_status": a.mask_status,
                                "mask_conf": a.mask_conf,
                                "auth_status": a.auth_status,
                                "person_name": a.person_name,
                                "severity": a.severity,
                                "is_compliant": a.is_compliant,
                                "alert_message": a.alert_message,
                            }
                            for a in analyses
                        ],
                    }
                )

                processed += 1
                total_detections += stats["total_people"]
                compliant_count += stats["compliant_people"]

                for item in analyses:
                    if item.is_compliant:
                        continue
                    v_key = ",".join(sorted(item.violation_types))
                    if not tracker.should_log(
                        item.track_id, v_key, timestamp_sec, settings.violation_cooldown_sec
                    ):
                        continue

                    evidence_name = f"{session_id}_f{frame_idx}_t{item.track_id}.jpg"
                    evidence_full = EVIDENCE_DIR / evidence_name
                    cv2.imwrite(str(evidence_full), annotated, [cv2.IMWRITE_JPEG_QUALITY, 88])

                    violation_count += 1
                    if "NO_HELMET" in item.violation_types:
                        helmet_v += 1
                    if "NO_MASK" in item.violation_types:
                        mask_v += 1
                    if "UNAUTHORIZED" in item.violation_types:
                        unauth_v += 1

                    db.add(
                        ViolationEvent(
                            session_id=session_id,
                            track_id=item.track_id,
                            frame_number=frame_idx,
                            timestamp_sec=round(timestamp_sec, 3),
                            video_timestamp=ts_label,
                            violation_types=v_key,
                            helmet_status=item.helmet_status,
                            mask_status=item.mask_status,
                            auth_status=item.auth_status,
                            person_name=item.person_name,
                            employee_code=item.employee_code,
                            severity=item.severity,
                            helmet_conf=item.helmet_conf,
                            mask_conf=item.mask_conf,
                            face_similarity=item.face_similarity,
                            bbox_json=json.dumps(item.bbox),
                            evidence_path=f"/storage/evidence/{evidence_name}",
                        )
                    )

                if processed % 5 == 0:
                    pct = min(98.0, (frame_idx / max(1, total_frames)) * 100.0) if total_frames > 0 else 50.0
                    session.progress = round(pct, 1)
                    session.processed_frames = processed
                    session.total_detections = total_detections
                    session.compliant_count = compliant_count
                    session.violation_count = violation_count
                    session.helmet_violations = helmet_v
                    session.mask_violations = mask_v
                    session.unauthorized_count = unauth_v
                    session.compliance_rate = (
                        round((compliant_count / total_detections) * 100.0, 1)
                        if total_detections > 0
                        else 100.0
                    )
                    db.commit()

            frame_idx += 1

        timeline_path = PROCESSED_DIR / f"{session_id}_timeline.json"
        timeline_payload = {
            "session_id": session_id,
            "width": width,
            "height": height,
            "fps": fps,
            "frame_stride": stride,
            "duration_sec": round(frame_idx / fps, 2),
            "frames": timeline_frames,
        }
        timeline_path.write_text(json.dumps(timeline_payload), encoding="utf-8")

        session.output_video_path = output_rel_url
        session.status = "completed"
        session.progress = 100.0
        session.processed_frames = processed
        session.total_frames = max(total_frames, frame_idx)
        session.duration_sec = round(frame_idx / fps, 2)
        session.total_detections = total_detections
        session.compliant_count = compliant_count
        session.violation_count = violation_count
        session.helmet_violations = helmet_v
        session.mask_violations = mask_v
        session.unauthorized_count = unauth_v
        session.compliance_rate = (
            round((compliant_count / total_detections) * 100.0, 1)
            if total_detections > 0
            else 100.0
        )
        session.completed_at = datetime.now(timezone.utc)
        db.commit()

    except Exception as exc:
        logger.exception("Video processing failed for session %s", session_id)
        session = db.get(AnalysisSession, session_id)
        if session is not None:
            session.status = "failed"
            session.error_message = str(exc)
            db.commit()
    finally:
        if cap is not None:
            cap.release()
        if writer is not None:
            writer.release()
        db.close()


def launch_video_job(session_id: str) -> None:
    """Spawn a daemon worker thread to analyze the uploaded video."""
    thread = threading.Thread(
        target=process_video_session,
        args=(session_id,),
        daemon=True,
        name=f"video-job-{session_id[:8]}",
    )
    thread.start()
