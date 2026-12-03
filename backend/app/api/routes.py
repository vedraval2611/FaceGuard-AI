"""REST and WebSocket routes for video forensics, live webcam/RTSP monitoring, personnel, and reports."""

from __future__ import annotations

import asyncio
import base64
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import cv2
import numpy as np
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_VIDEO_EXTENSIONS,
    EVIDENCE_DIR,
    HELMET_MODEL_PATH,
    MASK_MODEL_PATH,
    PERSONNEL_DIR,
    PROCESSED_DIR,
    UPLOADS_DIR,
)
from app.db.database import SessionLocal, get_db
from app.db.models import AnalysisSession, AuthorizedPerson, SystemSetting, ViolationEvent
from app.db.schemas import (
    AnalysisSessionOut,
    AnalyticsSummaryOut,
    AuthorizedPersonOut,
    SystemSettingSchema,
    SystemSettingUpdate,
    ViolationAcknowledgeIn,
    ViolationBulkAcknowledgeIn,
    ViolationBulkDeleteIn,
    ViolationEventOut,
)
from app.services.face_engine import face_engine
from app.services.ppe_engine import ppe_pipeline
from app.services.report_service import generate_compliance_pdf, generate_violations_csv
from app.services.tracker import CentroidIoUTracker
from app.services.video_processor import (
    format_video_timestamp,
    launch_video_job,
    load_active_gallery,
)

router = APIRouter(prefix="/api", tags=["FaceGuard AI"])


def _serialize_session(session: AnalysisSession) -> AnalysisSessionOut:
    out = AnalysisSessionOut.model_validate(session)
    if session.input_path:
        out.source_video_url = f"/storage/uploads/{Path(session.input_path).name}"
    return out


@router.get("/health")
def health_check() -> dict:
    """Return service health and active AI model diagnostics."""
    return {
        "status": "ok",
        "service": "FaceGuard AI",
        "engines": ppe_pipeline.get_engine_status(),
    }


@router.get("/analytics/summary", response_model=AnalyticsSummaryOut)
def get_analytics_summary(db: Session = Depends(get_db)) -> AnalyticsSummaryOut:
    """Compute global compliance KPIs, severity breakdown, and recent session trends."""
    sessions = (
        db.query(AnalysisSession)
        .order_by(desc(AnalysisSession.created_at))
        .all()
    )
    violations = db.query(ViolationEvent).all()
    personnel_count = (
        db.query(AuthorizedPerson)
        .filter(AuthorizedPerson.is_active.is_(True))
        .count()
    )

    total_detections = sum(s.total_detections for s in sessions)
    compliant_total = sum(s.compliant_count for s in sessions)
    overall_compliance = (
        round((compliant_total / total_detections) * 100.0, 1)
        if total_detections > 0
        else 100.0
    )

    severity_breakdown = {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0}
    for v in violations:
        if v.severity in severity_breakdown:
            severity_breakdown[v.severity] += 1

    helmet_v = sum(1 for v in violations if "NO_HELMET" in v.violation_types)
    mask_v = sum(1 for v in violations if "NO_MASK" in v.violation_types)
    unauth_v = sum(1 for v in violations if "UNAUTHORIZED" in v.violation_types)
    unacked = sum(1 for v in violations if not v.acknowledged)

    recent_trend = [
        {
            "id": s.id,
            "label": s.title[:18],
            "source_type": s.source_type,
            "compliance_rate": s.compliance_rate,
            "violations": s.violation_count,
            "detections": s.total_detections,
        }
        for s in reversed(sessions[:8])
    ]

    return AnalyticsSummaryOut(
        total_sessions=len(sessions),
        total_detections=total_detections,
        total_violations=len(violations),
        helmet_violations=helmet_v,
        mask_violations=mask_v,
        unauthorized_count=unauth_v,
        unacknowledged_count=unacked,
        authorized_personnel_count=personnel_count,
        overall_compliance_rate=overall_compliance,
        severity_breakdown=severity_breakdown,
        recent_trend=recent_trend,
        engine_status=ppe_pipeline.get_engine_status(),
    )


@router.get("/settings", response_model=SystemSettingSchema)
def get_settings(db: Session = Depends(get_db)) -> SystemSetting:
    setting = db.get(SystemSetting, 1)
    if setting is None:
        setting = SystemSetting(id=1)
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


