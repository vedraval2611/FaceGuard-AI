import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  CheckCircle2,
  MapPin,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react'
import { api } from '../lib/api'

const DEPARTMENT_PRESETS = ['Operations', 'Safety', 'Engineering', 'Security']
const ROLE_PRESETS = ['Site Engineer', 'Safety Officer', 'Technician', 'Supervisor']
const ZONE_PRESETS = ['All Zones', 'Main Gate', 'Assembly Floor', 'Cleanroom']

export default function PersonnelRegistryTab({ onRosterChanged, onNotify }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  const [personnel, setPersonnel] = useState([])
  const [employeeCode, setEmployeeCode] = useState('')
  const [fullName, setFullName] = useState('')
  const [department, setDepartment] = useState('')
  const [role, setRole] = useState('')
  const [zoneAccess, setZoneAccess] = useState('All Zones')
  const [photoFile, setPhotoFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [webcamOpen, setWebcamOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // Directory filtering & inline actions
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [deptFilter, setDeptFilter] = useState('all')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [inspectedPerson, setInspectedPerson] = useState(null)

  const loadPersonnel = async () => {
    const list = await api.listPersonnel()
    setPersonnel(list)
  }

  useEffect(() => {
    loadPersonnel().catch(() => {})
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const openWebcam = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      streamRef.current = stream
      setWebcamOpen(true)
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play()
        }
      }, 60)
    } catch (err) {
      setError(err.message || 'Unable to access webcam.')
    }
  }

  const closeWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setWebcamOpen(false)
  }

  const captureSnapshot = () => {
    const v = videoRef.current
    const c = canvasRef.current
    if (!v || !c) return
    c.width = v.videoWidth || 640
    c.height = v.videoHeight || 480
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
    c.toBlob((blob) => {
      if (!blob) return
      const captured = new File([blob], 'webcam_enroll.jpg', { type: 'image/jpeg' })
      setPhotoFile(captured)
      setPreviewUrl(URL.createObjectURL(blob))
      closeWebcam()
    }, 'image/jpeg', 0.92)
  }

  const handleEnroll = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    if (!photoFile) {
      setError('Upload a clear front-facing photo or capture one using the webcam.')
      return
    }
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('employee_code', employeeCode.trim())
      fd.append('full_name', fullName.trim())
      fd.append('department', department.trim() || 'Operations')
      fd.append('role', role.trim() || 'Staff')
      fd.append('zone_access', zoneAccess.trim() || 'All Zones')
      fd.append('photo', photoFile)

      const created = await api.enrollPerson(fd)
      setEmployeeCode('')
      setFullName('')
      setDepartment('')
      setRole('')
      setZoneAccess('All Zones')
      setPhotoFile(null)
      setPreviewUrl('')
      setMessage(`Enrolled ${created.full_name} (${created.employee_code}) with 128-D face embedding.`)
      onNotify?.(`Authorized staff enrolled: ${created.full_name}`, 'info')
      await loadPersonnel()
      onRosterChanged?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggle = async (person) => {
    const updated = await api.togglePerson(person.id)
    onNotify?.(
      `${updated.full_name} access ${updated.is_active ? 'restored' : 'revoked'}`,
      updated.is_active ? 'info' : 'alert'
    )
    await loadPersonnel()
    onRosterChanged?.()
  }

  const handleDelete = async (person) => {
    await api.deletePerson(person.id)
    setConfirmDeleteId(null)
    onNotify?.(`Removed ${person.full_name} from authorized roster`, 'info')
    await loadPersonnel()
    onRosterChanged?.()
  }

  const departments = useMemo(
    () => Array.from(new Set(personnel.map((p) => p.department).filter(Boolean))).sort(),
    [personnel]
  )

  const filteredPersonnel = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return personnel.filter((p) => {
      if (statusFilter === 'active' && !p.is_active) return false
      if (statusFilter === 'revoked' && p.is_active) return false
      if (deptFilter !== 'all' && p.department !== deptFilter) return false
      if (!q) return true
      return (
        p.full_name.toLowerCase().includes(q) ||
        p.employee_code.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.zone_access.toLowerCase().includes(q)
      )
    })
  }, [personnel, searchQuery, statusFilter, deptFilter])

  const activeCount = personnel.filter((p) => p.is_active).length
  const revokedCount = personnel.length - activeCount

  return (
    <div className="space-y-5">
      {/* Summary Stats Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Enrolled', val: personnel.length, color: 'text-white' },
          { label: 'Active Access', val: activeCount, color: 'text-emerald-400' },
          { label: 'Revoked Access', val: revokedCount, color: 'text-rose-400' },
          { label: 'Departments', val: departments.length, color: 'text-cyan-300' },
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

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Enrollment Form */}
        <form onSubmit={handleEnroll} className="glass-panel space-y-4 rounded-2xl border border-slate-800/80 p-5">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">Enroll Authorized Personnel</h3>
          </div>
          <p className="text-xs text-slate-400">
            Extracts 128-D facial embeddings for real-time access verification across live and video streams.
          </p>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}
          {message && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {message}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] uppercase text-slate-400">Employee ID *</label>
              <input
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="Enter employee ID"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] uppercase text-slate-400">Full Name *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter full name"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-slate-400">Department</label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Enter department"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {DEPARTMENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDepartment(preset)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                    department === preset
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-slate-400">Role</label>
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Enter job role"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRole(preset)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                    role === preset
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase text-slate-400">Zone Access</label>
            <input
              value={zoneAccess}
              onChange={(e) => setZoneAccess(e.target.value)}
              placeholder="Enter authorized zone"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {ZONE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setZoneAccess(preset)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                    zoneAccess === preset
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] uppercase text-slate-400">Reference Face Photo *</label>
            <div className="flex gap-2">
              <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200 transition hover:border-cyan-500/40">
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                Upload Photo
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) {
                      setPhotoFile(f)
                      setPreviewUrl(URL.createObjectURL(f))
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={webcamOpen ? closeWebcam : openWebcam}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200 transition hover:border-emerald-500/40"
              >
                <Camera className="h-3.5 w-3.5 text-emerald-400" />
                {webcamOpen ? 'Close Cam' : 'Webcam'}
              </button>
            </div>

            {webcamOpen && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-2">
                <video ref={videoRef} muted playsInline className="w-full rounded-lg" />
                <canvas ref={canvasRef} className="hidden" />
                <button
                  type="button"
                  onClick={captureSnapshot}
                  className="w-full rounded-lg bg-emerald-500 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Capture Face Snapshot
                </button>
              </div>
            )}

            {previewUrl && !webcamOpen && (
              <div className="relative overflow-hidden rounded-xl border border-slate-800">
                <img src={previewUrl} alt="Preview" className="h-36 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoFile(null)
                    setPreviewUrl('')
                  }}
                  className="absolute top-2 right-2 rounded-lg bg-slate-950/80 p-1 text-slate-300 hover:text-white"
                  title="Clear photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting ? 'Extracting Face Embedding...' : 'Enroll Authorized Person'}
          </button>
        </form>

        {/* Directory Panel */}
        <div className="glass-panel flex flex-col rounded-2xl border border-slate-800/80 p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-white">
                Authorized Personnel Database ({filteredPersonnel.length})
              </h3>
              <p className="text-xs text-slate-400">
                Real-time facial matching against active personnel embeddings
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, ID, role..."
                  className="w-40 bg-transparent text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="revoked">Revoked Only</option>
              </select>

              {departments.length > 1 && (
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                >
                  <option value="all">All Depts</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {filteredPersonnel.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 py-14 text-xs text-slate-500">
              {personnel.length === 0
                ? 'No personnel enrolled yet. Add authorized staff on the left to enable identity verification.'
                : 'No personnel match your current search or filter criteria.'}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredPersonnel.map((p) => (
                <div
                  key={p.id}
                  className={`group flex flex-col justify-between gap-3 rounded-2xl border p-3.5 transition duration-200 hover:-translate-y-0.5 ${
                    p.is_active
                      ? 'border-slate-800 bg-slate-950/75 hover:border-cyan-500/40'
                      : 'border-slate-800/60 bg-slate-950/40 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={p.photo_path}
                      alt={p.full_name}
                      onClick={() => setInspectedPerson(p)}
                      className={`h-16 w-16 shrink-0 cursor-pointer rounded-xl border-2 object-cover transition group-hover:scale-105 ${
                        p.is_active ? 'border-emerald-500/50' : 'border-slate-700 grayscale'
                      }`}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-white">{p.full_name}</p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            p.is_active
                              ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                              : 'border border-rose-500/30 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {p.is_active ? 'ACTIVE' : 'REVOKED'}
                        </span>
                      </div>

                      <p className="mt-0.5 font-mono text-[11px] font-semibold text-cyan-400">
                        {p.employee_code}
                      </p>

                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-300">
                          {p.department} · {p.role}
                        </span>
                        <span className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-300">
                          <MapPin className="h-2.5 w-2.5 text-cyan-400" />
                          {p.zone_access}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                    <span className="flex items-center gap-1 font-mono text-[10px] text-slate-500">
                      <Shield className="h-3 w-3 text-emerald-400" />
                      {p.embedding_model}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleToggle(p)}
                        className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          p.is_active
                            ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/40 hover:text-amber-300'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        }`}
                      >
                        {p.is_active ? (
                          <>
                            <UserX className="h-3 w-3" />
                            Revoke
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3 w-3" />
                            Activate
                          </>
                        )}
                      </button>

                      {confirmDeleteId === p.id ? (
                        <button
                          onClick={() => handleDelete(p)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                          title="Remove personnel"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Photo Preview Modal */}
      {inspectedPerson && (
        <div
          onClick={() => setInspectedPerson(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-sm overflow-hidden rounded-2xl border border-slate-700 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <h4 className="text-sm font-bold text-white">{inspectedPerson.full_name}</h4>
                <p className="font-mono text-[11px] text-cyan-400">{inspectedPerson.employee_code}</p>
              </div>
              <button
                onClick={() => setInspectedPerson(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={inspectedPerson.photo_path}
              alt={inspectedPerson.full_name}
              className="aspect-square w-full object-cover"
            />
            <div className="p-4 text-xs text-slate-300">
              {inspectedPerson.department} · {inspectedPerson.role} · {inspectedPerson.zone_access}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
