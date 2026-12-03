"""SQLAlchemy engine, session factory, and initialization helpers."""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import DATABASE_URL


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""


engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables if needed, migrate lightweight columns, and ensure default settings exist."""
    from app.db import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(system_settings)"))}
        if "strict_zero_trust" not in cols:
            conn.execute(
                text("ALTER TABLE system_settings ADD COLUMN strict_zero_trust BOOLEAN NOT NULL DEFAULT 0")
            )

    with SessionLocal() as db:
        existing = db.get(models.SystemSetting, 1)
        if existing is None:
            db.add(models.SystemSetting(id=1))
            db.commit()
