"""Pydantic schemas for FaceGuard AI REST and WebSocket payloads."""

from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class SystemSettingSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    helmet_conf_threshold: float = Field(ge=0.1, le=0.95)
    mask_conf_threshold: float = Field(ge=0.1, le=0.95)
    face_similarity_threshold: float = Field(ge=0.1, le=0.95)
    frame_stride: int = Field(ge=1, le=60)
    violation_cooldown_sec: float = Field(ge=0.5, le=60.0)
    enable_helmet: bool
    enable_mask: bool
    enable_face_auth: bool
    sound_alerts: bool
    strict_zero_trust: bool = False


class SystemSettingUpdate(BaseModel):
    helmet_conf_threshold: float | None = Field(default=None, ge=0.1, le=0.95)
    mask_conf_threshold: float | None = Field(default=None, ge=0.1, le=0.95)
    face_similarity_threshold: float | None = Field(default=None, ge=0.1, le=0.95)
    frame_stride: int | None = Field(default=None, ge=1, le=60)
    violation_cooldown_sec: float | None = Field(default=None, ge=0.5, le=60.0)
    enable_helmet: bool | None = None
    enable_mask: bool | None = None
    enable_face_auth: bool | None = None
    sound_alerts: bool | None = None
    strict_zero_trust: bool | None = None


class AuthorizedPersonOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    employee_code: str
    full_name: str
    department: str
    role: str
    zone_access: str
    photo_path: str
    embedding_model: str
    is_active: bool
    created_at: datetime


class ViolationEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    session_id: str
    track_id: int
    frame_number: int
    timestamp_sec: float
    video_timestamp: str
    violation_types: str
    helmet_status: str
    mask_status: str
    auth_status: str
    person_name: str
    employee_code: str | None
    severity: str
    helmet_conf: float
    mask_conf: float
    face_similarity: float
    bbox_json: str
    evidence_path: str | None
    acknowledged: bool
    notes: str | None
    created_at: datetime


class ViolationAcknowledgeIn(BaseModel):
    acknowledged: bool = True
    notes: str | None = None


class ViolationBulkDeleteIn(BaseModel):
    ids: list[int] | None = None
    acknowledged_only: bool = False
    clear_all: bool = False


class ViolationBulkAcknowledgeIn(BaseModel):
    ids: list[int]
    acknowledged: bool = True


class AnalysisSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_type: str
    title: str
    filename: str | None
    source_video_url: str | None = None
    output_video_path: str | None
    status: str
    progress: float
    fps: float
    total_frames: int
    processed_frames: int
    duration_sec: float
    frame_stride: int
    total_detections: int
    compliant_count: int
    violation_count: int
    helmet_violations: int
    mask_violations: int
    unauthorized_count: int
    compliance_rate: float
    error_message: str | None
    created_at: datetime
    completed_at: datetime | None


class AnalyticsSummaryOut(BaseModel):
    total_sessions: int
    total_detections: int
    total_violations: int
    helmet_violations: int
    mask_violations: int
    unauthorized_count: int
    unacknowledged_count: int
    authorized_personnel_count: int
    overall_compliance_rate: float
    severity_breakdown: dict[str, int]
    recent_trend: list[dict]
    engine_status: dict
