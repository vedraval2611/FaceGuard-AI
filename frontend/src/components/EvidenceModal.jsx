import React, { useState } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import { api } from '../lib/api'

export default function EvidenceModal({ violation, onClose, onUpdated, onNotify }) {
  const [notes, setNotes] = useState(violation?.notes || '')
  const [saving, setSaving] = useState(false)

  if (!violation) return null

  const handleAck = async () => {
    setSaving(true)
    try {
      await api.acknowledgeViolation(violation.id, !violation.acknowledged, notes)
      onUpdated?.()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setSaving(true)
    try {
      await api.deleteViolation(violation.id)
      onNotify?.(`Deleted violation log #${violation.id}`, 'info')
      onUpdated?.()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Violation Evidence #{violation.id} · {violation.person_name}
            </h3>
            <p className="font-mono text-xs text-slate-400">
              Timestamp: {violation.video_timestamp} · Frame #{violation.frame_number} · Track #{violation.track_id}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-5 p-5 md:grid-cols-5">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-black md:col-span-3">
            {violation.evidence_path ? (
              <img src={violation.evidence_path} alt="Evidence frame" className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-60 items-center justify-center text-xs text-slate-500">No screenshot stored</div>
            )}
          </div>

          <div className="space-y-3 text-xs md:col-span-2">
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex justify-between">
                <span className="text-slate-400">Flags</span>
                <span className="font-mono font-semibold text-rose-400">{violation.violation_types}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Severity</span>
                <span className="font-mono font-bold text-amber-300">{violation.severity}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Helmet</span>
                <span className="text-white">{violation.helmet_status} ({(violation.helmet_conf * 100).toFixed(0)}%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Mask</span>
                <span className="text-white">{violation.mask_status} ({(violation.mask_conf * 100).toFixed(0)}%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Identity</span>
                <span className="text-cyan-300">{violation.auth_status} ({violation.face_similarity.toFixed(2)})</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] uppercase text-slate-400">Supervisor Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add corrective action or supervisor comment..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleAck}
                disabled={saving}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <Check className="h-4 w-4" />
                {violation.acknowledged ? 'Update / Unack' : 'Acknowledge'}
              </button>
              <button
                onClick={handleDelete}
                disabled={saving}
                className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                title="Remove violation log"
              >
                <Trash2 className="h-4 w-4" />
                Remove
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
