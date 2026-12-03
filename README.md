# FaceGuard AI — Live & Video-Based Helmet, Mask & Unauthorized Access Detection System

FaceGuard AI is an enterprise-ready computer vision compliance platform combining **trained YOLOv8 Helmet & Face Mask models**, **OpenCV YuNet + SFace 128-D face embeddings**, **Centroid-IoU multi-object tracking**, **FastAPI (REST + WebSockets)**, **SQLite**, **Pandas/ReportLab audit exports**, and a dynamic **React.js + Tailwind CSS** Command Center dashboard.

---

## Key Capabilities

1. **Live Guard Stream (Browser Webcam & RTSP/IP Cameras)**:
   - Stream directly from your browser webcam (`/api/ws/live/{session_id}`) OR connect to an RTSP/IP/USB camera (`/api/ws/rtsp/{session_id}`) with real-time YOLOv8 overlays, live FPS & inference latency telemetry, tracked subject cards, and audio/visual alerts.
2. **Video Forensics Lab (`MP4`, `AVI`, `MOV`, `MKV`, `WEBM`)**:
   - Asynchronous frame extraction at configurable `frame_stride`, synchronized real-time canvas bounding-box overlays on top of native HTML5 video playback, downloadable annotated video, exact `HH:MM:SS.mmm` violation timestamps, and clickable seek-to-violation evidence cards.
3. **Trained YOLOv8 Helmet & Face Mask Models**:
   - Ships with pre-trained YOLOv8 Hard-Hat (`helmet_yolov8.pt`: `Hardhat`, `NO-Hardhat`) and YOLOv8 Face Mask (`mask_yolov8.pt`: `Bermasker`, `Tidak_Bermasker`) weights alongside `yolov8n.pt` person localization, plus one-click hot-swapping for your own custom `.pt` weights.
4. **Authorized Personnel Registry**:
   - Enroll employees via photo upload or live webcam capture, extract 128-D **SFace** embeddings, and flag unknown/unauthorized entrants in real time.
5. **Evidence Vault & Audit Reporting**:
   - Filterable violation logs with supervisor acknowledgement notes, annotated JPEG snapshots, Pandas CSV exports, and ReportLab PDF compliance audit reports.

---

## Quick Start (Windows PowerShell)

```powershell
.\start_dev.ps1
```
- **Dashboard UI**: http://127.0.0.1:5173
- **FastAPI Swagger Docs**: http://127.0.0.1:8000/docs

### Run Automated Tests
```powershell
python -m unittest discover -s d:\FaceGuard-AI\backend\tests -v
```
