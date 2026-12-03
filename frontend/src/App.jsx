import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  ChevronRight,
  Clock,
  Film,
  LayoutDashboard,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react'
import { api } from './lib/api'
import BrandLogo from './components/BrandLogo'
import OverviewTab from './components/OverviewTab'
import LiveGuardTab from './components/LiveGuardTab'
import VideoForensicsTab from './components/VideoForensicsTab'
import ViolationsLogTab from './components/ViolationsLogTab'
import PersonnelRegistryTab from './components/PersonnelRegistryTab'
import SystemSettingsTab from './components/SystemSettingsTab'
import EvidenceModal from './components/EvidenceModal'

const NAV_ITEMS = [
  { id: 'overview', path: '/overview', label: 'Command Center', icon: LayoutDashboard },
  { id: 'live', path: '/live', label: 'Live Guard Stream', icon: Camera },
  { id: 'video', path: '/video', label: 'Video Forensics Lab', icon: Film },
  { id: 'violations', path: '/logs', label: 'Evidence & Audit Logs', icon: AlertTriangle },
  { id: 'personnel', path: '/personnel', label: 'Personnel Registry', icon: Users },
  { id: 'settings', path: '/settings', label: 'System Settings', icon: Settings },
]

function resolveTabFromPath(pathname) {
  const clean = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/'
  const match = NAV_ITEMS.find((item) => item.path === clean)
  return match ? match.id : 'overview'
}

