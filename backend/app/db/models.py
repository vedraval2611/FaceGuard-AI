"""ORM models for sessions, violations, authorized personnel, and settings."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


def utcnow() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class AnalysisSession(Base):
    """Represents a video forensics job or a live monitoring session."""

    __tablename__ = "analysis_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="video")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    input_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    output_video_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    progress: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fps: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_frames: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    processed_frames: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    frame_stride: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    total_detections: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    compliant_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    violation_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    helmet_violations: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mask_violations: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unauthorized_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    compliance_rate: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    violations: Mapped[list["ViolationEvent"]] = relationship(
        "ViolationEvent",
        back_populates="session",
        cascade="all, delete-orphan",
    )


class ViolationEvent(Base):
    """Stores an individual deduplicated PPE or unauthorized access violation."""

    __tablename__ = "violation_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("analysis_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    track_id: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    frame_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    timestamp_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    video_timestamp: Mapped[str] = mapped_column(String(32), nullable=False, default="00:00:00.000")
    violation_types: Mapped[str] = mapped_column(String(200), nullable=False)
    helmet_status: Mapped[str] = mapped_column(String(32), nullable=False, default="Unknown")
    mask_status: Mapped[str] = mapped_column(String(32), nullable=False, default="Unknown")
    auth_status: Mapped[str] = mapped_column(String(32), nullable=False, default="Unauthorized")
    person_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Unauthorized Person")
    employee_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="HIGH")
    helmet_conf: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    mask_conf: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    face_similarity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    bbox_json: Mapped[str] = mapped_column(String(128), nullable=False, default="[0,0,0,0]")
    evidence_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped[AnalysisSession] = relationship("AnalysisSession", back_populates="violations")


class AuthorizedPerson(Base):
    """Registered personnel profile with stored facial embedding vector."""

    __tablename__ = "authorized_personnel"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    employee_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    department: Mapped[str] = mapped_column(String(120), nullable=False, default="Operations")
    role: Mapped[str] = mapped_column(String(120), nullable=False, default="Engineer")
    zone_access: Mapped[str] = mapped_column(String(120), nullable=False, default="All Zones")
    photo_path: Mapped[str] = mapped_column(String(500), nullable=False)
    embedding_json: Mapped[str] = mapped_column(Text, nullable=False)
    embedding_model: Mapped[str] = mapped_column(String(64), nullable=False, default="sface_128d")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemSetting(Base):
    """Persistent threshold and pipeline configuration."""

    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    helmet_conf_threshold: Mapped[float] = mapped_column(Float, nullable=False, default=0.45)
    mask_conf_threshold: Mapped[float] = mapped_column(Float, nullable=False, default=0.45)
    face_similarity_threshold: Mapped[float] = mapped_column(Float, nullable=False, default=0.363)
    frame_stride: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    violation_cooldown_sec: Mapped[float] = mapped_column(Float, nullable=False, default=4.0)
    enable_helmet: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    enable_mask: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    enable_face_auth: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sound_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    strict_zero_trust: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
