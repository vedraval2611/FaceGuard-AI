"""YOLOv8 PPE (Trained Helmet & Mask) + Face Authentication unified inference pipeline."""

from __future__ import annotations

import base64
import logging
import threading
import time
from dataclasses import dataclass

import cv2
import numpy as np
from ultralytics import YOLO

from app.core.config import HELMET_MODEL_PATH, MASK_MODEL_PATH, YOLO_BASE_MODEL
from app.services.face_engine import FaceEngine, GalleryEntry, face_engine
from app.services.tracker import CentroidIoUTracker, compute_iou

logger = logging.getLogger(__name__)

NEGATIVE_HELMET_TOKENS = (
    "no-hardhat",
    "no_hardhat",
    "no hardhat",
    "no-helmet",
    "no_helmet",
    "no helmet",
    "without_helmet",
    "without helmet",
    "unhelmet",
)
POSITIVE_HELMET_TOKENS = ("hardhat", "helmet", "with_helmet", "with helmet")

NEGATIVE_MASK_TOKENS = (
    "tidak_bermasker",
    "tidak bermasker",
    "no-mask",
    "no_mask",
    "no mask",
    "without_mask",
    "without mask",
    "unmasked",
    "incorrect",
)
POSITIVE_MASK_TOKENS = ("bermasker", "with_mask", "with mask", "masked", "mask")


@dataclass
class PersonAnalysis:
    track_id: int
    bbox: list[int]
    face_bbox: list[int] | None
    face_preview: str
    helmet_status: str
    helmet_conf: float
    mask_status: str
    mask_conf: float
    auth_status: str
    person_name: str
    employee_code: str | None
    face_similarity: float
    violation_types: list[str]
    severity: str
    is_compliant: bool
    alert_message: str


