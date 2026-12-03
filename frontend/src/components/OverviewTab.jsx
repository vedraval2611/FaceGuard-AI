import React, { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Cpu,
  Film,
  HardHat,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserX,
} from 'lucide-react'

function KpiCard({ title, value, subtitle, icon: Icon, accent = 'cyan', onClick }) {
  const palette = {
    cyan: 'from-cyan-500/15 to-transparent border-cyan-500/25 text-cyan-400',
    emerald: 'from-emerald-500/15 to-transparent border-emerald-500/25 text-emerald-400',
    amber: 'from-amber-500/15 to-transparent border-amber-500/25 text-amber-400',
    rose: 'from-rose-500/15 to-transparent border-rose-500/25 text-rose-400',
  }
  return (
    <div
      onClick={onClick}
      className={`glass-panel group relative overflow-hidden rounded-2xl border border-slate-800/80 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-slate-700 ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b ${palette[accent]} opacity-40`} />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-white">{value}</p>
          <p className="mt-1.5 text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className={`rounded-xl border bg-slate-950/60 p-2.5 transition group-hover:scale-110 ${palette[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

function ComplianceRingGauge({ rate }) {
  const safeRate = Math.max(0, Math.min(100, Number(rate || 0)))
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (safeRate / 100) * circumference
  const strokeColor =
    safeRate >= 85 ? '#10b981' : safeRate >= 65 ? '#f59e0b' : '#f43f5e'
  const statusLabel =
    safeRate >= 85 ? 'OPTIMAL' : safeRate >= 65 ? 'ELEVATED RISK' : 'CRITICAL'

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative flex items-center justify-center">
        <svg className="h-36 w-36 -rotate-90 transform" viewBox="0 0 128 128">
          <circle
            cx="64"
            cy="64"
            r={radius}
            stroke="rgba(30,41,59,0.9)"
            strokeWidth="11"
            fill="transparent"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            stroke={strokeColor}
            strokeWidth="11"
            strokeLinecap="round"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.8s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-extrabold text-white">{safeRate.toFixed(1)}%</span>
          <span className="font-mono text-[9px] font-semibold tracking-widest text-slate-400">COMPLIANCE</span>
        </div>
      </div>
      <span
        className={`mt-2 rounded-full border px-3 py-0.5 font-mono text-[10px] font-bold ${
          safeRate >= 85
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : safeRate >= 65
            ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
        }`}
      >
        {statusLabel}
      </span>
    </div>
  )
}

export default function OverviewTab({ summary, recentViolations, onNavigate, onInspectEvidence }) {
  const [hoveredTrend, setHoveredTrend] = useState(null)

  if (!summary) {
    return (
      <div className="glass-panel rounded-2xl border border-slate-800 p-12 text-center text-sm text-slate-400">
        Initializing FaceGuard AI Operations Telemetry...
      </div>
    )
  }

  const trend = summary.recent_trend || []
  const maxTrendVal = Math.max(1, ...trend.map((t) => t.violations + 1))
  const sev = summary.severity_breakdown || { CRITICAL: 0, HIGH: 0, MEDIUM: 0 }
  const totalSev = Math.max(1, sev.CRITICAL + sev.HIGH + sev.MEDIUM)
  const engines = summary.engine_status || {}

  const totalTypeViol = Math.max(
    1,
    summary.helmet_violations + summary.mask_violations + summary.unauthorized_count
  )

  return (
    <div className="animate-fade-slide space-y-6">
      {/* Dual Operational Mode Quick-Launch Hero */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="glass-panel group relative overflow-hidden rounded-2xl border border-emerald-500/30 p-5 transition hover:border-emerald-400/50">
          <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-emerald-500/10 blur-2xl transition group-hover:bg-emerald-500/20" />
          <div className="relative flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Real-Time Stream Mode
                </span>
              </div>
              <h3 className="mt-1.5 text-lg font-bold text-white">Live Camera &amp; RTSP Guard</h3>
              <p className="mt-1 text-xs text-slate-400">
                Real-time webcam or IP/RTSP monitoring with instant Helmet, Mask &amp; Unauthorized Face alerts.
              </p>
            </div>
            <button
              onClick={() => onNavigate('live')}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
            >
              <Camera className="h-4 w-4" />
              Launch Live
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="glass-panel group relative overflow-hidden rounded-2xl border border-cyan-500/30 p-5 transition hover:border-cyan-400/50">
          <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-cyan-500/10 blur-2xl transition group-hover:bg-cyan-500/20" />
          <div className="relative flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                  Video Forensics Mode
                </span>
              </div>
              <h3 className="mt-1.5 text-lg font-bold text-white">Video Upload &amp; Timeline Audit</h3>
              <p className="mt-1 text-xs text-slate-400">
                Upload MP4/AVI/MOV footage for synchronized AI bounding-box playback &amp; PDF/CSV audit reports.
              </p>
            </div>
            <button
              onClick={() => onNavigate('video')}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110"
            >
              <Film className="h-4 w-4" />
              Upload Video
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Compliance Score"
          value={`${summary.overall_compliance_rate.toFixed(1)}%`}
          subtitle={`${summary.total_detections} total subject frames audited`}
          icon={ShieldCheck}
          accent="emerald"
        />
        <KpiCard
          title="Logged Violations"
          value={summary.total_violations}
          subtitle={`${summary.unacknowledged_count} pending supervisor sign-off`}
          icon={AlertTriangle}
          accent="rose"
          onClick={() => onNavigate('violations')}
        />
        <KpiCard
          title="PPE Breaches"
          value={`${summary.helmet_violations} / ${summary.mask_violations}`}
          subtitle="No Helmet vs. No Mask incidents"
          icon={HardHat}
          accent="amber"
          onClick={() => onNavigate('violations')}
        />
        <KpiCard
          title="Personnel Roster"
          value={summary.authorized_personnel_count}
          subtitle={`${summary.unauthorized_count} unauthorized entry alerts`}
          icon={UserCheck}
          accent="cyan"
          onClick={() => onNavigate('personnel')}
        />
      </div>

      {/* Analytics Row */}
      <div className="grid gap-6 lg:grid-cols-4">
        {/* Session Compliance Trend Chart */}
        <div className="glass-panel rounded-2xl border border-slate-800/80 p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Session Compliance &amp; Violation Trend</h3>
              <p className="text-xs text-slate-400">Hover any session bar for detailed telemetry</p>
            </div>
            <span className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-slate-300">
              {summary.total_sessions} SESSIONS
            </span>
          </div>

          {hoveredTrend && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs">
              <span className="font-semibold text-white">{hoveredTrend.label}</span>
              <span className="font-mono text-cyan-200">
                Compliance: {hoveredTrend.compliance_rate}% · Violations: {hoveredTrend.violations} · Detections: {hoveredTrend.detections}
              </span>
            </div>
          )}

          {trend.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-500">
              <Activity className="mb-2 h-6 w-6 text-slate-600" />
              Run a Live Guard session or Video Upload to populate analytics.
            </div>
          ) : (
            <div className="grid h-56 grid-cols-8 items-end gap-2.5 pt-2">
              {trend.map((item) => {
                const vHeight = Math.max(8, Math.round((item.violations / maxTrendVal) * 100))
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setHoveredTrend(item)}
                    onMouseLeave={() => setHoveredTrend(null)}
                    className="group flex h-full cursor-pointer flex-col items-center justify-end gap-2"
                  >
                    <span className="font-mono text-[10px] text-slate-400 group-hover:text-white">
                      {item.compliance_rate}%
                    </span>
                    <div className="flex w-full flex-1 items-end justify-center gap-1 rounded-xl border border-slate-800/70 bg-slate-950/70 p-1.5 transition group-hover:border-cyan-500/40">
                      <div
                        className="w-2.5 rounded-t bg-gradient-to-t from-emerald-600 to-emerald-400 transition-all duration-500"
                        style={{ height: `${Math.max(8, item.compliance_rate)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-gradient-to-t from-rose-600 to-rose-400 transition-all duration-500"
                        style={{ height: `${item.violations > 0 ? vHeight : 4}%` }}
                      />
                    </div>
                    <span className="w-full truncate text-center text-[10px] text-slate-400" title={item.label}>
                      {item.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Compliance Ring Gauge + Violation Category Mix */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl border border-slate-800/80 p-5">
          <div>
            <h3 className="text-base font-semibold text-white">Safety Index</h3>
            <p className="text-xs text-slate-400">Overall site compliance</p>
          </div>
          <ComplianceRingGauge rate={summary.overall_compliance_rate} />
          <div className="space-y-2 border-t border-slate-800/80 pt-3 text-xs">
            {[
              { label: 'No Helmet', val: summary.helmet_violations, color: 'bg-amber-400' },
              { label: 'No Mask', val: summary.mask_violations, color: 'bg-cyan-400' },
              { label: 'Unauthorized', val: summary.unauthorized_count, color: 'bg-rose-500' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className={`h-2 w-2 rounded-full ${row.color}`} />
                  {row.label}
                </span>
                <span className="font-mono text-slate-400">
                  {row.val} ({Math.round((row.val / totalTypeViol) * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Severity & Engine Telemetry */}
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
            <h3 className="text-sm font-semibold text-white">Severity Distribution</h3>
            <div className="mt-3 space-y-3">
              {[
                { label: 'CRITICAL', count: sev.CRITICAL, bar: 'bg-rose-500', text: 'text-rose-400' },
                { label: 'HIGH', count: sev.HIGH, bar: 'bg-amber-500', text: 'text-amber-400' },
                { label: 'MEDIUM', count: sev.MEDIUM, bar: 'bg-cyan-500', text: 'text-cyan-400' },
              ].map((row) => (
                <div key={row.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className={`font-semibold ${row.text}`}>{row.label}</span>
                    <span className="font-mono text-slate-300">{row.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${row.bar}`}
                      style={{ width: `${Math.round((row.count / totalSev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
            <div className="mb-3 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Active Vision Engines</h3>
            </div>
            <dl className="space-y-2 text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Helmet</dt>
                <dd className="truncate font-mono text-emerald-300">{engines.helmet_engine || 'Ready'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Mask</dt>
                <dd className="truncate font-mono text-cyan-300">{engines.mask_engine || 'Ready'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Face AI</dt>
                <dd className="truncate font-mono text-slate-200">{engines.face_detector || '-'}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Recent Evidence Feed */}
      <div className="glass-panel rounded-2xl border border-slate-800/80 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Recent Violation Evidence Feed</h3>
            <p className="text-xs text-slate-400">Click any captured frame to review details and sign off</p>
          </div>
          <button
            onClick={() => onNavigate('violations')}
            className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:border-cyan-500/40"
          >
            Open Audit Logs →
          </button>
        </div>

        {recentViolations.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-800 py-10 text-sm text-slate-500">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            All monitored zones are compliant. Zero violations logged.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recentViolations.slice(0, 4).map((v) => (
              <button
                key={v.id}
                onClick={() => onInspectEvidence(v)}
                className="group overflow-hidden rounded-xl border border-slate-800 bg-slate-950/75 text-left transition duration-300 hover:-translate-y-0.5 hover:border-cyan-500/40"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                  {v.evidence_path ? (
                    <img
                      src={v.evidence_path}
                      alt={v.violation_types}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-slate-600">
                      No preview
                    </div>
                  )}
                  <span
                    className={`absolute top-2 right-2 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold shadow ${
                      v.severity === 'CRITICAL'
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {v.severity}
                  </span>
                </div>
                <div className="p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-white">{v.person_name}</span>
                    <span className="font-mono text-slate-400">{v.video_timestamp}</span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-rose-400">{v.violation_types}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
