import React, { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  CameraOff,
  Download,
  Globe,
  Info,
  Radio,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { api } from '../lib/api'

const ZONE_PRESETS = ['Main Gate', 'Assembly Floor', 'Cleanroom Entry', 'Warehouse Bay']

function playAlertBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(760, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.18)
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.21)
  } catch {
    // ignore audio autoplay restrictions
  }
}

export default function LiveGuardTab({ settings, onSessionUpdated, onNotify }) {
  const videoRef = useRef(null)
  const captureCanvasRef = useRef(null)
  const wsRef = useRef(null)
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const awaitingRef = useRef(false)

  const [sourceMode, setSourceMode] = useState('webcam')
  const [rtspSource, setRtspSource] = useState('0')
  const [isStreaming, setIsStreaming] = useState(false)
  const [sessionId, setSessionId] = useState(null)
  const [cameraTitle, setCameraTitle] = useState('Main Gate — Live Guard')
  const [annotatedImg, setAnnotatedImg] = useState('')
  const [detections, setDetections] = useState([])
  const [rosterCount, setRosterCount] = useState(null)
  const [stats, setStats] = useState({
    total_people: 0,
    compliant_people: 0,
    violation_people: 0,
    helmet_violations: 0,
    mask_violations: 0,
    unauthorized_people: 0,
    inference_ms: 0,
  })
  const [liveAlerts, setLiveAlerts] = useState([])
  const [soundEnabled, setSoundEnabled] = useState(settings?.sound_alerts ?? true)
  const [error, setError] = useState('')
  const [fpsDisplay, setFpsDisplay] = useState(0)

  const soundRef = useRef(soundEnabled)
  useEffect(() => {
    soundRef.current = soundEnabled
  }, [soundEnabled])

  const stopLiveGuard = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setIsStreaming(false)
    awaitingRef.current = false
    if (sessionId) {
      try {
        await api.endLiveSession(sessionId)
      } catch {
        // ignore
      }
      setSessionId(null)
      onSessionUpdated?.()
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (wsRef.current) wsRef.current.close()
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const attachSocketHandlers = (ws, isWebcamMode) => {
    let frameCounter = 0
    let lastTick = performance.now()

    ws.onopen = () => {
      setIsStreaming(true)
      onNotify?.(`Live Guard started: ${cameraTitle}`, 'info')
      if (isWebcamMode) {
        timerRef.current = setInterval(() => {
          if (
            !wsRef.current ||
            wsRef.current.readyState !== WebSocket.OPEN ||
            !videoRef.current ||
            videoRef.current.readyState < 2 ||
            awaitingRef.current
          ) {
            return
          }
          const canvas = captureCanvasRef.current
          if (!canvas) return
          const vw = videoRef.current.videoWidth || 640
          const vh = videoRef.current.videoHeight || 480
          const scale = Math.min(1, 640 / vw)
          canvas.width = Math.round(vw * scale)
          canvas.height = Math.round(vh * scale)
          const ctx = canvas.getContext('2d')
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.80)
          awaitingRef.current = true
          wsRef.current.send(JSON.stringify({ image: dataUrl }))
        }, 120)
      }
    }

    ws.onmessage = (evt) => {
      awaitingRef.current = false
      try {
        const msg = JSON.parse(evt.data)
        if (msg.error) {
          setError(msg.error)
          stopLiveGuard()
          return
        }
        if (msg.annotated_image) setAnnotatedImg(msg.annotated_image)
        if (msg.detections) setDetections(msg.detections)
        if (msg.stats) setStats(msg.stats)
        if (typeof msg.roster_count === 'number') setRosterCount(msg.roster_count)
        if (msg.new_violations?.length > 0) {
          setLiveAlerts((prev) => [...msg.new_violations, ...prev].slice(0, 14))
          if (soundRef.current) playAlertBeep()
          const latest = msg.new_violations[0]
          onNotify?.(
            latest.violation_types.includes('UNAUTHORIZED')
              ? `SECURITY ALERT: Unauthorized Face at ${cameraTitle}`
              : `PPE Violation: ${latest.person_name} (${latest.violation_types})`,
            'alert'
          )
          onSessionUpdated?.()
        }
        frameCounter += 1
        const now = performance.now()
        if (now - lastTick >= 1000) {
          setFpsDisplay(frameCounter)
          frameCounter = 0
          lastTick = now
        }
      } catch {
        // ignore malformed payload
      }
    }

    ws.onerror = () => {
      setError('WebSocket connection error. Verify FastAPI backend is running on port 8000.')
    }

    ws.onclose = () => {
      awaitingRef.current = false
    }
  }

  const startLiveGuard = async () => {
    setError('')
    try {
      if (sourceMode === 'webcam') {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' },
          audio: false,
        })
        streamRef.current = mediaStream
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream
          await videoRef.current.play()
        }
      }

      const session = await api.createLiveSession(cameraTitle)
      setSessionId(session.id)
      setLiveAlerts([])

      const wsUrl =
        sourceMode === 'webcam'
          ? api.getLiveWsUrl(session.id)
          : api.getRtspWsUrl(session.id, rtspSource)
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws
      attachSocketHandlers(ws, sourceMode === 'webcam')
    } catch (err) {
      setError(err.message || 'Unable to start live stream. Check camera permissions or RTSP URL.')
      await stopLiveGuard()
    }
  }

  const saveSnapshot = () => {
    if (!annotatedImg) return
    const a = document.createElement('a')
    a.href = annotatedImg
    a.download = `faceguard_live_${Date.now()}.jpg`
    a.click()
  }

  const unauthorizedSubjects = detections.filter((d) => d.auth_status === 'Unauthorized')
  const authorizedSubjects = detections.filter((d) => d.auth_status === 'Authorized')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
            <button
              disabled={isStreaming}
              onClick={() => setSourceMode('webcam')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                sourceMode === 'webcam' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Browser Webcam
            </button>
            <button
              disabled={isStreaming}
              onClick={() => setSourceMode('rtsp')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                sourceMode === 'rtsp' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              RTSP / IP / USB Cam
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2">
            <Radio className={`h-4 w-4 ${isStreaming ? 'animate-pulse text-emerald-400' : 'text-slate-500'}`} />
            <input
              type="text"
              value={cameraTitle}
              disabled={isStreaming}
              onChange={(e) => setCameraTitle(e.target.value)}
              className="w-48 bg-transparent text-xs text-white outline-none disabled:text-slate-400"
              placeholder="Camera Zone Label"
            />
          </div>

          {!isStreaming && (
            <div className="hidden gap-1.5 xl:flex">
              {ZONE_PRESETS.map((z) => (
                <button
                  key={z}
                  onClick={() => setCameraTitle(`${z} — Live Guard`)}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-400 hover:border-slate-600 hover:text-white"
                >
                  {z}
                </button>
              ))}
            </div>
          )}

          {sourceMode === 'rtsp' && (
            <input
              type="text"
              value={rtspSource}
              disabled={isStreaming}
              onChange={(e) => setRtspSource(e.target.value)}
              placeholder="0 or rtsp://user:pass@ip:554/stream"
              className="w-64 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-cyan-300 outline-none"
            />
          )}

          {isStreaming && (
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-300">
                LIVE · {fpsDisplay} FPS
              </span>
              <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs text-cyan-300">
                {stats.inference_ms || 0} ms
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {annotatedImg && (
            <button
              onClick={saveSnapshot}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-cyan-500/40"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Snapshot
            </button>
          )}
          <button
            onClick={() => setSoundEnabled((v) => !v)}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-600"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-cyan-400" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
            Chime
          </button>

          {!isStreaming ? (
            <button
              onClick={startLiveGuard}
              className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Camera className="h-4 w-4" />
              Start Live Guard
            </button>
          ) : (
            <button
              onClick={stopLiveGuard}
              className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500"
            >
              <CameraOff className="h-4 w-4" />
              Stop Stream
            </button>
          )}
        </div>
      </div>

      {/* Live Face Authorization & Security Banner */}
      {isStreaming && unauthorizedSubjects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/60 bg-rose-950/70 px-5 py-3.5 shadow-lg shadow-rose-950/40">
          <div className="flex items-center gap-3">
            {unauthorizedSubjects[0].face_preview ? (
              <img
                src={unauthorizedSubjects[0].face_preview}
                alt="Unauthorized face"
                className="h-12 w-12 rounded-xl border-2 border-rose-400 object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300">
                <UserX className="h-6 w-6" />
              </div>
            )}
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-rose-300">
                Security Alert · Unauthorized Face Detected
              </p>
              <p className="text-sm font-semibold text-white">
                {unauthorizedSubjects[0].alert_message} ({unauthorizedSubjects.length} subject
                {unauthorizedSubjects.length > 1 ? 's' : ''} at {cameraTitle})
              </p>
            </div>
          </div>
          <span className="rounded-lg bg-rose-600 px-3 py-1 font-mono text-xs font-bold text-white animate-pulse">
            ACCESS DENIED
          </span>
        </div>
      )}

      {isStreaming && unauthorizedSubjects.length === 0 && authorizedSubjects.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-950/40 px-5 py-3">
          <div className="flex items-center gap-3">
            <UserCheck className="h-5 w-5 text-emerald-400" />
            <p className="text-xs font-medium text-emerald-200">
              <strong className="text-white">Face Identity Verified:</strong>{' '}
              {authorizedSubjects.map((a) => `${a.person_name} (${Math.round(a.face_similarity * 100)}%)`).join(', ')}
            </p>
          </div>
          <span className="font-mono text-[11px] text-emerald-400">AUTHORIZED</span>
        </div>
      )}

      {isStreaming && rosterCount === 0 && !settings?.strict_zero_trust && (
        <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200">
          <Info className="h-4 w-4 shrink-0 text-cyan-400" />
          <span>
            <strong>Personnel Roster is empty.</strong> Enroll authorized staff in <em>Personnel Registry</em> (or enable <em>Strict Zero-Trust</em> in System Settings) so unrecognized faces trigger Unauthorized Access alerts.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="glass-panel relative aspect-video overflow-hidden rounded-2xl border border-slate-800">
            <video ref={videoRef} muted playsInline className="hidden" />
            <canvas ref={captureCanvasRef} className="hidden" />

            {/* Tactical Corner Reticles */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 h-5 w-5 border-t-2 border-l-2 border-cyan-400/70" />
            <div className="pointer-events-none absolute top-3 right-3 z-10 h-5 w-5 border-t-2 border-r-2 border-cyan-400/70" />
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 h-5 w-5 border-b-2 border-l-2 border-cyan-400/70" />
            <div className="pointer-events-none absolute right-3 bottom-3 z-10 h-5 w-5 border-r-2 border-b-2 border-cyan-400/70" />

            {isStreaming && (
              <div className="pointer-events-none absolute top-3 right-5 z-10 flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] font-bold text-rose-400">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                REC · {cameraTitle}
              </div>
            )}

            {annotatedImg ? (
              <img src={annotatedImg} alt="Live PPE detection feed" className="h-full w-full object-contain bg-black" />
            ) : (
              <div className="relative flex h-full flex-col items-center justify-center overflow-hidden p-6 text-center">
                <div className="animate-scan-beam pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-transparent via-cyan-500/10 to-transparent" />
                <div className="mb-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
                  <Camera className="h-10 w-10 text-cyan-400/70" />
                </div>
                <p className="text-sm font-semibold text-slate-200">Live Camera / RTSP Feed Standby</p>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Choose Browser Webcam or enter an RTSP/USB source and click &ldquo;Start Live Guard&rdquo; to run real-time Helmet + Mask + Face Authorization.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-[11px] uppercase text-slate-400">Persons In Frame</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">{stats.total_people}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-[11px] uppercase text-slate-400">Compliant</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">{stats.compliant_people}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-[11px] uppercase text-slate-400">Helmet / Mask Viol.</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-400">
                {stats.helmet_violations}/{stats.mask_violations}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-[11px] uppercase text-slate-400">Unauthorized</p>
              <p className="mt-1 font-mono text-2xl font-bold text-rose-400">{stats.unauthorized_people}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">Active Tracked Faces &amp; PPE</h3>
            {detections.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No subjects detected in current frame.</p>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {detections.map((d) => (
                  <div
                    key={d.track_id}
                    className={`flex items-start gap-3 rounded-xl border p-3 ${
                      d.auth_status === 'Unauthorized'
                        ? 'border-rose-500/50 bg-rose-950/40'
                        : d.is_compliant
                        ? 'border-emerald-500/25 bg-emerald-500/5'
                        : 'border-amber-500/40 bg-amber-500/10'
                    }`}
                  >
                    {d.face_preview ? (
                      <img
                        src={d.face_preview}
                        alt={d.person_name}
                        className={`h-14 w-14 shrink-0 rounded-xl border-2 object-cover ${
                          d.auth_status === 'Unauthorized'
                            ? 'border-rose-500'
                            : d.auth_status === 'Authorized'
                            ? 'border-emerald-400'
                            : 'border-cyan-400'
                        }`}
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-500">
                        <Camera className="h-5 w-5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold text-white">
                          #{d.track_id} · {d.person_name}
                        </span>
                        {d.is_compliant ? (
                          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                        )}
                      </div>
                      <p
                        className={`mt-0.5 truncate text-[11px] font-medium ${
                          d.auth_status === 'Unauthorized'
                            ? 'text-rose-300'
                            : d.is_compliant
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {d.alert_message}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[10px]">
                        <span className="rounded bg-slate-950 px-1.5 py-0.5 text-slate-300">
                          {d.helmet_status} ({(d.helmet_conf * 100).toFixed(0)}%)
                        </span>
                        <span className="rounded bg-slate-950 px-1.5 py-0.5 text-slate-300">
                          {d.mask_status} ({(d.mask_conf * 100).toFixed(0)}%)
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            d.auth_status === 'Unauthorized'
                              ? 'bg-rose-600/30 text-rose-200'
                              : 'bg-slate-950 text-cyan-300'
                          }`}
                        >
                          {d.auth_status} ({Math.round(d.face_similarity * 100)}%)
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">Live Deduplicated Alerts</h3>
            {liveAlerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Alerts logged during this live session appear here.</p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {liveAlerts.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5"
                  >
                    {a.evidence_path && (
                      <img src={a.evidence_path} alt="alert" className="h-11 w-16 rounded object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">{a.person_name}</p>
                      <p className="truncate font-mono text-[10px] text-rose-400">{a.violation_types}</p>
                      <p className="font-mono text-[10px] text-slate-500">{a.video_timestamp}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
