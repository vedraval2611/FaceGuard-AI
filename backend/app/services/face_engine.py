"""Face detection and deep embedding recognition engine (YuNet + SFace + masked-face ROI support)."""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass

import cv2
import numpy as np

from app.core.config import SFACE_MODEL_PATH, YUNET_MODEL_PATH

logger = logging.getLogger(__name__)


@dataclass
class GalleryEntry:
    person_id: str
    employee_code: str
    full_name: str
    embedding: np.ndarray
    embedding_model: str


@dataclass
class FaceMatchResult:
    is_authorized: bool
    auth_status: str
    person_id: str | None
    employee_code: str | None
    full_name: str
    similarity: float


class FaceEngine:
    """Detects faces cleanly (including masked/helmeted ROIs) and computes 128-D SFace embeddings."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._yunet = None
        self._sface = None
        self._haar = None
        self.detector_name = "unavailable"
        self.recognizer_name = "unavailable"
        self._initialize_models()

    def _initialize_models(self) -> None:
        if YUNET_MODEL_PATH.exists():
            try:
                self._yunet = cv2.FaceDetectorYN.create(
                    str(YUNET_MODEL_PATH),
                    "",
                    (320, 320),
                    score_threshold=0.40,
                    nms_threshold=0.3,
                    top_k=50,
                )
                self.detector_name = "OpenCV YuNet (ONNX)"
            except Exception as exc:  # pragma: no cover - fallback path
                logger.warning("YuNet init failed, falling back to Haar: %s", exc)

        if self._yunet is None:
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            self._haar = cv2.CascadeClassifier(cascade_path)
            self.detector_name = "OpenCV Haar Cascade"

        if SFACE_MODEL_PATH.exists():
            try:
                self._sface = cv2.FaceRecognizerSF.create(str(SFACE_MODEL_PATH), "")
                self.recognizer_name = "sface_128d"
            except Exception as exc:  # pragma: no cover - fallback path
                logger.warning("SFace init failed, falling back to HOG descriptor: %s", exc)
                self.recognizer_name = "hog_descriptor"
        else:
            self.recognizer_name = "hog_descriptor"

    def detect_faces(self, frame_bgr: np.ndarray) -> list[dict]:
        """Detect faces in BGR frame and return bounding boxes, scores, and raw YuNet rows."""
        if frame_bgr is None or frame_bgr.size == 0:
            return []

        h, w = frame_bgr.shape[:2]
        results: list[dict] = []

        if self._yunet is not None:
            with self._lock:
                self._yunet.setInputSize((w, h))
                _, faces = self._yunet.detect(frame_bgr)
            if faces is not None:
                for row in faces:
                    x, y, bw, bh = row[:4]
                    x1 = max(0, int(x))
                    y1 = max(0, int(y))
                    x2 = min(w, int(x + bw))
                    y2 = min(h, int(y + bh))
                    if x2 - x1 < 18 or y2 - y1 < 18:
                        continue
                    results.append(
                        {
                            "bbox": [x1, y1, x2, y2],
                            "score": float(row[-1]),
                            "raw_row": row,
                        }
                    )
            return results

        if self._haar is not None:
            gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
            rects = self._haar.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28))
            for (x, y, bw, bh) in rects:
                results.append(
                    {
                        "bbox": [int(x), int(y), int(x + bw), int(y + bh)],
                        "score": 0.75,
                        "raw_row": None,
                    }
                )
        return results

    def detect_face_in_roi(self, frame_bgr: np.ndarray, roi_box: list[int]) -> dict | None:
        """Re-run face detection inside an expanded person/head ROI for masked/occluded faces."""
        h, w = frame_bgr.shape[:2]
        rx1, ry1, rx2, ry2 = roi_box
        rw = max(1, rx2 - rx1)
        rh = max(1, ry2 - ry1)
        pad_x1 = max(0, int(rx1 - 0.25 * rw))
        pad_y1 = max(0, int(ry1 - 0.25 * rh))
        pad_x2 = min(w, int(rx2 + 0.25 * rw))
        pad_y2 = min(h, int(ry2 + 0.25 * rh))
        crop = frame_bgr[pad_y1:pad_y2, pad_x1:pad_x2]
        if crop.size == 0 or crop.shape[0] < 24 or crop.shape[1] < 24:
            return None

        faces = self.detect_faces(crop)
        if not faces:
            return None

        best = max(faces, key=lambda f: f["score"])
        bx1, by1, bx2, by2 = best["bbox"]
        shifted_raw = None
        if best.get("raw_row") is not None:
            shifted_raw = best["raw_row"].copy()
            # Shift x,y and 5 facial landmarks back to full-frame coordinates
            for idx in (0, 4, 6, 8, 10, 12):
                shifted_raw[idx] += pad_x1
            for idx in (1, 5, 7, 9, 11, 13):
                shifted_raw[idx] += pad_y1

        return {
            "bbox": [pad_x1 + bx1, pad_y1 + by1, pad_x1 + bx2, pad_y1 + by2],
            "score": best["score"],
            "raw_row": shifted_raw,
        }

    def _compute_fallback_embedding(self, crop_bgr: np.ndarray) -> np.ndarray:
        """Deterministic normalized grayscale+gradient descriptor when SFace row is unavailable."""
        resized = cv2.resize(crop_bgr, (64, 64))
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
        gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        mag = np.sqrt(gx * gx + gy * gy)
        pooled = cv2.resize(mag, (12, 12)).flatten()
        norm = float(np.linalg.norm(pooled))
        return pooled / max(norm, 1e-6)

    def _compute_sface_on_crop(self, crop_bgr: np.ndarray) -> np.ndarray | None:
        """Run SFace directly on a resized 112x112 face crop when landmarks are unavailable."""
        if self._sface is None or crop_bgr.size == 0:
            return None
        resized = cv2.resize(crop_bgr, (112, 112))
        with self._lock:
            feat = self._sface.feature(resized)
        vec = feat.flatten().astype(np.float32)
        norm = float(np.linalg.norm(vec))
        return vec / max(norm, 1e-6)

    def _compute_embedding_from_face(self, frame_bgr: np.ndarray, face_info: dict) -> tuple[np.ndarray, str]:
        if self._sface is not None and face_info.get("raw_row") is not None:
            with self._lock:
                aligned = self._sface.alignCrop(frame_bgr, face_info["raw_row"])
                feat = self._sface.feature(aligned)
            vec = feat.flatten().astype(np.float32)
            norm = float(np.linalg.norm(vec))
            return vec / max(norm, 1e-6), "sface_128d"

        x1, y1, x2, y2 = face_info["bbox"]
        crop = frame_bgr[max(0, y1) : max(1, y2), max(0, x1) : max(1, x2)]
        if self._sface is not None:
            sface_vec = self._compute_sface_on_crop(crop)
            if sface_vec is not None:
                return sface_vec, "sface_128d"

        return self._compute_fallback_embedding(crop), "hog_descriptor"

    def extract_enrollment_embedding(
        self, image_bgr: np.ndarray
    ) -> tuple[list[float], str, list[int]]:
        """Extract face embedding from an enrollment photo, picking the largest detected face."""
        faces = self.detect_faces(image_bgr)
        if not faces:
            raise ValueError("No clear face detected in the uploaded image. Please use a front-facing photo.")

        largest = max(
            faces,
            key=lambda f: (f["bbox"][2] - f["bbox"][0]) * (f["bbox"][3] - f["bbox"][1]),
        )
        vec, model_name = self._compute_embedding_from_face(image_bgr, largest)
        return vec.tolist(), model_name, largest["bbox"]

    def identify_face(
        self,
        frame_bgr: np.ndarray,
        face_info: dict,
        gallery: list[GalleryEntry],
        threshold: float = 0.363,
        is_masked: bool = False,
        strict_zero_trust: bool = False,
    ) -> FaceMatchResult:
        """Compare a detected face against the authorized personnel gallery."""
        if not gallery:
            if strict_zero_trust:
                return FaceMatchResult(
                    is_authorized=False,
                    auth_status="Unauthorized",
                    person_id=None,
                    employee_code=None,
                    full_name="Unauthorized Face",
                    similarity=0.0,
                )
            return FaceMatchResult(
                is_authorized=True,
                auth_status="Unenrolled",
                person_id=None,
                employee_code=None,
                full_name="Unregistered (No Roster)",
                similarity=0.0,
            )

        query_vec, model_name = self._compute_embedding_from_face(frame_bgr, face_info)

        best_score = -1.0
        best_entry: GalleryEntry | None = None

        for entry in gallery:
            if entry.embedding_model != model_name or entry.embedding.shape != query_vec.shape:
                continue
            score = float(np.dot(query_vec, entry.embedding))
            if score > best_score:
                best_score = score
                best_entry = entry

        # Masked faces occlude lower 45% of facial features; allow modest calibrated margin
        effective_thresh = max(0.24, threshold - 0.08) if is_masked else threshold

        if best_entry is not None and best_score >= effective_thresh:
            return FaceMatchResult(
                is_authorized=True,
                auth_status="Authorized",
                person_id=best_entry.person_id,
                employee_code=best_entry.employee_code,
                full_name=best_entry.full_name,
                similarity=round(max(0.0, min(1.0, best_score)), 4),
            )

        return FaceMatchResult(
            is_authorized=False,
            auth_status="Unauthorized",
            person_id=None,
            employee_code=None,
            full_name="Unauthorized Face",
            similarity=round(max(0.0, best_score), 4),
        )


face_engine = FaceEngine()