@router.put("/settings", response_model=SystemSettingSchema)
def update_settings(payload: SystemSettingUpdate, db: Session = Depends(get_db)) -> SystemSetting:
    setting = db.get(SystemSetting, 1)
    if setting is None:
        setting = SystemSetting(id=1)
        db.add(setting)

    for field_name, value in payload.model_dump(exclude_none=True).items():
        setattr(setting, field_name, value)

    db.commit()
    db.refresh(setting)
    return setting


@router.post("/models/upload")
async def upload_custom_model(
    model_type: str = Form(...),
    weights: UploadFile = File(...),
) -> dict:
    """Upload custom YOLOv8 .pt weights for helmet or mask detection."""
    normalized = model_type.lower().strip()
    if normalized not in {"helmet", "mask"}:
        raise HTTPException(status_code=400, detail="model_type must be 'helmet' or 'mask'")

    ext = Path(weights.filename or "").suffix.lower()
    if ext != ".pt":
        raise HTTPException(status_code=400, detail="Only PyTorch/Ultralytics .pt weight files are supported.")

    target = HELMET_MODEL_PATH if normalized == "helmet" else MASK_MODEL_PATH
    content = await weights.read()
    target.write_bytes(content)
    ppe_pipeline.reload_models()

    return {
        "message": f"Custom {normalized} weights installed and loaded.",
        "engines": ppe_pipeline.get_engine_status(),
    }


@router.get("/personnel", response_model=list[AuthorizedPersonOut])
def list_personnel(db: Session = Depends(get_db)) -> list[AuthorizedPerson]:
    return db.query(AuthorizedPerson).order_by(desc(AuthorizedPerson.created_at)).all()


