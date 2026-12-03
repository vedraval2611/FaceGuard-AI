const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      message = data.detail || data.message || message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  getHealth: () => request('/health'),
  getAnalyticsSummary: () => request('/analytics/summary'),
  getSettings: () => request('/settings'),
  updateSettings: (payload) =>
    request('/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadCustomModel: (modelType, file) => {
    const fd = new FormData();
    fd.append('model_type', modelType);
    fd.append('weights', file);
    return request('/models/upload', { method: 'POST', body: fd });
  },

  listPersonnel: () => request('/personnel'),
  enrollPerson: (formData) =>
    request('/personnel', { method: 'POST', body: formData }),
  togglePerson: (id) =>
    request(`/personnel/${id}/toggle`, { method: 'PATCH' }),
  deletePerson: (id) =>
    request(`/personnel/${id}`, { method: 'DELETE' }),

  listSessions: (limit = 30) => request(`/sessions?limit=${limit}`),
  getSession: (id) => request(`/sessions/${id}`),
  getSessionTimeline: (id) => request(`/sessions/${id}/timeline`),
  deleteSession: (id) => request(`/sessions/${id}`, { method: 'DELETE' }),

  uploadVideo: (file, title, frameStride) => {
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    if (frameStride) fd.append('frame_stride', String(frameStride));
    return request('/videos/upload', { method: 'POST', body: fd });
  },

  createLiveSession: (title) => {
    const fd = new FormData();
    fd.append('title', title || 'Live Camera Feed');
    return request('/live/sessions', { method: 'POST', body: fd });
  },
  endLiveSession: (id) =>
    request(`/live/sessions/${id}/end`, { method: 'POST' }),

  listViolations: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/violations?${qs.toString()}`);
  },
  acknowledgeViolation: (id, acknowledged = true, notes = '') =>
    request(`/violations/${id}/acknowledge`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acknowledged, notes }),
    }),
  deleteViolation: (id) =>
    request(`/violations/${id}`, { method: 'DELETE' }),
  bulkAcknowledgeViolations: (ids, acknowledged = true) =>
    request('/violations/bulk-acknowledge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, acknowledged }),
    }),
  bulkDeleteViolations: (payload) =>
    request('/violations/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getCsvUrl: (sessionId) =>
    `${API_BASE}/reports/csv${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''}`,
  getPdfUrl: (sessionId) =>
    `${API_BASE}/reports/pdf${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''}`,

  getLiveWsUrl: (sessionId) => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/api/ws/live/${sessionId}`;
  },
  getRtspWsUrl: (sessionId, source) => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/api/ws/rtsp/${sessionId}?source=${encodeURIComponent(source)}`;
  },
};