export default function App() {
  const [activeTab, setActiveTab] = useState(() => resolveTabFromPath(window.location.pathname))
  const [summary, setSummary] = useState(null)
  const [settings, setSettings] = useState(null)
  const [recentViolations, setRecentViolations] = useState([])
  const [backendOnline, setBackendOnline] = useState(true)
  const [inspectedViolation, setInspectedViolation] = useState(null)
  const [toast, setToast] = useState(null)
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString())

  const navigateTo = useCallback((tabId) => {
    const item = NAV_ITEMS.find((n) => n.id === tabId) || NAV_ITEMS[0]
    setActiveTab(item.id)
    if (window.location.pathname !== item.path) {
      window.history.pushState({ tab: item.id }, '', item.path)
    }
  }, [])

  useEffect(() => {
    const onPopState = () => setActiveTab(resolveTabFromPath(window.location.pathname))
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const current = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0]
    document.title = `${current.label} · FaceGuard AI`
  }, [activeTab])

  const notify = useCallback((message, tone = 'info') => {
    setToast({ message, tone, id: Date.now() })
  }, [])

  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const refreshData = useCallback(async () => {
    try {
      const [sum, cfg, vlist] = await Promise.all([
        api.getAnalyticsSummary(),
        api.getSettings(),
        api.listViolations({ limit: 8 }),
      ])
      setSummary(sum)
      setSettings(cfg)
      setRecentViolations(vlist)
      setBackendOnline(true)
    } catch {
      setBackendOnline(false)
    }
  }, [])

  useEffect(() => {
    refreshData()
    const interval = setInterval(refreshData, 15000)
    return () => clearInterval(interval)
  }, [refreshData])

  const activeItem = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0]

  return (
    <div className="flex min-h-screen text-slate-100">
      <aside className="glass-panel hidden w-68 shrink-0 flex-col border-r border-slate-800/80 p-4 lg:flex">
        <button
          onClick={() => navigateTo('overview')}
          className="mb-7 flex items-center gap-3 px-2 pt-1 text-left transition hover:opacity-90"
        >
          <BrandLogo className="h-11 w-11 shrink-0 shadow-lg shadow-cyan-500/20" />
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white">FaceGuard AI</h1>
            <p className="font-mono text-[10px] uppercase tracking-widest text-cyan-400">
              Safety &amp; Access SOC
            </p>
          </div>
        </button>

        <nav className="flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                onClick={() => navigateTo(item.id)}
                className={`relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition duration-200 ${
                  active
                    ? 'border border-cyan-500/35 bg-gradient-to-r from-cyan-500/15 to-emerald-500/5 text-white shadow-inner'
                    : 'text-slate-400 hover:bg-slate-900/70 hover:text-slate-100'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-cyan-400" />
                )}
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? 'text-cyan-400' : ''}`} />
                  {item.label}
                </span>
                {item.id === 'violations' && (summary?.unacknowledged_count || 0) > 0 && (
                  <span className="rounded-full bg-rose-500/25 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300 animate-pulse">
                    {summary.unacknowledged_count}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="mt-6 space-y-2.5 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Vision Core</span>
            <span
              className={`flex items-center gap-1.5 font-mono text-[11px] font-semibold ${
                backendOnline ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              />
              {backendOnline ? 'OPERATIONAL' : 'OFFLINE'}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-400">
            <span>Roster Enrolled</span>
            <span className="text-cyan-300">{summary?.authorized_personnel_count ?? 0} Staff</span>
          </div>
          <p className="font-mono text-[10px] text-slate-500">YOLOv8 + YuNet + SFace v2.5</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-panel sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-6 py-3.5">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
              <span className="text-cyan-400">faceguard-ai</span>
              <ChevronRight className="h-3 w-3 text-slate-600" />
              <span className="text-slate-300">{activeItem.path}</span>
            </div>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white">
              {activeItem.label}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 overflow-x-auto lg:hidden">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => navigateTo(item.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                    activeTab === item.id ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  {item.label.split(' ')[0]}
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-[11px] text-slate-300 md:flex">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              {clock}
            </div>

            <button
              onClick={() => navigateTo('live')}
              className="hidden items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 sm:flex"
            >
              <Camera className="h-3.5 w-3.5" />
              Live Camera
            </button>
            <button
              onClick={() => navigateTo('video')}
              className="hidden items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20 sm:flex"
            >
              <Film className="h-3.5 w-3.5" />
              Upload Video
            </button>
            <button
              onClick={refreshData}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          {!backendOnline && (
            <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
              Backend API is unreachable. Start FastAPI with{' '}
              <code className="font-mono text-white">uvicorn app.main:app --reload --port 8000</code> inside{' '}
              <code className="font-mono text-white">d:\FaceGuard-AI\backend</code>.
            </div>
          )}

          <div key={activeTab} className="animate-fade-slide">
            {activeTab === 'overview' && (
              <OverviewTab
                summary={summary}
                recentViolations={recentViolations}
                onNavigate={navigateTo}
                onInspectEvidence={setInspectedViolation}
              />
            )}
            {activeTab === 'live' && (
              <LiveGuardTab settings={settings} onSessionUpdated={refreshData} onNotify={notify} />
            )}
            {activeTab === 'video' && (
              <VideoForensicsTab
                settings={settings}
                onSessionsChange={refreshData}
                onInspectEvidence={setInspectedViolation}
                onNotify={notify}
              />
            )}
            {activeTab === 'violations' && (
              <ViolationsLogTab
                onInspectEvidence={setInspectedViolation}
                onViolationUpdated={refreshData}
                onNotify={notify}
              />
            )}
            {activeTab === 'personnel' && (
              <PersonnelRegistryTab onRosterChanged={refreshData} onNotify={notify} />
            )}
            {activeTab === 'settings' && (
              <SystemSettingsTab
                settings={settings}
                engines={summary?.engine_status}
                onUpdated={refreshData}
              />
            )}
          </div>
        </main>
      </div>

      {toast && (
        <div
          className={`animate-fade-slide fixed right-5 bottom-5 z-50 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-xl ${
            toast.tone === 'alert'
              ? 'border-rose-500/50 bg-rose-950/95 text-rose-100'
              : 'border-emerald-500/50 bg-emerald-950/95 text-emerald-100'
          }`}
        >
          {toast.message}
        </div>
      )}

      <EvidenceModal
        violation={inspectedViolation}
        onClose={() => setInspectedViolation(null)}
        onUpdated={refreshData}
        onNotify={notify}
      />
    </div>
  )
}
