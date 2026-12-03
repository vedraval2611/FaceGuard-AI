"""Generate a clean, professional FaceGuard AI Project Proposal .docx document."""

from __future__ import annotations

from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


def set_cell_shading(cell, fill_hex: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill_hex)
    tc_pr.append(shd)


def build_proposal_docx(out_path: Path) -> None:
    doc = Document()

    for section in doc.sections:
        section.top_margin = Inches(0.8)
        section.bottom_margin = Inches(0.8)
        section.left_margin = Inches(0.85)
        section.right_margin = Inches(0.85)

    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    header_lines = [
        ("FaceGuard AI — Enterprise Safety & Access Intelligence", 15, True),
        ("Live & Video-Based Helmet, Face Mask & Unauthorized Access Detection System", 11.5, True),
        ("Technical Architecture & Project Proposal", 11, False),
    ]
    for text, size, bold in header_lines:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(3)
        run = p.add_run(text)
        run.bold = bold
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor(15, 23, 42)

    doc.add_paragraph()

    details = [
        ("Project Domain", "Computer Vision, Deep Learning & Real-Time Stream Analytics"),
        ("Project Title", "FaceGuard AI — Live & Video-Based Helmet, Mask & Unauthorized Access Detection System"),
        ("Frontend Technologies", "React.js 18, Vite, Tailwind CSS v4, HTML5 Video/Canvas, JavaScript (ES2023), Lucide Icons"),
        ("Backend Technologies", "Python 3.12, FastAPI, Uvicorn, WebSockets, SQLAlchemy ORM, SQLite, Pandas, ReportLab"),
        (
            "Trained AI Models",
            "YOLOv8 Hard-Hat Detector (helmet_yolov8.pt), YOLOv8 Face Mask Detector (mask_yolov8.pt), "
            "YOLOv8n Person Detector (yolov8n.pt), OpenCV YuNet ONNX, OpenCV SFace 128-D Embeddings",
        ),
        ("Supported Inputs", "Browser Webcam, RTSP/IP/USB Camera Streams, and Video Uploads (MP4, AVI, MOV, MKV, WEBM)"),
    ]

    table = doc.add_table(rows=len(details) + 1, cols=2)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER

    hdr = table.rows[0]
    hdr_cell = hdr.cells[0].merge(hdr.cells[1])
    set_cell_shading(hdr_cell, "0F172A")
    hp = hdr_cell.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    hrun = hp.add_run("SYSTEM SPECIFICATION")
    hrun.bold = True
    hrun.font.color.rgb = RGBColor(255, 255, 255)

    for idx, (label, val) in enumerate(details, start=1):
        row = table.rows[idx]
        c0, c1 = row.cells[0], row.cells[1]
        c0.width = Inches(2.1)
        c1.width = Inches(4.7)
        set_cell_shading(c0, "F1F5F9")
        r0 = c0.paragraphs[0].add_run(label)
        r0.bold = True
        c1.paragraphs[0].add_run(val)

    def add_heading_block(title: str) -> None:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(4)
        r = p.add_run(title)
        r.bold = True
        r.font.size = Pt(13)
        r.font.color.rgb = RGBColor(15, 23, 42)

    add_heading_block("1. Executive Overview")
    doc.add_paragraph(
        "FaceGuard AI is an industrial-grade, dual-mode PPE compliance and access security platform engineered "
        "to automatically detect safety helmet usage (Hardhat / No-Hardhat), protective mask compliance "
        "(Mask / No-Mask), and unauthorized personnel entry across both real-time live camera streams and "
        "uploaded surveillance videos."
    )
    doc.add_paragraph(
        "Built on a decoupled FastAPI + React/Tailwind Command Center architecture, the system combines "
        "dedicated trained YOLOv8 helmet and mask models with Centroid-IoU multi-object tracking, YuNet neural "
        "face localization, SFace 128-D cosine similarity verification, synchronized HTML5 timeline playback, "
        "and automated Pandas CSV / ReportLab PDF compliance audit generation."
    )

    add_heading_block("2. Core System Modules")
    modules = [
        (
            "Module 1: Dual-Mode Video & Live Stream Ingestion",
            "Supports asynchronous uploaded video forensics (MP4, AVI, MOV, MKV, WEBM) with configurable "
            "frame_stride sampling alongside real-time WebSocket streaming from both browser webcams and "
            "server-side RTSP/IP/USB camera sources.",
        ),
        (
            "Module 2: Trained YOLOv8 Safety Helmet Detection & Multi-Object Tracking",
            "Runs trained YOLOv8 hard-hat weights (helmet_yolov8.pt) fused with yolov8n.pt person detection "
            "and Centroid-IoU tracking to maintain stable track IDs and suppress repeated alerts during "
            "configurable cooldown windows.",
        ),
        (
            "Module 3: Trained YOLOv8 Face Mask Compliance Module",
            "Runs trained YOLOv8 face-mask weights (mask_yolov8.pt) to classify mask compliance across "
            "detected faces, supporting hot-swappable custom .pt weights uploaded directly through the UI.",
        ),
        (
            "Module 4: Authorized Personnel Registry & Access Control",
            "Enrolls authorized staff via photo upload or live webcam capture, extracting L2-normalized 128-D "
            "SFace embeddings stored in SQLite and flagging non-matching subjects as Unauthorized.",
        ),
        (
            "Module 5: Violation Logging, Evidence Vault & Audit Reporting",
            "Logs deduplicated ViolationEvent records with frame-exact HH:MM:SS.mmm timestamps, severity levels "
            "(CRITICAL, HIGH, MEDIUM), annotated JPEG evidence snapshots, supervisor notes, and automated "
            "Pandas CSV and ReportLab PDF audit exports.",
        ),
        (
            "Module 6: Dynamic React.js + Tailwind CSS Command Center",
            "Provides six integrated views: Command Center Overview, Live Guard Stream, Video Forensics Lab "
            "(with synchronized bounding-box canvas overlays and timestamp seeking), Evidence & Audit Logs, "
            "Personnel Registry, and System Settings (sensitivity & safety rule controls).",
        ),
    ]

    for m_title, m_desc in modules:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(6)
        p.paragraph_format.space_after = Pt(2)
        rt = p.add_run(m_title)
        rt.bold = True
        rt.font.size = Pt(11.5)
        doc.add_paragraph(m_desc)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    print(f"Saved Word proposal to {out_path}")


if __name__ == "__main__":
    build_proposal_docx(Path(__file__).with_name("FaceGuard_AI_Master_Proposal.docx"))
