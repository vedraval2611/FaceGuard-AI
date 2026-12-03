Write-Host "Starting FaceGuard AI Backend (port 8000) and Frontend (port 5173)..." -ForegroundColor Cyan

$backendCmd = "cd /d d:\FaceGuard-AI\backend && python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"
$frontendCmd = "cd /d d:\FaceGuard-AI\frontend && npm run dev"

Start-Process cmd -ArgumentList "/k", $backendCmd
Start-Process cmd -ArgumentList "/k", $frontendCmd

Write-Host "FaceGuard AI launching:" -ForegroundColor Green
Write-Host "  Dashboard : http://localhost:5173"
Write-Host "  API Docs  : http://127.0.0.1:8000/docs"
