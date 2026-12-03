"""Application configuration and directory management for FaceGuard AI."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
YOLO_CONFIG_DIR = BASE_DIR / ".yolo_config"
YOLO_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("YOLO_CONFIG_DIR", str(YOLO_CONFIG_DIR))

STORAGE_DIR = BASE_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
PROCESSED_DIR = STORAGE_DIR / "processed"
EVIDENCE_DIR = STORAGE_DIR / "evidence"
PERSONNEL_DIR = STORAGE_DIR / "personnel"
MODELS_DIR = BASE_DIR / "models"

for directory in (
    STORAGE_DIR,
    UPLOADS_DIR,
    PROCESSED_DIR,
    EVIDENCE_DIR,
    PERSONNEL_DIR,
    MODELS_DIR,
):
    directory.mkdir(parents=True, exist_ok=True)

DATABASE_PATH = BASE_DIR / "faceguard.db"
DATABASE_URL = f"sqlite:///{DATABASE_PATH.as_posix()}"

YOLO_BASE_MODEL = MODELS_DIR / "yolov8n.pt"
HELMET_MODEL_PATH = MODELS_DIR / "helmet_yolov8.pt"
MASK_MODEL_PATH = MODELS_DIR / "mask_yolov8.pt"
YUNET_MODEL_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
SFACE_MODEL_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm"}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
