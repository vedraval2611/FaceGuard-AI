import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Search,
  Trash2,
} from 'lucide-react'
import { api } from '../lib/api'

function renderFlagBadge(flag) {
  const clean = flag.trim()
  const styles = {
    NO_HELMET: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    NO_MASK: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    UNAUTHORIZED: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
  }
  return (
    <span
      key={clean}
      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
        styles[clean] || 'border-slate-700 bg-slate-800 text-slate-300'
      }`}
    >
      {clean.replaceAll('_', ' ')}
    </span>
  )
}

export default function ViolationsLogTab({ onInspectEvidence, onViolationUpdated, onNotify }) {
  const [violations, setViolations] = useState([])
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [severityFilter, setSeverityFilter] = useState('')
  const [ackFilter, setAckFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [confirmMode, setConfirmMode] = useState(null) // null | 'clear_acked' | 'clear_all'
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const loadViolations = async () => {
    setLoading(true)
    try {
      const list = await api.listViolations({
        search: search || undefined,
        violation_type: typeFilter || undefined,
        severity: severityFilter || undefined,
        acknowledged: ackFilter === '' ? undefined : ackFilter === 'true',
        limit: 250,
      })
      setViolations(list)
      setSelectedIds((prev) => prev.filter((id) => list.some((item) => item.id === id)))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadViolations()
  }, [typeFilter, severityFilter, ackFilter])

  const allSelected = violations.length > 0 && selectedIds.length === violations.length

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(violations.map((v) => v.id))
    }
  }

  const toggleRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleAcknowledge = async (v) => {
    await api.acknowledgeViolation(v.id, !v.acknowledged, v.notes || '')
    await loadViolations()
    onViolationUpdated?.()
  }

  const handleDeleteOne = async (v) => {
    setBusy(true)
    try {
      await api.deleteViolation(v.id)
      onNotify?.(`Removed violation log #${v.id}`, 'info')
      await loadViolations()
      onViolationUpdated?.()
    } finally {
      setBusy(false)
    }
  }

  const handleBulkAck = async () => {
    if (!selectedIds.length) return
    setBusy(true)
    try {
      await api.bulkAcknowledgeViolations(selectedIds, true)
      onNotify?.(`Acknowledged ${selectedIds.length} log(s)`, 'info')
      setSelectedIds([])
      await loadViolations()
      onViolationUpdated?.()
    } finally {
      setBusy(false)
    }
  }

  const handleBulkDeleteSelected = async () => {
    if (!selectedIds.length) return
    setBusy(true)
    try {
      const res = await api.bulkDeleteViolations({ ids: selectedIds })
      onNotify?.(`Deleted ${res.deleted} selected log(s)`, 'info')
      setSelectedIds([])
      await loadViolations()
      onViolationUpdated?.()
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmClear = async () => {
    setBusy(true)
    try {
      const payload =
        confirmMode === 'clear_all' ? { clear_all: true } : { acknowledged_only: true }
      const res = await api.bulkDeleteViolations(payload)
      onNotify?.(`Removed ${res.deleted} audit log(s)`, 'info')
      setConfirmMode(null)
      setSelectedIds([])
      await loadViolations()
      onViolationUpdated?.()
    } finally {
      setBusy(false)
    }
  }

  const criticalCount = violations.filter((v) => v.severity === 'CRITICAL').length
  const unackedCount = violations.filter((v) => !v.acknowledged).length
  const unauthCount = violations.filter((v) => v.auth_status === 'Unauthorized').length

  return (
    <div className="space-y-5">
      {/* Quick Audit Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Visible Logs', val: violations.length, color: 'text-white' },
          { label: 'Pending Review', val: unackedCount, color: 'text-amber-300' },
          { label: 'Critical Alerts', val: criticalCount, color: 'text-rose-400' },
          { label: 'Unauthorized Faces', val: unauthCount, color: 'text-cyan-300' },
        ].map((item) => (
          <div
            key={item.label}
            className="glass-panel flex items-center justify-between rounded-xl border border-slate-800/80 px-4 py-3"
          >
            <span className="text-[11px] uppercase tracking-wider text-slate-400">{item.label}</span>
            <span className={`font-mono text-lg font-bold ${item.color}`}>{item.val}</span>
          </div>
        ))}
      </div>

      {/* Filters, Exports & Bulk Clear Controls */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/80 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadViolations()}
              placeholder="Search person, type, timestamp..."
              className="w-48 bg-transparent text-xs text-white outline-none"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none"
          >
            <option value="">All Violation Types</option>
            <option value="NO_HELMET">No Helmet</option>
            <option value="NO_MASK">No Mask</option>
            <option value="UNAUTHORIZED">Unauthorized Entry</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
          </select>

          <select
            value={ackFilter}
            onChange={(e) => setAckFilter(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none"
          >
            <option value="">All Statuses</option>
            <option value="false">Unacknowledged</option>
            <option value="true">Acknowledged</option>
          </select>

          <button
            onClick={loadViolations}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
          >
            <Filter className="h-3.5 w-3.5" />
            Apply
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={api.getCsvUrl()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:border-emerald-500/40"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            CSV
          </a>
          <a
            href={api.getPdfUrl()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:border-rose-500/40"
          >
            <FileText className="h-4 w-4 text-rose-400" />
            PDF Audit
          </a>
          <button
            disabled={busy || violations.length === 0}
            onClick={() => setConfirmMode('clear_acked')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Acked
          </button>
          <button
            disabled={busy || violations.length === 0}
            onClick={() => setConfirmMode('clear_all')}
            className="flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Logs
          </button>
        </div>
      </div>

      {/* Inline Safe Confirmation Bar */}
      {confirmMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-rose-100">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            <span>
              {confirmMode === 'clear_all'
                ? 'Permanently delete ALL violation logs and evidence snapshots?'
                : 'Permanently delete all acknowledged violation logs and snapshots?'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmMode(null)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              disabled={busy}
              onClick={handleConfirmClear}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
            >
              {busy ? 'Deleting...' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Selected Rows Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-4 py-2.5 text-xs">
          <span className="font-mono font-semibold text-cyan-200">
            {selectedIds.length} record{selectedIds.length > 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={busy}
              onClick={handleBulkAck}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-500/25"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Acknowledge Selected
            </button>
            <button
              disabled={busy}
              onClick={handleBulkDeleteSelected}
              className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected ({selectedIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Audit Table */}
      <div className="glass-panel overflow-hidden rounded-2xl border border-slate-800/80">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/75 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="h-3.5 w-3.5 accent-cyan-500"
                    title="Select all visible logs"
                  />
                </th>
                <th className="px-4 py-3">Evidence</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Subject Identity</th>
                <th className="px-4 py-3">Violation Flags</th>
                <th className="px-4 py-3">PPE Status</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Loading violation logs...
                  </td>
                </tr>
              ) : violations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No matching violation events found.
                  </td>
                </tr>
              ) : (
                violations.map((v) => {
                  const isChecked = selectedIds.includes(v.id)
                  return (
                    <tr
                      key={v.id}
                      className={`transition ${isChecked ? 'bg-cyan-500/10' : 'hover:bg-slate-800/30'}`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRow(v.id)}
                          className="h-3.5 w-3.5 accent-cyan-500"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {v.evidence_path ? (
                          <img
                            src={v.evidence_path}
                            alt="evidence"
                            onClick={() => onInspectEvidence(v)}
                            className="h-12 w-20 cursor-pointer rounded-lg border border-slate-700 object-cover transition hover:scale-105 hover:border-cyan-400"
                          />
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        <div>{v.video_timestamp}</div>
                        <div className="text-[10px] text-slate-500">Frame #{v.frame_number}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{v.person_name}</div>
                        <div
                          className={`font-mono text-[10px] ${
                            v.auth_status === 'Authorized'
                              ? 'text-emerald-400'
                              : v.auth_status === 'Unauthorized'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {v.auth_status} {v.employee_code ? `(${v.employee_code})` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {v.violation_types.split(',').filter(Boolean).map(renderFlagBadge)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 font-mono text-[10px]">
                          <span
                            className={
                              v.helmet_status === 'Helmet' ? 'text-emerald-400' : 'text-amber-300'
                            }
                          >
                            Helmet: {v.helmet_status}
                          </span>
                          <span
                            className={
                              v.mask_status === 'Mask' ? 'text-emerald-400' : 'text-orange-300'
                            }
                          >
                            Mask: {v.mask_status}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            v.severity === 'CRITICAL'
                              ? 'border border-rose-500/40 bg-rose-500/20 text-rose-300'
                              : v.severity === 'HIGH'
                              ? 'border border-amber-500/40 bg-amber-500/20 text-amber-300'
                              : 'border border-cyan-500/40 bg-cyan-500/20 text-cyan-300'
                          }`}
                        >
                          {v.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => onInspectEvidence(v)}
                            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300"
                            title="Inspect evidence"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleAcknowledge(v)}
                            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                              v.acknowledged
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/40'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                            {v.acknowledged ? 'Acked' : 'Acknowledge'}
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => handleDeleteOne(v)}
                            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-400"
                            title="Delete log"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
