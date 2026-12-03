"""Pandas CSV and ReportLab PDF compliance audit report generators."""

from __future__ import annotations

import io
from datetime import datetime, timezone

import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.db.models import AnalysisSession, ViolationEvent


def generate_violations_csv(violations: list[ViolationEvent]) -> bytes:
    """Export violation records to UTF-8 CSV using Pandas."""
    rows = [
        {
            "Violation ID": v.id,
            "Session ID": v.session_id,
            "Track ID": v.track_id,
            "Frame": v.frame_number,
            "Video Timestamp": v.video_timestamp,
            "Violation Types": v.violation_types,
            "Helmet Status": v.helmet_status,
            "Mask Status": v.mask_status,
            "Auth Status": v.auth_status,
            "Person Name": v.person_name,
            "Employee Code": v.employee_code or "-",
            "Severity": v.severity,
            "Helmet Confidence": round(v.helmet_conf, 3),
            "Mask Confidence": round(v.mask_conf, 3),
            "Face Similarity": round(v.face_similarity, 3),
            "Acknowledged": "Yes" if v.acknowledged else "No",
            "Notes": v.notes or "",
            "Recorded At (UTC)": v.created_at.isoformat() if v.created_at else "",
        }
        for v in violations
    ]
    df = pd.DataFrame(rows)
    if df.empty:
        df = pd.DataFrame(
            columns=[
                "Violation ID",
                "Session ID",
                "Track ID",
                "Frame",
                "Video Timestamp",
                "Violation Types",
                "Helmet Status",
                "Mask Status",
                "Auth Status",
                "Person Name",
                "Employee Code",
                "Severity",
                "Helmet Confidence",
                "Mask Confidence",
                "Face Similarity",
                "Acknowledged",
                "Notes",
                "Recorded At (UTC)",
            ]
        )
    return df.to_csv(index=False).encode("utf-8")


def generate_compliance_pdf(
    violations: list[ViolationEvent],
    session: AnalysisSession | None = None,
) -> bytes:
    """Build a landscape PDF compliance audit report with KPI summary and violation table."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    elements = []

    title = "FaceGuard AI — Safety Compliance & Unauthorized Access Audit Report"
    elements.append(Paragraph(title, styles["Title"]))
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    subtitle = f"Generated: {generated_at}"
    if session is not None:
        subtitle += f" | Session: {session.title} ({session.source_type.upper()}) | Compliance: {session.compliance_rate:.1f}%"
    elements.append(Paragraph(subtitle, styles["Normal"]))
    elements.append(Spacer(1, 8))

    total_v = len(violations)
    no_helmet = sum(1 for v in violations if "NO_HELMET" in v.violation_types)
    no_mask = sum(1 for v in violations if "NO_MASK" in v.violation_types)
    unauth = sum(1 for v in violations if "UNAUTHORIZED" in v.violation_types)
    acked = sum(1 for v in violations if v.acknowledged)

    kpi_data = [
        ["Total Violations", "Helmet Violations", "Mask Violations", "Unauthorized Entries", "Acknowledged"],
        [str(total_v), str(no_helmet), str(no_mask), str(unauth), str(acked)],
    ]
    kpi_table = Table(kpi_data, colWidths=[50 * mm, 50 * mm, 50 * mm, 55 * mm, 50 * mm])
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#f8fafc")),
                ("FONTSIZE", (0, 1), (-1, 1), 11),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(kpi_table)
    elements.append(Spacer(1, 12))

    table_rows = [
        ["ID", "Timestamp", "Person / Identity", "Violations", "Helmet", "Mask", "Auth", "Severity", "Ack"]
    ]
    for v in violations[:150]:
        table_rows.append(
            [
                str(v.id),
                v.video_timestamp,
                v.person_name[:24],
                v.violation_types[:26],
                v.helmet_status,
                v.mask_status,
                v.auth_status,
                v.severity,
                "Yes" if v.acknowledged else "No",
            ]
        )

    if len(table_rows) == 1:
        table_rows.append(["-", "-", "No safety violations recorded", "-", "-", "-", "-", "-", "-"])

    detail_table = Table(
        table_rows,
        colWidths=[14 * mm, 28 * mm, 44 * mm, 48 * mm, 24 * mm, 22 * mm, 28 * mm, 22 * mm, 16 * mm],
    )
    detail_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f5f9")]),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(detail_table)
    doc.build(elements)
    return buffer.getvalue()
