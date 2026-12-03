import React, { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Film,
  Layers,
  Loader2,
  Play,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { api } from '../lib/api'

export default function VideoForensicsTab({ settings, onSessionsChange, onInspectEvidence, onNotify }) {
  const videoPlayerRef = useRef(null)
  const overlayCanvasRef = useRef(null)

  const [sessions, setSessions] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [timeline, setTimeline] = useState({ width: 640, height: 480, frames: [] })
  const [showOverlay, setShowOverlay] = useState(true)
  const [sessionViolations, setSessionViolations] = useState([])
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [stride, setStride] = useState(settings?.frame_stride || 5)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const loadSessions = async () => {
    try {
      const list = await api.listSessions(40)
      const videoOnly = list.filter((s) => s.source_type === 'video')
      setSessions(videoOnly)
      if (!selectedId && videoOnly.length > 0) {
        setSelectedId(videoOnly[0].id)
      }
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    loadSessions()
  }, [])

  useEffect(() => {
    if (settings?.frame_stride) setStride(settings.frame_stride)
  }, [settings?.frame_stride])

  useEffect(() => {
    const hasRunning = sessions.some((s) => s.status === 'queued' || s.status === 'processing')
    if (!hasRunning) return undefined
    const timer = setInterval(async () => {
      await loadSessions()
      onSessionsChange?.()
    }, 1200)
    return () => clearInterval(timer)
  }, [sessions])

  useEffect(() => {
    if (!selectedId) {
      setSessionViolations([])
      setTimeline({ width: 640, height: 480, frames: [] })
      return
    }
    api.listViolations({ session_id: selectedId, limit: 200 }).then(setSessionViolations).catch(() => {})
    api.getSessionTimeline(selectedId).then(setTimeline).catch(() => {})
  }, [selectedId, sessions])

  const selectedSession = sessions.find((s) => s.id === selectedId) || null

  // Synchronize HTML5 <canvas> bounding boxes with native <video> currentTime
  useEffect(() => {
    const video = videoPlayerRef.current
    const canvas = overlayCanvasRef.current
    if (!video || !canvas) return undefined

    let rafId = 0
    const drawSyncedBoxes = () => {
      const rect = video.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
          canvas.width = Math.round(rect.width)
          canvas.height = Math.round(rect.height)
        }
      }
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      if (showOverlay && timeline.frames?.length > 0 && timeline.width && timeline.height) {
        const curTime = video.currentTime || 0
        let nearest = null
        let minDiff = 999
        for (const f of timeline.frames) {
          const diff = Math.abs(f.timestamp_sec - curTime)
          if (diff < minDiff) {
            minDiff = diff
            nearest = f
          }
        }

        if (nearest && minDiff <= 1.2) {
          const sx = canvas.width / timeline.width
          const sy = canvas.height / timeline.height

          for (const det of nearest.detections || []) {
            const [bx1, by1, bx2, by2] = det.bbox
            const x = bx1 * sx
            const y = by1 * sy
            const w = (bx2 - bx1) * sx
            const h = (by2 - by1) * sy

            const stroke = det.is_compliant
              ? '#22c55e'
              : det.severity === 'CRITICAL'
              ? '#f43f5e'
              : '#f59e0b'

            ctx.strokeStyle = stroke
            ctx.lineWidth = 2.5
            ctx.strokeRect(x, y, w, h)

            if (det.face_bbox) {
              const [fx1, fy1, fx2, fy2] = det.face_bbox
              const fx = fx1 * sx
              const fy = fy1 * sy
              const fw = (fx2 - fx1) * sx
              const fh = (fy2 - fy1) * sy
              const fStroke =
                det.auth_status === 'Authorized'
                  ? '#22c55e'
                  : det.auth_status === 'Unauthorized'
                  ? '#f43f5e'
                  : '#38bdf8'
              ctx.strokeStyle = fStroke
              ctx.lineWidth = 2
              ctx.strokeRect(fx, fy, fw, fh)
              const fTag =
                det.auth_status === 'Authorized'
                  ? `VERIFIED: ${det.person_name}`
                  : det.auth_status === 'Unauthorized'
                  ? 'FACE UNAUTHORIZED'
                  : 'FACE DETECTED'
              ctx.font = '600 10px JetBrains Mono, monospace'
              const ftw = ctx.measureText(fTag).width + 10
              ctx.fillStyle = 'rgba(15, 23, 42, 0.9)'
              ctx.fillRect(fx, fy + fh + 2, ftw, 17)
              ctx.fillStyle = fStroke
              ctx.fillText(fTag, fx + 5, fy + fh + 14)
            }

            const label = `#${det.track_id} ${det.person_name} | ${det.helmet_status} | ${det.mask_status}`
            ctx.font = '600 11px JetBrains Mono, monospace'
            const tw = ctx.measureText(label).width + 12
            const ly = Math.max(0, y - 22)
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
            ctx.fillRect(x, ly, tw, 20)
            ctx.strokeStyle = stroke
            ctx.lineWidth = 1
            ctx.strokeRect(x, ly, tw, 20)
            ctx.fillStyle = '#f8fafc'
            ctx.fillText(label, x + 6, ly + 14)
          }
        }
      }

      rafId = requestAnimationFrame(drawSyncedBoxes)
    }

    rafId = requestAnimationFrame(drawSyncedBoxes)
    return () => cancelAnimationFrame(rafId)
  }, [showOverlay, timeline, selectedSession?.id])

  const handleUpload = async (e) => {
    e.preventDefault()
    if (!file) {
      setError('Select an MP4, AVI, MOV, MKV, or WEBM video file first.')
      return
    }
    setError('')
    setUploading(true)
    try {
      const created = await api.uploadVideo(file, title || file.name, stride)
      setFile(null)
      setTitle('')
      onNotify?.(`Video queued for YOLOv8 forensics: ${created.title}`, 'info')
      await loadSessions()
      setSelectedId(created.id)
      onSessionsChange?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (id) => {
    await api.deleteSession(id)
    if (selectedId === id) setSelectedId(null)
    await loadSessions()
    onSessionsChange?.()
  }

  const seekToTime = (sec) => {
    if (videoPlayerRef.current) {
      videoPlayerRef.current.currentTime = sec
      videoPlayerRef.current.play().catch(() => {})
    }
  }

  const playableVideoUrl = selectedSession?.source_video_url || selectedSession?.output_video_path

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleUpload}
        className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Video Upload &amp; Frame Extraction Pipeline</h3>
            <p className="text-xs text-slate-400">
              Supports MP4, AVI, MOV, MKV, WEBM · Trained YOLOv8 Helmet + Mask + SFace Timeline Forensics
            </p>
          </div>
          {error && <span className="text-xs text-rose-400">{error}</span>}
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/70 p-4 text-center transition hover:border-cyan-500/50 md:col-span-2">
            <UploadCloud className="mb-1.5 h-6 w-6 text-cyan-400" />
            <span className="text-xs font-medium text-slate-200">
              {file ? file.name : 'Click to select surveillance video file'}
            </span>
            <span className="mt-0.5 text-[11px] text-slate-500">MP4, AVI, MOV, MKV, WEBM</span>
            <input
              type="file"
              accept=".mp4,.avi,.mov,.mkv,.webm,video/*"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] uppercase text-slate-400">Session Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Site Gate Footage"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-slate-400">
                Frame Stride (every N frames)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={stride}
                onChange={(e) => setStride(Number(e.target.value) || 5)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={uploading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-60"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {uploading ? 'Uploading...' : 'Run AI Forensics'}
            </button>
          </div>
        </div>
      </form>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">Analysis Queue &amp; History</h3>
          {sessions.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">No video sessions uploaded yet.</p>
          ) : (
            <div className="max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    selectedId === s.id
                      ? 'border-cyan-500/50 bg-cyan-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{s.title}</p>
                      <p className="truncate text-[11px] text-slate-400">{s.filename}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDelete(s.id)
                      }}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                      title="Delete session"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span
                      className={`font-mono font-semibold ${
                        s.status === 'completed'
                          ? 'text-emerald-400'
                          : s.status === 'failed'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {s.status.toUpperCase()} · {s.progress.toFixed(0)}%
                    </span>
                    <span className="font-mono text-slate-400">
                      {s.violation_count} viol · {s.compliance_rate}%
                    </span>
                  </div>

                  {(s.status === 'queued' || s.status === 'processing') && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-cyan-400 transition-all"
                        style={{ width: `${Math.max(5, s.progress)}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-2">
          {!selectedSession ? (
            <div className="flex h-80 flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/50 text-slate-500">
              <Film className="mb-2 h-8 w-8" />
              Select a video analysis session to review synchronized AI overlays and evidence.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-white">{selectedSession.title}</h3>
                    <p className="font-mono text-xs text-slate-400">
                      {selectedSession.processed_frames} sampled frames · {selectedSession.duration_sec}s ·{' '}
                      Compliance {selectedSession.compliance_rate}%
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setShowOverlay((v) => !v)}
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        showOverlay
                          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      AI Overlays: {showOverlay ? 'ON' : 'OFF'}
                    </button>
                    {selectedSession.output_video_path && (
                      <a
                        href={selectedSession.output_video_path}
                        download
                        className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
                      >
                        <Download className="h-3.5 w-3.5 text-cyan-400" />
                        Annotated MP4
                      </a>
                    )}
                    <a
                      href={api.getCsvUrl(selectedSession.id)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/40"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                      CSV
                    </a>
                    <a
                      href={api.getPdfUrl(selectedSession.id)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-rose-500/40"
                    >
                      <FileText className="h-3.5 w-3.5 text-rose-400" />
                      PDF Audit
                    </a>
                  </div>
                </div>

                {playableVideoUrl ? (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-xl bg-black">
                      <video
                        ref={videoPlayerRef}
                        key={playableVideoUrl}
                        src={playableVideoUrl}
                        controls
                        className="aspect-video w-full"
                      />
                      <canvas
                        ref={overlayCanvasRef}
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      />
                    </div>

                    {selectedSession.duration_sec > 0 && (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-300">
                            Interactive Violation Timeline Scrubber
                          </span>
                          <span className="font-mono text-slate-500">
                            Click markers to jump · {selectedSession.duration_sec}s total
                          </span>
                        </div>
                        <div className="relative h-5 w-full overflow-hidden rounded-lg bg-slate-900">
                          {sessionViolations.map((v) => {
                            const pct = Math.min(
                              98,
                              Math.max(1, (v.timestamp_sec / Math.max(0.1, selectedSession.duration_sec)) * 100)
                            )
                            return (
                              <button
                                key={v.id}
                                onClick={() => seekToTime(v.timestamp_sec)}
                                style={{ left: `${pct}%` }}
                                title={`${v.video_timestamp} · ${v.person_name} (${v.violation_types})`}
                                className={`absolute top-0.5 bottom-0.5 w-2 -translate-x-1/2 rounded-sm transition hover:scale-x-150 ${
                                  v.severity === 'CRITICAL' ? 'bg-rose-500' : 'bg-amber-400'
                                }`}
                              />
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded-xl bg-slate-950 text-xs text-slate-500">
                    {selectedSession.status === 'failed'
                      ? `Processing failed: ${selectedSession.error_message}`
                      : 'Processing video frames...'}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <h4 className="mb-3 text-sm font-semibold text-white">
                  Extracted Violation Timestamps ({sessionViolations.length})
                </h4>
                {sessionViolations.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    No violations flagged in this video.
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {sessionViolations.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5"
                      >
                        {v.evidence_path && (
                          <img
                            src={v.evidence_path}
                            alt="Violation frame"
                            onClick={() => onInspectEvidence(v)}
                            className="h-16 w-24 cursor-pointer rounded-lg object-cover hover:opacity-90"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-white">{v.person_name}</span>
                            <button
                              onClick={() => seekToTime(v.timestamp_sec)}
                              className="flex items-center gap-1 rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-300 hover:bg-cyan-500/25"
                            >
                              <Clock className="h-3 w-3" />
                              {v.video_timestamp}
                            </button>
                          </div>
                          <p className="mt-1 truncate font-mono text-[11px] text-rose-400">{v.violation_types}</p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {v.helmet_status} · {v.mask_status} · {v.auth_status}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