def _box_center(box: list[int]) -> tuple[float, float]:
    return ((box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0)


def _point_in_box(px: float, py: float, box: list[int], pad: int = 12) -> bool:
    return (box[0] - pad) <= px <= (box[2] + pad) and (box[1] - pad) <= py <= (box[3] + pad)


def _classify_label(label: str, negative_tokens: tuple[str, ...], positive_tokens: tuple[str, ...]) -> str | None:
    norm = label.lower().strip()
    if any(tok in norm for tok in negative_tokens):
        return "negative"
    if any(tok in norm for tok in positive_tokens):
        return "positive"
    return None


def _encode_face_preview(frame_bgr: np.ndarray, face_box: list[int] | None, person_box: list[int]) -> str:
    """Extract a crisp 96x96 JPEG data URL for the person's face or upper head region."""
    h, w = frame_bgr.shape[:2]
    if face_box is not None:
        fx1, fy1, fx2, fy2 = face_box
        fw = max(1, fx2 - fx1)
        fh = max(1, fy2 - fy1)
        x1 = max(0, int(fx1 - 0.18 * fw))
        y1 = max(0, int(fy1 - 0.18 * fh))
        x2 = min(w, int(fx2 + 0.18 * fw))
        y2 = min(h, int(fy2 + 0.18 * fh))
    else:
        px1, py1, px2, py2 = person_box
        pw = max(1, px2 - px1)
        ph = max(1, py2 - py1)
        x1 = max(0, int(px1 + 0.2 * pw))
        x2 = min(w, int(px2 - 0.2 * pw))
        y1 = max(0, py1)
        y2 = min(h, int(py1 + 0.35 * ph))

    crop = frame_bgr[y1:y2, x1:x2]
    if crop.size == 0 or crop.shape[0] < 8 or crop.shape[1] < 8:
        return ""
    thumb = cv2.resize(crop, (96, 96), interpolation=cv2.INTER_AREA)
    ok, enc = cv2.imencode(".jpg", thumb, [cv2.IMWRITE_JPEG_QUALITY, 82])
    if not ok:
        return ""
    return "data:image/jpeg;base64," + base64.b64encode(enc.tobytes()).decode("ascii")


class PPEPipeline:
    """Runs trained YOLOv8 Helmet/Mask models, person localization, face matching, and HUD rendering."""

    def __init__(self, face_svc: FaceEngine | None = None) -> None:
        self._lock = threading.Lock()
        self.face_svc = face_svc or face_engine
        self.base_model: YOLO | None = None
        self.helmet_model: YOLO | None = None
        self.mask_model: YOLO | None = None
        self.helmet_mode = "unavailable"
        self.mask_mode = "unavailable"
        self.helmet_classes: list[str] = []
        self.mask_classes: list[str] = []
        self._load_models()

    def _load_models(self) -> None:
        if HELMET_MODEL_PATH.exists():
            try:
                self.helmet_model = YOLO(str(HELMET_MODEL_PATH))
                self.helmet_classes = [str(v) for v in self.helmet_model.names.values()]
                self.helmet_mode = "Trained YOLOv8 Hard-Hat (.pt)"
            except Exception as exc:
                logger.warning("Failed loading custom helmet model: %s", exc)

        if YOLO_BASE_MODEL.exists():
            try:
                self.base_model = YOLO(str(YOLO_BASE_MODEL))
                if self.helmet_model is None:
                    self.helmet_mode = "YOLOv8n + Head-Crown Safety Analyzer"
            except Exception as exc:
                logger.warning("Failed loading base yolov8n.pt: %s", exc)

        if MASK_MODEL_PATH.exists():
            try:
                self.mask_model = YOLO(str(MASK_MODEL_PATH))
                self.mask_classes = [str(v) for v in self.mask_model.names.values()]
                self.mask_mode = "Trained YOLOv8 Face Mask (.pt)"
            except Exception as exc:
                logger.warning("Failed loading custom mask model: %s", exc)

        if self.mask_model is None:
            self.mask_mode = "Face-ROI Occlusion & Texture Analyzer"

    def reload_models(self) -> None:
        """Reload model weights (for example after uploading custom .pt files)."""
        with self._lock:
            self.base_model = None
            self.helmet_model = None
            self.mask_model = None
            self.helmet_classes = []
            self.mask_classes = []
            self._load_models()

    def get_engine_status(self) -> dict:
        return {
            "helmet_engine": self.helmet_mode,
            "mask_engine": self.mask_mode,
            "helmet_classes": self.helmet_classes,
            "mask_classes": self.mask_classes,
            "face_detector": self.face_svc.detector_name,
            "face_recognizer": self.face_svc.recognizer_name,
            "custom_helmet_loaded": self.helmet_model is not None,
            "custom_mask_loaded": self.mask_model is not None,
            "base_yolo_loaded": self.base_model is not None,
        }

    def _analyze_head_crown_helmet(
        self,
        frame_bgr: np.ndarray,
        person_box: list[int],
        face_box: list[int] | None,
    ) -> tuple[str, float]:
        """Fallback chromatic hard-hat shell analyzer if no custom helmet .pt is loaded."""
        px1, py1, px2, py2 = person_box
        pw = max(1, px2 - px1)
        ph = max(1, py2 - py1)

        if face_box is not None:
            fx1, fy1, fx2, fy2 = face_box
            fw = max(1, fx2 - fx1)
            fh = max(1, fy2 - fy1)
            hy1 = max(0, int(fy1 - 0.72 * fh))
            hy2 = max(hy1 + 8, int(fy1 + 0.16 * fh))
            hx1 = max(0, int(fx1 - 0.20 * fw))
            hx2 = min(frame_bgr.shape[1], int(fx2 + 0.20 * fw))
        else:
            hy1 = max(0, py1)
            hy2 = max(hy1 + 10, int(py1 + 0.18 * ph))
            hx1 = max(0, int(px1 + 0.22 * pw))
            hx2 = min(frame_bgr.shape[1], int(px2 - 0.22 * pw))

        crown = frame_bgr[hy1:hy2, hx1:hx2]
        if crown.size == 0 or crown.shape[0] < 8 or crown.shape[1] < 8:
            return "No Helmet", 0.55

        hsv = cv2.cvtColor(crown, cv2.COLOR_BGR2HSV)
        h_ch, s_ch, v_ch = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

        yellow_orange = (h_ch >= 8) & (h_ch <= 38) & (s_ch >= 85) & (v_ch >= 90)
        blue_shell = (h_ch >= 90) & (h_ch <= 130) & (s_ch >= 80) & (v_ch >= 75)
        red_shell = ((h_ch <= 8) | (h_ch >= 165)) & (s_ch >= 110) & (v_ch >= 85)
        green_shell = (h_ch >= 40) & (h_ch <= 82) & (s_ch >= 80) & (v_ch >= 75)
        white_shell = (s_ch <= 32) & (v_ch >= 195)

        helmet_ratio = float(np.mean(yellow_orange | blue_shell | red_shell | green_shell | white_shell))
        if helmet_ratio >= 0.28:
            return "Helmet", round(min(0.95, max(0.58, helmet_ratio * 1.4)), 3)
        return "No Helmet", round(min(0.94, max(0.56, 0.85 - helmet_ratio)), 3)

    def _analyze_face_roi_mask(self, frame_bgr: np.ndarray, face_box: list[int]) -> tuple[str, float]:
        """Fallback lower-face occlusion classifier if no custom mask .pt is loaded."""
        x1, y1, x2, y2 = face_box
        fh = max(1, y2 - y1)
        fw = max(1, x2 - x1)
        if fh < 20 or fw < 20:
            return "No Mask", 0.55

        lower_roi = frame_bgr[
            max(0, int(y1 + 0.52 * fh)) : max(1, int(y2 - 0.04 * fh)),
            max(0, int(x1 + 0.14 * fw)) : max(1, int(x2 - 0.14 * fw)),
        ]
        if lower_roi.size == 0 or lower_roi.shape[0] < 8 or lower_roi.shape[1] < 8:
            return "No Mask", 0.55

        ycrcb = cv2.cvtColor(lower_roi, cv2.COLOR_BGR2YCrCb)
        skin_mask = (
            (ycrcb[:, :, 1] >= 133)
            & (ycrcb[:, :, 1] <= 175)
            & (ycrcb[:, :, 2] >= 77)
            & (ycrcb[:, :, 2] <= 127)
        )
        skin_ratio = float(np.mean(skin_mask))
        if skin_ratio <= 0.28:
            return "Mask", round(min(0.92, max(0.56, 0.85 - skin_ratio)), 3)
        return "No Mask", round(min(0.95, max(0.58, 0.52 + skin_ratio * 0.45)), 3)

    def _run_yolo_boxes(self, model: YOLO, frame_bgr: np.ndarray, conf: float) -> list[dict]:
        with self._lock:
            preds = model.predict(frame_bgr, conf=conf, verbose=False)
        boxes: list[dict] = []
        if not preds:
            return boxes
        names = preds[0].names
        for box in preds[0].boxes:
            cls_id = int(box.cls[0])
            label = str(names.get(cls_id, cls_id)).strip()
            x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
            boxes.append({"label": label, "bbox": [x1, y1, x2, y2], "conf": float(box.conf[0])})
        return boxes

    def analyze_frame(
        self,
        frame_bgr: np.ndarray,
        *,
        gallery: list[GalleryEntry],
        tracker: CentroidIoUTracker | None = None,
        frame_idx: int = 0,
        helmet_conf_thresh: float = 0.45,
        mask_conf_thresh: float = 0.45,
        face_sim_thresh: float = 0.363,
        enable_helmet: bool = True,
        enable_mask: bool = True,
        enable_face_auth: bool = True,
        strict_zero_trust: bool = False,
        draw_overlay: bool = True,
        include_face_crops: bool = False,
    ) -> tuple[np.ndarray, list[PersonAnalysis], dict]:
        """Run unified YOLOv8 Helmet + Mask + Person + Face Verification on one BGR frame."""
        t0 = time.perf_counter()
        annotated = frame_bgr.copy() if draw_overlay else frame_bgr
        h, w = frame_bgr.shape[:2]

        detected_faces = self.face_svc.detect_faces(frame_bgr)

        person_boxes: list[list[int]] = []
        custom_helmet_boxes: list[dict] = []
        custom_mask_boxes: list[dict] = []

        if self.base_model is not None:
            with self._lock:
                preds = self.base_model.predict(
                    frame_bgr, conf=0.35, classes=[0], verbose=False
                )
            if preds:
                for box in preds[0].boxes:
                    x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                    if (x2 - x1) >= 24 and (y2 - y1) >= 40:
                        person_boxes.append([max(0, x1), max(0, y1), min(w, x2), min(h, y2)])

        if self.helmet_model is not None and enable_helmet:
            custom_helmet_boxes = self._run_yolo_boxes(
                self.helmet_model, frame_bgr, helmet_conf_thresh
            )
            for item in custom_helmet_boxes:
                if item["label"].lower() in {"person", "worker", "pedestrian"}:
                    person_boxes.append(item["bbox"])

        if self.mask_model is not None and enable_mask:
            custom_mask_boxes = self._run_yolo_boxes(
                self.mask_model, frame_bgr, mask_conf_thresh
            )

        def ensure_person_for_roi(roi_box: list[int], pad_top: float, pad_bottom: float) -> None:
            cx, cy = _box_center(roi_box)
            if any(_point_in_box(cx, cy, pb, pad=18) for pb in person_boxes):
                return
            rw = max(1, roi_box[2] - roi_box[0])
            rh = max(1, roi_box[3] - roi_box[1])
            person_boxes.append(
                [
                    max(0, int(roi_box[0] - 0.75 * rw)),
                    max(0, int(roi_box[1] - pad_top * rh)),
                    min(w, int(roi_box[2] + 0.75 * rw)),
                    min(h, int(roi_box[3] + pad_bottom * rh)),
                ]
            )

        for face in detected_faces:
            ensure_person_for_roi(face["bbox"], pad_top=0.65, pad_bottom=2.10)
        for hb in custom_helmet_boxes:
            if hb["label"].lower() not in {"person", "worker", "pedestrian"}:
                ensure_person_for_roi(hb["bbox"], pad_top=0.25, pad_bottom=2.40)
        for mb in custom_mask_boxes:
            ensure_person_for_roi(mb["bbox"], pad_top=0.65, pad_bottom=2.10)

        track_ids = (
            tracker.update(person_boxes, frame_idx)
            if tracker is not None
            else list(range(1, len(person_boxes) + 1))
        )

        analyses: list[PersonAnalysis] = []
        helmet_violations = 0
        mask_violations = 0
        unauthorized_people = 0
        compliant_people = 0

        for idx, pbox in enumerate(person_boxes):
            tid = track_ids[idx]

            # 1. Match YuNet face inside person box
            matched_face = None
            best_face_area = -1
            for face in detected_faces:
                fcx, fcy = _box_center(face["bbox"])
                if _point_in_box(fcx, fcy, pbox, pad=15):
                    area = (face["bbox"][2] - face["bbox"][0]) * (face["bbox"][3] - face["bbox"][1])
                    if area > best_face_area:
                        best_face_area = area
                        matched_face = face

            # 2. Match mask box inside person box (helps localize masked faces if YuNet missed them)
            matched_mask_box = None
            best_mask_conf = 0.0
            best_mask_pol = None
            for mb in custom_mask_boxes:
                pol = _classify_label(mb["label"], NEGATIVE_MASK_TOKENS, POSITIVE_MASK_TOKENS)
                if pol is None:
                    continue
                mcx, mcy = _box_center(mb["bbox"])
                ref_box = matched_face["bbox"] if matched_face is not None else pbox
                if _point_in_box(mcx, mcy, pbox, pad=18) or compute_iou(mb["bbox"], ref_box) > 0.08:
                    if mb["conf"] > best_mask_conf:
                        best_mask_conf = mb["conf"]
                        best_mask_pol = pol
                        matched_mask_box = mb["bbox"]

            # Recover masked/helmeted face box via ROI re-detection or mask box fallback
            if matched_face is None and matched_mask_box is not None:
                roi_face = self.face_svc.detect_face_in_roi(frame_bgr, matched_mask_box)
                if roi_face is not None:
                    matched_face = roi_face
                else:
                    matched_face = {"bbox": matched_mask_box, "score": best_mask_conf, "raw_row": None}
            elif matched_face is None:
                px1, py1, px2, py2 = pbox
                upper_roi = [px1, py1, px2, min(py2, int(py1 + 0.45 * (py2 - py1)))]
                matched_face = self.face_svc.detect_face_in_roi(frame_bgr, upper_roi)

            face_bbox = matched_face["bbox"] if matched_face is not None else None

            # 3. Helmet classification
            helmet_status = "Skipped"
            helmet_conf = 0.0
            if enable_helmet:
                if self.helmet_model is not None:
                    best_pol, best_c = None, 0.0
                    for hb in custom_helmet_boxes:
                        pol = _classify_label(hb["label"], NEGATIVE_HELMET_TOKENS, POSITIVE_HELMET_TOKENS)
                        if pol is None:
                            continue
                        hcx, hcy = _box_center(hb["bbox"])
                        if _point_in_box(hcx, hcy, pbox, pad=22) or compute_iou(hb["bbox"], pbox) > 0.08:
                            if hb["conf"] > best_c:
                                best_c = hb["conf"]
                                best_pol = pol
                    if best_pol is not None:
                        helmet_status = "Helmet" if best_pol == "positive" else "No Helmet"
                        helmet_conf = round(best_c, 3)
                    else:
                        helmet_status = "No Helmet"
                        helmet_conf = round(max(0.50, helmet_conf_thresh), 3)
                else:
                    helmet_status, helmet_conf = self._analyze_head_crown_helmet(frame_bgr, pbox, face_bbox)

            # 4. Mask classification
            mask_status = "Skipped"
            mask_conf = 0.0
            if enable_mask:
                if self.mask_model is not None and best_mask_pol is not None:
                    mask_status = "Mask" if best_mask_pol == "positive" else "No Mask"
                    mask_conf = round(best_mask_conf, 3)
                elif face_bbox is not None:
                    mask_status, mask_conf = self._analyze_face_roi_mask(frame_bgr, face_bbox)
                else:
                    mask_status = "Unknown"

            # 5. Face authorization & human-readable identity/alert status
            auth_status = "Skipped"
            person_name = "Unverified"
            employee_code = None
            face_similarity = 0.0
            if enable_face_auth:
                if matched_face is not None:
                    match = self.face_svc.identify_face(
                        frame_bgr,
                        matched_face,
                        gallery,
                        threshold=face_sim_thresh,
                        is_masked=(mask_status == "Mask"),
                        strict_zero_trust=strict_zero_trust,
                    )
                    auth_status = match.auth_status
                    person_name = match.full_name
                    employee_code = match.employee_code
                    face_similarity = match.similarity
                else:
                    if strict_zero_trust or gallery:
                        auth_status = "Unauthorized"
                        person_name = "Face Not Visible"
                    else:
                        auth_status = "Unenrolled"
                        person_name = "Face Not Visible"

            # 6. Violation aggregation & professional alert messaging
            violations: list[str] = []
            if enable_helmet and helmet_status == "No Helmet":
                violations.append("NO_HELMET")
                helmet_violations += 1
            if enable_mask and mask_status == "No Mask":
                violations.append("NO_MASK")
                mask_violations += 1
            if enable_face_auth and auth_status == "Unauthorized":
                violations.append("UNAUTHORIZED")
                unauthorized_people += 1

            is_compliant = len(violations) == 0
            if is_compliant:
                compliant_people += 1

            if "UNAUTHORIZED" in violations and len(violations) >= 2:
                severity = "CRITICAL"
            elif len(violations) >= 2 or "NO_HELMET" in violations or "UNAUTHORIZED" in violations:
                severity = "HIGH"
            elif violations:
                severity = "MEDIUM"
            else:
                severity = "SAFE"

            if "UNAUTHORIZED" in violations:
                extra = [v.replace("_", " ") for v in violations if v != "UNAUTHORIZED"]
                suffix = f" + {' & '.join(extra)}" if extra else ""
                alert_message = f"UNAUTHORIZED FACE DETECTED{suffix} — Access Denied"
            elif violations:
                alert_message = f"PPE VIOLATION: {' & '.join(v.replace('_', ' ') for v in violations)}"
            elif auth_status == "Authorized":
                alert_message = f"AUTHORIZED: {person_name} — Fully Compliant"
            else:
                alert_message = "PPE Compliant (Enroll staff to activate face verification)"

            face_preview = (
                _encode_face_preview(frame_bgr, face_bbox, pbox) if include_face_crops else ""
            )

            analysis = PersonAnalysis(
                track_id=tid,
                bbox=pbox,
                face_bbox=face_bbox,
                face_preview=face_preview,
                helmet_status=helmet_status,
                helmet_conf=helmet_conf,
                mask_status=mask_status,
                mask_conf=mask_conf,
                auth_status=auth_status,
                person_name=person_name,
                employee_code=employee_code,
                face_similarity=face_similarity,
                violation_types=violations,
                severity=severity,
                is_compliant=is_compliant,
                alert_message=alert_message,
            )
            analyses.append(analysis)

            if draw_overlay:
                self._draw_person_overlay(annotated, analysis)

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
        if draw_overlay:
            self._draw_hud(annotated, len(analyses), len(analyses) - compliant_people, latency_ms)

        stats = {
            "total_people": len(analyses),
            "compliant_people": compliant_people,
            "violation_people": len(analyses) - compliant_people,
            "helmet_violations": helmet_violations,
            "mask_violations": mask_violations,
            "unauthorized_people": unauthorized_people,
            "inference_ms": latency_ms,
        }
        return annotated, analyses, stats

    def _draw_person_overlay(self, frame: np.ndarray, item: PersonAnalysis) -> None:
        x1, y1, x2, y2 = item.bbox
        if item.severity == "CRITICAL":
            color = (48, 48, 255)
        elif not item.is_compliant:
            color = (0, 140, 255)
        else:
            color = (120, 220, 40)

        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        corner = max(10, min(22, (x2 - x1) // 5))
        for cx, cy, dx, dy in [
            (x1, y1, 1, 1),
            (x2, y1, -1, 1),
            (x1, y2, 1, -1),
            (x2, y2, -1, -1),
        ]:
            cv2.line(frame, (cx, cy), (cx + dx * corner, cy), color, 4)
            cv2.line(frame, (cx, cy), (cx, cy + dy * corner), color, 4)

        # Crisp dedicated Face Recognition box + identity pill right below/around face
        if item.face_bbox is not None:
            fx1, fy1, fx2, fy2 = item.face_bbox
            if item.auth_status == "Authorized":
                face_color = (120, 230, 50)
                face_tag = f"VERIFIED: {item.person_name} ({int(item.face_similarity * 100)}%)"
            elif item.auth_status == "Unauthorized":
                face_color = (50, 50, 255)
                face_tag = "FACE UNAUTHORIZED"
            else:
                face_color = (240, 200, 70)
                face_tag = "FACE DETECTED (NO ROSTER)"

            cv2.rectangle(frame, (fx1, fy1), (fx2, fy2), face_color, 2)
            fc = max(6, min(14, (fx2 - fx1) // 4))
            for cx, cy, dx, dy in [
                (fx1, fy1, 1, 1),
                (fx2, fy1, -1, 1),
                (fx1, fy2, 1, -1),
                (fx2, fy2, -1, -1),
            ]:
                cv2.line(frame, (cx, cy), (cx + dx * fc, cy), face_color, 3)
                cv2.line(frame, (cx, cy), (cx, cy + dy * fc), face_color, 3)

            tag_w = len(face_tag) * 7 + 14
            tag_y1 = min(frame.shape[0] - 20, fy2 + 4)
            tag_x2 = min(frame.shape[1], fx1 + tag_w)
            cv2.rectangle(frame, (fx1, tag_y1), (tag_x2, tag_y1 + 20), (15, 23, 42), -1)
            cv2.rectangle(frame, (fx1, tag_y1), (tag_x2, tag_y1 + 20), face_color, 1)
            cv2.putText(
                frame,
                face_tag,
                (fx1 + 6, tag_y1 + 14),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.42,
                (255, 255, 255),
                1,
                cv2.LINE_AA,
            )

        lines = [
            f"ID#{item.track_id} {item.person_name}",
            f"H:{item.helmet_status} ({item.helmet_conf:.2f}) | M:{item.mask_status} ({item.mask_conf:.2f})",
        ]

        box_y = max(24, y1 - 8)
        line_h = 18
        banner_h = len(lines) * line_h + 8
        top_y = max(0, box_y - banner_h)
        max_text_w = max(len(line) for line in lines) * 7 + 16
        right_x = min(frame.shape[1], x1 + max_text_w)

        cv2.rectangle(frame, (x1, top_y), (right_x, top_y + banner_h), (15, 23, 42), -1)
        cv2.rectangle(frame, (x1, top_y), (right_x, top_y + banner_h), color, 1)

        for i, text in enumerate(lines):
            ty = top_y + 16 + i * line_h
            cv2.putText(frame, text, (x1 + 6, ty), cv2.FONT_HERSHEY_SIMPLEX, 0.43, (248, 250, 252), 1, cv2.LINE_AA)

    def _draw_hud(self, frame: np.ndarray, total: int, violations: int, latency_ms: float) -> None:
        hud_text = f"FACEGUARD AI | PERSONS:{total} | VIOLATIONS:{violations} | {latency_ms:.0f}ms"
        cv2.rectangle(frame, (10, 10), (490, 38), (15, 23, 42), -1)
        border = (48, 48, 255) if violations > 0 else (120, 220, 40)
        cv2.rectangle(frame, (10, 10), (490, 38), border, 1)
        cv2.putText(frame, hud_text, (18, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (241, 245, 249), 1, cv2.LINE_AA)


ppe_pipeline = PPEPipeline()
