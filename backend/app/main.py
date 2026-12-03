"""Main FastAPI application entry point for FaceGuard AI."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import router as api_router
from app.core.config import CORS_ORIGINS, STORAGE_DIR
from app.db.database import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize SQLite schema and default settings at startup."""
    init_db()
    yield


app = FastAPI(
    title="FaceGuard AI — Live & Video PPE + Face Compliance API",
    version="2.0.0",
    description=(
        "Master-level Computer Vision API combining YOLOv8 safety helmet detection, "
        "face mask compliance analysis, and YuNet/SFace personnel verification."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/storage", StaticFiles(directory=str(STORAGE_DIR)), name="storage")
app.include_router(api_router)