@router.post("/personnel", response_model=AuthorizedPersonOut)
async def enroll_person(
    employee_code: str = Form(...),
    full_name: str = Form(...),
    department: str = Form("Operations"),
    role: str = Form("Engineer"),
    zone_access: str = Form("All Zones"),
    photo: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> AuthorizedPerson:
    """Enroll an authorized employee and extract their 128-D face embedding."""
    existing = (
        db.query(AuthorizedPerson)
        .filter(AuthorizedPerson.employee_code == employee_code.strip())
        .first()
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"Employee code '{employee_code}' already exists.")

    ext = Path(photo.filename or "photo.jpg").suffix.lower() or ".jpg"
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported image format. Use JPG, PNG, or WEBP.")

    raw_bytes = await photo.read()
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    img_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img_bgr is None:
        raise HTTPException(status_code=400, detail="Could not decode uploaded image.")

    try:
        embedding, emb_model, _ = face_engine.extract_enrollment_embedding(img_bgr)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    person_id = str(uuid4())
    safe_name = f"{person_id}{ext}"
    save_path = PERSONNEL_DIR / safe_name
    save_path.write_bytes(raw_bytes)

    person = AuthorizedPerson(
        id=person_id,
        employee_code=employee_code.strip(),
        full_name=full_name.strip(),
        department=department.strip(),
        role=role.strip(),
        zone_access=zone_access.strip(),
        photo_path=f"/storage/personnel/{safe_name}",
        embedding_json=json.dumps(embedding),
        embedding_model=emb_model,
        is_active=True,
    )
    db.add(person)
    db.commit()
    db.refresh(person)
    return person


@router.patch("/personnel/{person_id}/toggle", response_model=AuthorizedPersonOut)
def toggle_person_active(person_id: str, db: Session = Depends(get_db)) -> AuthorizedPerson:
    person = db.get(AuthorizedPerson, person_id)
    if person is None:
        raise HTTPException(status_code=404, detail="Personnel record not found.")
    person.is_active = not person.is_active
    db.commit()
    db.refresh(person)
    return person


@router.delete("/personnel/{person_id}")
def delete_person(person_id: str, db: Session = Depends(get_db)) -> dict:
    person = db.get(AuthorizedPerson, person_id)
    if person is None:
        raise HTTPException(status_code=404, detail="Personnel record not found.")
    db.delete(person)
    db.commit()
    return {"deleted": True, "id": person_id}


@router.post("/videos/upload", response_model=AnalysisSessionOut)
async def upload_video(
    file: UploadFile = File(...),
    title: str | None = Form(None),
    frame_stride: int | None = Form(None),
    db: Session = Depends(get_db),
) -> AnalysisSessionOut:
    """Upload a video (MP4/AVI/MOV/MKV/WEBM) and launch async PPE + Face detection."""
    orig_name = file.filename or "upload.mp4"
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}",
        )

    settings = db.get(SystemSetting, 1) or SystemSetting(id=1)
    stride = max(1, frame_stride or settings.frame_stride)
    session_id = str(uuid4())
    dest_path = UPLOADS_DIR / f"{session_id}{ext}"

    with dest_path.open("wb") as out_f:
        while chunk := await file.read(1024 * 1024):
            out_f.write(chunk)

    session = AnalysisSession(
        id=session_id,
        source_type="video",
        title=(title or Path(orig_name).stem).strip()[:200],
        filename=orig_name,
        input_path=str(dest_path),
        status="queued",
        progress=0.0,
        frame_stride=stride,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    launch_video_job(session_id)
    return _serialize_session(session)


@router.get("/sessions", response_model=list[AnalysisSessionOut])
def list_sessions(
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[AnalysisSessionOut]:
    rows = (
        db.query(AnalysisSession)
        .order_by(desc(AnalysisSession.created_at))
        .limit(limit)
        .all()
    )
    return [_serialize_session(r) for r in rows]


@router.get("/sessions/{session_id}", response_model=AnalysisSessionOut)
def get_session(session_id: str, db: Session = Depends(get_db)) -> AnalysisSessionOut:
    session = db.get(AnalysisSession, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    return _serialize_session(session)


@router.get("/sessions/{session_id}/timeline")
def get_session_timeline(session_id: str) -> dict:
    """Return synchronized per-frame bounding boxes for interactive video player overlays."""
    timeline_path = PROCESSED_DIR / f"{session_id}_timeline.json"
    if not timeline_path.exists():
        return {"session_id": session_id, "frames": []}
    return json.loads(timeline_path.read_text(encoding="utf-8"))


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, db: Session = Depends(get_db)) -> dict:
    session = db.get(AnalysisSession, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    db.delete(session)
    db.commit()
    return {"deleted": True, "id": session_id}


@router.post("/live/sessions", response_model=AnalysisSessionOut)
def create_live_session(
    title: str = Form("Live Camera Feed"),
    db: Session = Depends(get_db),
) -> AnalysisSessionOut:
    """Create a persistent session record for real-time webcam or RTSP monitoring."""
    session = AnalysisSession(
        id=str(uuid4()),
        source_type="live",
        title=title.strip()[:200] or "Live Camera Feed",
        status="active",
        progress=100.0,
        frame_stride=1,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.post("/live/sessions/{session_id}/end", response_model=AnalysisSessionOut)
def end_live_session(session_id: str, db: Session = Depends(get_db)) -> AnalysisSessionOut:
    session = db.get(AnalysisSession, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Live session not found.")
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return _serialize_session(session)


@router.get("/violations", response_model=list[ViolationEventOut])
def list_violations(
    session_id: str | None = None,
    violation_type: str | None = None,
    severity: str | None = None,
    acknowledged: bool | None = None,
    search: str | None = None,
    limit: int = Query(default=150, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> list[ViolationEvent]:
    query = db.query(ViolationEvent)
    if session_id:
        query = query.filter(ViolationEvent.session_id == session_id)
    if violation_type:
        query = query.filter(ViolationEvent.violation_types.contains(violation_type))
    if severity:
        query = query.filter(ViolationEvent.severity == severity.upper())
    if acknowledged is not None:
        query = query.filter(ViolationEvent.acknowledged == acknowledged)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (ViolationEvent.person_name.ilike(term))
            | (ViolationEvent.violation_types.ilike(term))
            | (ViolationEvent.video_timestamp.ilike(term))
        )
    return query.order_by(desc(ViolationEvent.id)).limit(limit).all()


@router.patch("/violations/{violation_id}/acknowledge", response_model=ViolationEventOut)
def acknowledge_violation(
    violation_id: int,
    payload: ViolationAcknowledgeIn,
    db: Session = Depends(get_db),
) -> ViolationEvent:
    event = db.get(ViolationEvent, violation_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Violation record not found.")
    event.acknowledged = payload.acknowledged
    if payload.notes is not None:
        event.notes = payload.notes
    db.commit()
    db.refresh(event)
    return event


def _cleanup_evidence_file(evidence_path: str | None) -> None:
    if not evidence_path:
        return
    filename = Path(evidence_path).name
    target = EVIDENCE_DIR / filename
    if target.exists() and target.is_file():
        target.unlink(missing_ok=True)


def _recalculate_sessions(db: Session, session_ids: set[str]) -> None:
    for sid in session_ids:
        session = db.get(AnalysisSession, sid)
        if session is None:
            continue
        remaining = db.query(ViolationEvent).filter(ViolationEvent.session_id == sid).all()
        session.violation_count = len(remaining)
        session.helmet_violations = sum(1 for v in remaining if "NO_HELMET" in v.violation_types)
        session.mask_violations = sum(1 for v in remaining if "NO_MASK" in v.violation_types)
        session.unauthorized_count = sum(1 for v in remaining if "UNAUTHORIZED" in v.violation_types)


@router.delete("/violations/{violation_id}")
def delete_violation(violation_id: int, db: Session = Depends(get_db)) -> dict:
    """Delete a single violation event and its evidence snapshot."""
    event = db.get(ViolationEvent, violation_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Violation record not found.")
    sid = event.session_id
    _cleanup_evidence_file(event.evidence_path)
    db.delete(event)
    db.flush()
    _recalculate_sessions(db, {sid})
    db.commit()
    return {"deleted": True, "id": violation_id}


@router.post("/violations/bulk-acknowledge")
def bulk_acknowledge_violations(
    payload: ViolationBulkAcknowledgeIn,
    db: Session = Depends(get_db),
) -> dict:
    """Acknowledge or unacknowledge multiple violation records at once."""
    if not payload.ids:
        return {"updated": 0}
    events = db.query(ViolationEvent).filter(ViolationEvent.id.in_(payload.ids)).all()
    for ev in events:
        ev.acknowledged = payload.acknowledged
    db.commit()
    return {"updated": len(events)}


@router.post("/violations/bulk-delete")
def bulk_delete_violations(
    payload: ViolationBulkDeleteIn,
    db: Session = Depends(get_db),
) -> dict:
    """Delete selected, acknowledged-only, or all violation audit logs."""
    query = db.query(ViolationEvent)
    if payload.clear_all:
        events = query.all()
    elif payload.acknowledged_only:
        events = query.filter(ViolationEvent.acknowledged.is_(True)).all()
    elif payload.ids:
        events = query.filter(ViolationEvent.id.in_(payload.ids)).all()
    else:
        return {"deleted": 0}

    affected_sessions = {ev.session_id for ev in events}
    for ev in events:
        _cleanup_evidence_file(ev.evidence_path)
        db.delete(ev)

    db.flush()
    _recalculate_sessions(db, affected_sessions)
    db.commit()
    return {"deleted": len(events)}


@router.get("/reports/csv")
def export_csv_report(
    session_id: str | None = None,
    db: Session = Depends(get_db),
) -> Response:
    query = db.query(ViolationEvent)
    if session_id:
        query = query.filter(ViolationEvent.session_id == session_id)
    violations = query.order_by(desc(ViolationEvent.id)).all()
    csv_bytes = generate_violations_csv(violations)
    filename = f"faceguard_violations_{session_id[:8] if session_id else 'all'}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/reports/pdf")
def export_pdf_report(
    session_id: str | None = None,
    db: Session = Depends(get_db),
) -> Response:
    query = db.query(ViolationEvent)
    session = None
    if session_id:
        query = query.filter(ViolationEvent.session_id == session_id)
        session = db.get(AnalysisSession, session_id)
    violations = query.order_by(desc(ViolationEvent.id)).all()
    pdf_bytes = generate_compliance_pdf(violations, session=session)
    filename = f"faceguard_audit_{session_id[:8] if session_id else 'all'}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _process_live_frame(
    frame_bgr: np.ndarray,
    session_id: str,
    frame_idx: int,
    elapsed_sec: float,
    tracker: CentroidIoUTracker,
) -> dict:
    """Shared live frame inference + DB violation persistence for webcam and RTSP streams."""
    ts_label = format_video_timestamp(elapsed_sec)

    with SessionLocal() as db:
        settings = db.get(SystemSetting, 1) or SystemSetting(id=1)
        gallery = load_active_gallery(db)

        annotated, analyses, stats = ppe_pipeline.analyze_frame(
            frame_bgr,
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
            include_face_crops=True,
        )
        roster_count = len(gallery)

        session = db.get(AnalysisSession, session_id)
        new_violations: list[dict] = []

        if session is not None:
            session.processed_frames += 1
            session.total_detections += stats["total_people"]
            session.compliant_count += stats["compliant_people"]
            session.duration_sec = round(elapsed_sec, 1)

            for item in analyses:
                if item.is_compliant:
                    continue
                v_key = ",".join(sorted(item.violation_types))
                if not tracker.should_log(
                    item.track_id, v_key, elapsed_sec, settings.violation_cooldown_sec
                ):
                    continue

                evidence_name = f"live_{session_id[:8]}_f{frame_idx}_t{item.track_id}.jpg"
                evidence_full = EVIDENCE_DIR / evidence_name
                cv2.imwrite(str(evidence_full), annotated, [cv2.IMWRITE_JPEG_QUALITY, 85])

                session.violation_count += 1
                if "NO_HELMET" in item.violation_types:
                    session.helmet_violations += 1
                if "NO_MASK" in item.violation_types:
                    session.mask_violations += 1
                if "UNAUTHORIZED" in item.violation_types:
                    session.unauthorized_count += 1

                event = ViolationEvent(
                    session_id=session_id,
                    track_id=item.track_id,
                    frame_number=frame_idx,
                    timestamp_sec=round(elapsed_sec, 3),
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
                db.add(event)
                db.flush()
                new_violations.append(
                    {
                        "id": event.id,
                        "video_timestamp": ts_label,
                        "person_name": item.person_name,
                        "violation_types": v_key,
                        "severity": item.severity,
                        "evidence_path": event.evidence_path,
                    }
                )

            session.compliance_rate = (
                round((session.compliant_count / session.total_detections) * 100.0, 1)
                if session.total_detections > 0
                else 100.0
            )
            db.commit()

    ok, enc = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 82])
    annotated_b64 = (
        "data:image/jpeg;base64," + base64.b64encode(enc.tobytes()).decode("ascii")
        if ok
        else ""
    )

    return {
        "frame_idx": frame_idx,
        "timestamp": ts_label,
        "roster_count": roster_count,
        "stats": stats,
        "detections": [
            {
                "track_id": a.track_id,
                "bbox": a.bbox,
                "face_bbox": a.face_bbox,
                "face_preview": a.face_preview,
                "helmet_status": a.helmet_status,
                "helmet_conf": a.helmet_conf,
                "mask_status": a.mask_status,
                "mask_conf": a.mask_conf,
                "auth_status": a.auth_status,
                "person_name": a.person_name,
                "employee_code": a.employee_code,
                "face_similarity": a.face_similarity,
                "violation_types": a.violation_types,
                "severity": a.severity,
                "is_compliant": a.is_compliant,
                "alert_message": a.alert_message,
            }
            for a in analyses
        ],
        "new_violations": new_violations,
        "annotated_image": annotated_b64,
    }


@router.websocket("/ws/live/{session_id}")
async def live_stream_websocket(websocket: WebSocket, session_id: str) -> None:
    """Real-time WebSocket stream receiving browser webcam JPEG frames and returning overlays."""
    await websocket.accept()
    tracker = CentroidIoUTracker()
    start_time = time.monotonic()
    frame_idx = 0

    try:
        while True:
            raw_text = await websocket.receive_text()
            payload = json.loads(raw_text)
            image_b64 = payload.get("image", "")
            if "," in image_b64:
                image_b64 = image_b64.split(",", 1)[1]
            if not image_b64:
                continue

            img_bytes = base64.b64decode(image_b64)
            np_arr = np.frombuffer(img_bytes, dtype=np.uint8)
            frame_bgr = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
            if frame_bgr is None:
                continue

            frame_idx += 1
            elapsed_sec = time.monotonic() - start_time
            out = await asyncio.to_thread(
                _process_live_frame, frame_bgr, session_id, frame_idx, elapsed_sec, tracker
            )
            await websocket.send_json(out)
    except WebSocketDisconnect:
        pass


@router.websocket("/ws/rtsp/{session_id}")
async def rtsp_stream_websocket(
    websocket: WebSocket,
    session_id: str,
    source: str = Query(default="0"),
) -> None:
    """Server-side RTSP / IP camera / local USB camera stream over WebSocket."""
    await websocket.accept()
    src: int | str = int(source) if source.isdigit() else source
    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        await websocket.send_json({"error": f"Unable to open camera/RTSP stream: {source}"})
        await websocket.close()
        return

    tracker = CentroidIoUTracker()
    start_time = time.monotonic()
    frame_idx = 0

    try:
        while True:
            ok, frame_bgr = await asyncio.to_thread(cap.read)
            if not ok or frame_bgr is None:
                await websocket.send_json({"error": "Stream ended or frame capture failed."})
                break

            h, w = frame_bgr.shape[:2]
            if w > 800:
                scale = 800.0 / w
                frame_bgr = cv2.resize(frame_bgr, (800, int(h * scale)))

            frame_idx += 1
            elapsed_sec = time.monotonic() - start_time
            out = await asyncio.to_thread(
                _process_live_frame, frame_bgr, session_id, frame_idx, elapsed_sec, tracker
            )
            await websocket.send_json(out)
            await asyncio.sleep(0.03)
    except WebSocketDisconnect:
        pass
    finally:
        cap.release()
