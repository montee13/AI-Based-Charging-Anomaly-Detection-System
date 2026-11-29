const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  getLiveTelemetry: (limit = 60, alertsLimit = 25) =>
    request(`/telemetry/live?limit=${limit}&alerts_limit=${alertsLimit}`),

  getProfiles: () => request('/profiles'),

  setProfile: (profilePayload) =>
    request('/simulation/profile', {
      method: 'POST',
      body: JSON.stringify(profilePayload),
    }),

  analyzeReading: (profile, reading) =>
    request('/analyze', {
      method: 'POST',
      body: JSON.stringify({ profile, reading }),
    }),

  analyzeCsvFile: async (file, profile) => {
    const formData = new FormData();
    formData.append('file', file);
    if (profile) {
      formData.append('profile', JSON.stringify(profile));
    }
    const res = await fetch(`${API_BASE}/analyze`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText || `HTTP ${res.status}`);
    }
    return res.json();
  },

  startSimulation: () =>
    request('/simulation/start', { method: 'POST' }),

  pauseSimulation: () =>
    request('/simulation/pause', { method: 'POST' }),

  interruptSimulation: () =>
    request('/simulation/interrupt', { method: 'POST' }),

  resetSimulation: (initialSoc = 24.0, autoStart = false) =>
    request('/simulation/reset', {
      method: 'POST',
      body: JSON.stringify({ initial_soc: initialSoc, auto_start: autoStart }),
    }),

  injectFault: (mode) =>
    request('/simulation/fault', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  stepSimulation: () =>
    request('/simulation/step', { method: 'POST' }),

  getSessions: (limit = 50) =>
    request(`/sessions?limit=${limit}`),

  getSessionDetail: (sessionId) =>
    request(`/sessions/${sessionId}`),

  getAlerts: (severity = 'ALL', sessionId = null, limit = 100) => {
    const params = new URLSearchParams({ severity, limit: String(limit) });
    if (sessionId) params.set('session_id', String(sessionId));
    return request(`/alerts?${params.toString()}`);
  },

  getModelMetrics: () =>
    request('/model/metrics'),

  retrainModel: () =>
    request('/model/retrain', { method: 'POST' }),

  getCsvExportUrl: (sessionId = null) =>
    sessionId ? `${API_BASE}/export/csv?session_id=${sessionId}` : `${API_BASE}/export/csv`,
};

// ── Device Monitoring API ─────────────────────────────────────────────────────

export const deviceApi = {
  scan: () => request('/device/scan'),

  getStatus: () => request('/device/status'),

  start: (serial, useMock = false) =>
    request('/device/start', {
      method: 'POST',
      body: JSON.stringify({ serial, use_mock: useMock }),
    }),

  stop: () => request('/device/stop', { method: 'POST' }),

  getTelemetry: () => request('/device/telemetry'),

  getSessions: (limit = 50) => request(`/device/sessions?limit=${limit}`),

  getSessionReadings: (sessionId, limit = 120) =>
    request(`/device/sessions/${sessionId}/readings?limit=${limit}`),
};
