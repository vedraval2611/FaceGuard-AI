"""End-to-end backend test suite for FaceGuard AI using FastAPI TestClient."""

from __future__ import annotations

import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.db.database import SessionLocal, init_db  # noqa: E402
from app.db.models import AnalysisSession, ViolationEvent  # noqa: E402
from app.services.tracker import CentroidIoUTracker  # noqa: E402


class FaceGuardBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.client = TestClient(app)

    def test_health_and_trained_models(self) -> None:
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "ok")
        engines = data["engines"]
        self.assertTrue(engines["base_yolo_loaded"])
        self.assertTrue(engines["custom_helmet_loaded"])
        self.assertTrue(engines["custom_mask_loaded"])
        self.assertIn("Hardhat", engines["helmet_classes"])
        self.assertIn("Bermasker", engines["mask_classes"])

    def test_settings_roundtrip(self) -> None:
        res = self.client.get("/api/settings")
        self.assertEqual(res.status_code, 200)
        original = res.json()

        upd = self.client.put(
            "/api/settings",
            json={"frame_stride": 7, "enable_mask": True},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["frame_stride"], 7)

        self.client.put("/api/settings", json={"frame_stride": original["frame_stride"]})

    def test_tracker_deduplication(self) -> None:
        tracker = CentroidIoUTracker()
        ids_1 = tracker.update([[10, 10, 110, 210]], frame_index=0)
        ids_2 = tracker.update([[14, 12, 114, 212]], frame_index=1)
        self.assertEqual(ids_1, ids_2)
        self.assertTrue(tracker.should_log(ids_1[0], "NO_HELMET", 1.0, 4.0))
        self.assertFalse(tracker.should_log(ids_1[0], "NO_HELMET", 2.5, 4.0))
        self.assertTrue(tracker.should_log(ids_1[0], "NO_HELMET", 6.0, 4.0))

    def test_video_upload_timeline_and_reports(self) -> None:
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
            video_path = tmp.name

        try:
            writer = cv2.VideoWriter(
                video_path,
                cv2.VideoWriter_fourcc(*"mp4v"),
                8.0,
                (320, 240),
            )
            self.assertTrue(writer.isOpened())
            for idx in range(8):
                frame = np.zeros((240, 320, 3), dtype=np.uint8)
                cv2.putText(
                    frame,
                    f"Frame {idx}",
                    (40, 120),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.8,
                    (220, 220, 220),
                    2,
                )
                writer.write(frame)
            writer.release()

            with open(video_path, "rb") as fh:
                upload_res = self.client.post(
                    "/api/videos/upload",
                    data={"title": "Automated Smoke Test Video", "frame_stride": "4"},
                    files={"file": ("smoke_test.mp4", fh, "video/mp4")},
                )
            self.assertEqual(upload_res.status_code, 200)
            session_id = upload_res.json()["id"]

            status = "queued"
            for _ in range(40):
                poll = self.client.get(f"/api/sessions/{session_id}")
                self.assertEqual(poll.status_code, 200)
                status = poll.json()["status"]
                if status in {"completed", "failed"}:
                    break
                time.sleep(0.5)

            self.assertEqual(status, "completed")

            tl_res = self.client.get(f"/api/sessions/{session_id}/timeline")
            self.assertEqual(tl_res.status_code, 200)
            self.assertGreaterEqual(len(tl_res.json()["frames"]), 1)

            csv_res = self.client.get(f"/api/reports/csv?session_id={session_id}")
            self.assertEqual(csv_res.status_code, 200)
            self.assertIn("Violation ID", csv_res.text)

            pdf_res = self.client.get(f"/api/reports/pdf?session_id={session_id}")
            self.assertEqual(pdf_res.status_code, 200)
            self.assertTrue(pdf_res.content.startswith(b"%PDF"))

            del_res = self.client.delete(f"/api/sessions/{session_id}")
            self.assertEqual(del_res.status_code, 200)
        finally:
            if os.path.exists(video_path):
                os.remove(video_path)

    def test_analytics_summary(self) -> None:
        res = self.client.get("/api/analytics/summary")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("overall_compliance_rate", body)
        self.assertIn("engine_status", body)

    def test_violation_bulk_acknowledge_and_delete(self) -> None:
        s_res = self.client.post("/api/live/sessions", data={"title": "Test Delete Session"})
        self.assertEqual(s_res.status_code, 200)
        sid = s_res.json()["id"]

        with SessionLocal() as db:
            ev1 = ViolationEvent(
                session_id=sid,
                track_id=1,
                frame_number=1,
                timestamp_sec=1.0,
                video_timestamp="00:00:01.000",
                violation_types="NO_HELMET",
                helmet_status="No Helmet",
                mask_status="Mask",
                auth_status="Authorized",
                person_name="Test Subject",
                severity="HIGH",
            )
            ev2 = ViolationEvent(
                session_id=sid,
                track_id=2,
                frame_number=2,
                timestamp_sec=2.0,
                video_timestamp="00:00:02.000",
                violation_types="NO_MASK,UNAUTHORIZED",
                helmet_status="Helmet",
                mask_status="No Mask",
                auth_status="Unauthorized",
                person_name="Unauthorized Face",
                severity="CRITICAL",
            )
            db.add_all([ev1, ev2])
            db.commit()
            db.refresh(ev1)
            db.refresh(ev2)
            id1, id2 = ev1.id, ev2.id

        try:
            ack_res = self.client.post(
                "/api/violations/bulk-acknowledge",
                json={"ids": [id1, id2], "acknowledged": True},
            )
            self.assertEqual(ack_res.status_code, 200)
            self.assertEqual(ack_res.json()["updated"], 2)

            del_one = self.client.delete(f"/api/violations/{id1}")
            self.assertEqual(del_one.status_code, 200)
            self.assertTrue(del_one.json()["deleted"])

            bulk_del = self.client.post(
                "/api/violations/bulk-delete",
                json={"ids": [id2]},
            )
            self.assertEqual(bulk_del.status_code, 200)
            self.assertEqual(bulk_del.json()["deleted"], 1)
        finally:
            self.client.delete(f"/api/sessions/{sid}")


if __name__ == "__main__":
    unittest.main()
