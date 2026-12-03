# FaceGuard AI — Enterprise Project Proposal
**Real-Time Live Stream & Video Forensics PPE Compliance + Access Security Platform**

---

## 1. Project Identification & Technology Stack

| Field | Specification |
| :--- | :--- |
| **Project Title** | **FaceGuard AI** — Live & Video-Based Helmet, Face Mask & Unauthorized Access Detection System |
| **Project Domain** | Computer Vision, Deep Learning, Real-Time Edge & Stream Analytics |
| **Frontend Stack** | React.js 18, Vite, Tailwind CSS v4, JavaScript (ES2023), HTML5 Canvas/Video, Lucide Icons |
| **Backend & API Stack** | Python 3.12, FastAPI, Uvicorn (ASGI), WebSockets, Pydantic v2, SQLAlchemy ORM, SQLite |
| **Trained AI Models** | YOLOv8 Hard-Hat Detector (`helmet_yolov8.pt`), YOLOv8 Face Mask Detector (`mask_yolov8.pt`), YOLOv8n Person Detector (`yolov8n.pt`), OpenCV YuNet ONNX (`face_detection_yunet_2023mar.onnx`), OpenCV SFace 128-D (`face_recognition_sface_2021dec.onnx`) |
| **Reporting & Forensics** | Pandas (CSV Export), ReportLab (PDF Compliance Audit Reports), Synchronized JSON Bounding-Box Timeline |
| **Supported Inputs** | Browser Webcam, IP/RTSP Camera Streams, Local Camera Index, Video Uploads (`MP4`, `AVI`, `MOV`, `MKV`, `WEBM`) |

---

## 2. Executive Summary & Problem Statement

Industrial facilities, construction zones, laboratories, and restricted cleanroom environments require continuous enforcement of **safety helmet (hard hat)** usage, **protective face mask** compliance, and **authorized personnel access control**. Manual CCTV monitoring is reactive, fatigue-prone, and lacks verifiable audit trails.

**FaceGuard AI** is a dual-mode enterprise safety intelligence platform delivering:
1. **Live Guard Stream**: Real-time WebSocket inference supporting both browser webcams and server-side RTSP/IP/USB camera feeds with live vector overlays, multi-object tracking, and audible alerts.
2. **Video Forensics Lab**: Asynchronous surveillance video analysis (`MP4`, `AVI`, `MOV`, `MKV`, `WEBM`) with synchronized bounding-box timeline playback, frame-exact violation timestamps (`HH:MM:SS.mmm`), and downloadable annotated exports.

---

## 3. System Architecture

```mermaid
flowchart LR
    A["Live Webcam / RTSP Stream / Video Upload"] --> B["FastAPI Ingestion (WebSocket & Background Worker)"]
    B --> C["YOLOv8 Hard-Hat Model (helmet_yolov8.pt)"]
    B --> D["YOLOv8 Mask Model (mask_yolov8.pt)"]
    B --> E["YOLOv8n Person + YuNet Face Detector"]
    C --> F["Centroid-IoU Multi-Object Tracker"]
    D --> F
    E --> G["SFace 128-D Deep Face Matcher"]
    G --> H[("Authorized Personnel Gallery (SQLite)")]
    F --> I["Unified PPE + Identity Aggregator & Cooldown Engine"]
    G --> I
    I --> J["Synchronized Timeline JSON + Evidence Vault (JPEG / MP4)"]
    I --> K[("Violation Audit DB (SQLite)")]
    K --> L["React + Tailwind Enterprise Command Center"]
    K --> M["Pandas CSV & ReportLab PDF Audit Exporter"]
```

---

## 4. Core Functional Modules

### Module 1: Dual-Mode Video & Live Stream Ingestion
- **Video Upload Forensics**: Accepts `MP4`, `AVI`, `MOV`, `MKV`, and `WEBM` recordings, extracts frames at configurable stride intervals (`frame_stride`), tracks live job progress (`0%–100%`), and writes synchronized detection timelines alongside annotated video exports.
- **Live Camera & RTSP Ingestion**: Streams browser webcam frames via WebSocket (`/api/ws/live/{session_id}`) or connects directly to RTSP/IP/USB camera sources via `/api/ws/rtsp/{session_id}` with real-time latency telemetry.

### Module 2: Trained YOLOv8 Safety Helmet Detection & Tracking
- Runs dedicated trained YOLOv8 hard-hat weights (`helmet_yolov8.pt`, classes: `Hardhat`, `NO-Hardhat`) fused with `yolov8n.pt` person localization.
- Assigns persistent `track_id` identities via `CentroidIoUTracker` and enforces configurable cooldown deduplication (`violation_cooldown_sec`) to eliminate duplicate alert spam.

### Module 3: Trained YOLOv8 Face Mask Detection
- Runs dedicated trained YOLOv8 mask weights (`mask_yolov8.pt`, classes: `Bermasker` / Masked, `Tidak_Bermasker` / Unmasked) with unified label normalization and hot-swappable custom `.pt` support via UI upload.

### Module 4: Authorized Personnel Registry & Access Control
- Enrolls authorized employees from uploaded photos or live webcam capture, extracting L2-normalized 128-dimensional **SFace** facial embeddings stored in SQLite.
- Compares detected faces in real time via cosine similarity against the active roster, flagging non-matching entrants as `Unauthorized`.

### Module 5: Violation Logging, Evidence Vault & Audit Reporting
- Persists deduplicated `ViolationEvent` records (`NO_HELMET`, `NO_MASK`, `UNAUTHORIZED`) with severity tiers (`CRITICAL`, `HIGH`, `MEDIUM`), confidence/similarity scores, frame-exact timestamps, and annotated JPEG evidence snapshots.
- Generates one-click UTF-8 **CSV** exports via Pandas and executive **PDF** compliance audit reports via ReportLab.

### Module 6: Dynamic React.js + Tailwind CSS Command Center
- **Command Center Overview**: Live KPIs, session compliance trend chart, severity distribution, and AI model diagnostics.
- **Live Guard Stream**: Multi-source live monitoring (Browser Webcam / RTSP / Local Cam), zone selector, live subject cards, and alert chimes.
- **Video Forensics Lab**: Interactive dual-view video player with real-time canvas bounding-box overlays synchronized to the video timeline, plus clickable timestamp jumps.
- **Audit Logs, Personnel Registry & System Settings**: Supervisor acknowledgement workflow, live webcam enrollment, sensitivity/cooldown rule tuning, and built-in AI engine health status.
