import React, { useEffect, useState } from 'react'
import { CheckCircle2, RotateCcw, Save, ShieldCheck, Sliders } from 'lucide-react'
import { api } from '../lib/api'

const RECOMMENDED_DEFAULTS = {
  helmet_conf_threshold: 0.45,
  mask_conf_threshold: 0.45,
  face_similarity_threshold: 0.363,
  frame_stride: 5,
  violation_cooldown_sec: 4.0,
  enable_helmet: true,
  enable_mask: true,
  enable_face_auth: true,
  sound_alerts: true,
  strict_zero_trust: false,
}

export default function SystemSettingsTab({ settings, engines, onUpdated }) {
  const [form, setForm] = useState(settings || RECOMMENDED_DEFAULTS)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (settings) setForm(settings)
  }, [settings])

  const savePayload = async (payload, message) => {
    setSaving(true)
    setSavedMsg('')
    setError('')
    try {
      const updated = await api.updateSettings(payload)
      setForm(updated)
      setSavedMsg(message)
      onUpdated?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSave = (e) => {
    e.preventDefault()
    savePayload(form, 'Safety rules and detection thresholds saved.')
  }

  const handleResetDefaults = () => {
    savePayload(RECOMMENDED_DEFAULTS, 'Restored recommended default safety rules.')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={handleSave} className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">Safety Rules &amp; Sensitivity</h3>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Defaults
          </button>
        </div>

        {savedMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {savedMsg}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {[
            { key: 'helmet_conf_threshold', label: 'Helmet Detection Sensitivity', min: 0.15, max: 0.9, step: 0.05 },
            { key: 'mask_conf_threshold', label: 'Face Mask Detection Sensitivity', min: 0.15, max: 0.9, step: 0.05 },
            { key: 'face_similarity_threshold', label: 'Authorized Face Match Strictness', min: 0.2, max: 0.85, step: 0.01 },
          ].map((slider) => (
            <div key={slider.key}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-300">{slider.label}</span>
                <span className="font-mono text-cyan-400">{Number(form[slider.key] ?? 0.45).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={form[slider.key] ?? 0.45}
                onChange={(e) => setForm({ ...form, [slider.key]: Number(e.target.value) })}
                className="w-full accent-cyan-500"
              />
            </div>
          ))}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Video Sampling Stride (frames)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={form.frame_stride ?? 5}
                onChange={(e) => setForm({ ...form, frame_stride: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Alert Cooldown (seconds / person)</label>
              <input
                type="number"
                min={0.5}
                max={60}
                step={0.5}
                value={form.violation_cooldown_sec ?? 4}
                onChange={(e) => setForm({ ...form, violation_cooldown_sec: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { key: 'enable_helmet', label: 'Helmet Compliance Check' },
              { key: 'enable_mask', label: 'Face Mask Compliance Check' },
              { key: 'enable_face_auth', label: 'Unauthorized Face Check' },
              { key: 'sound_alerts', label: 'Live Audio Alert Chime' },
              { key: 'strict_zero_trust', label: 'Strict Zero-Trust (Flag Unknowns If Roster Empty)' },
            ].map((toggle) => (
              <label
                key={toggle.key}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-200"
              >
                <span>{toggle.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(form[toggle.key])}
                  onChange={(e) => setForm({ ...form, [toggle.key]: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-cyan-500"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      <div className="space-y-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h3 className="text-base font-semibold text-white">Built-In AI Engine Health</h3>
          </div>
          <p className="mb-4 text-xs text-slate-400">
            All computer vision models are pre-installed and managed automatically—no external setup or manual model files required.
          </p>

          <div className="space-y-2.5 text-xs">
            {[
              {
                name: 'Safety Helmet Detection',
                detail: engines?.helmet_engine || 'Built-in YOLOv8 Hard-Hat Detector',
                active: Boolean(engines?.custom_helmet_loaded || engines?.base_yolo_loaded),
              },
              {
                name: 'Face Mask Compliance',
                detail: engines?.mask_engine || 'Built-in YOLOv8 Face Mask Detector',
                active: Boolean(engines?.custom_mask_loaded),
              },
              {
                name: 'Face Localization & Recognition',
                detail: `${engines?.face_detector || 'YuNet'} + ${engines?.face_recognizer || '128-D Embeddings'}`,
                active: true,
              },
              {
                name: 'Multi-Object Tracking & Cooldowns',
                detail: 'Centroid-IoU Tracker (Duplicate Alert Suppression)',
                active: true,
              },
            ].map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-3"
              >
                <div>
                  <p className="font-semibold text-white">{item.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">{item.detail}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    item.active
                      ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : 'border border-amber-500/30 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {item.active ? 'READY' : 'STANDBY'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h4 className="mb-2 text-sm font-semibold text-white">Recommended Threshold Guide</h4>
          <ul className="space-y-2 text-xs text-slate-400">
            <li>
              <strong className="text-slate-200">Sensitivity (0.40 – 0.55):</strong> Balanced precision and recall for indoor gates and outdoor construction lighting.
            </li>
            <li>
              <strong className="text-slate-200">Face Match Strictness (0.36):</strong> Calibrated baseline for 128-D embeddings, automatically adjusted when masks are worn.
            </li>
            <li>
              <strong className="text-slate-200">Alert Cooldown (4.0s):</strong> Prevents repeated evidence snapshots while the same person stays in view.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
