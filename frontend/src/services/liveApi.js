const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

export const money = (n) => `৳${Number(n || 0).toFixed(2)}`;
export const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
export const nowUtcInput = () => new Date().toISOString().slice(0, 16);
export const makeKey = (p = 'trade') => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export async function request(
  path,
  { method = 'GET', body, actorId, idempotencyKey, query, includeMeta = false } = {},
) {
  const url = new URL(`${BASE}${path}`);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== '' && v != null) url.searchParams.set(k, v);
    });
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (actorId) headers['X-Demo-Participant-Id'] = String(actorId);
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const err = new Error(json?.error?.message || json?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = json?.error?.code || 'HTTP_ERROR';
    err.details = json?.error?.details || [];
    throw err;
  }
  if (includeMeta) {
    return {
      data: json && 'data' in json ? json.data : json,
      meta: json?.meta ?? {},
    };
  }
  return json && 'data' in json ? json.data : json;
}

export const toList = (d) =>
  Array.isArray(d)
    ? d
    : d?.items || d?.rows || d?.entries || d?.readings || d?.listings || d?.zones || d?.participants || d?.series || [];

export const api = {
  // Preserve meta.dataSource so top bar distinguishes MySQL Live vs Mock API vs Offline.
  health: async () => {
    const { data, meta } = await request('/health/ready', { includeMeta: true });
    const dataSource =
      meta?.dataSource ??
      (data?.database === 'connected' ? 'mysql' : data?.database === 'mock' ? 'mock' : 'offline');
    return { ...(data || {}), dataSource, isDemoData: meta?.isDemoData };
  },
  authAccounts: () => request('/api/auth/accounts'),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  adminOverview: (actorId) => request('/api/admin/overview', { actorId }),
  zones: () => request('/api/zones'),
  zoneSummary: (query) => request('/api/zones/summary', { query }),
  updateZoneStatus: (id, gridStatus, actorId) =>
    request(`/api/zones/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { gridStatus }, actorId }),
  participants: (query) => request('/api/participants', { query }),
  updateParticipantStatus: (id, isActive, actorId) =>
    request(`/api/participants/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { isActive }, actorId }),
  capacity: (id) => request(`/api/participants/${encodeURIComponent(id)}/listing-capacity`),
  readings: (query) => request('/api/readings', { query }),
  createReading: (body, actorId) => request('/api/readings', { method: 'POST', body, actorId }),
  verifyReading: (id, actorId) => request(`/api/readings/${encodeURIComponent(id)}/verify`, { method: 'PATCH', actorId }),
  deleteReading: (id, actorId) => request(`/api/readings/${encodeURIComponent(id)}`, { method: 'DELETE', actorId }),
  listings: (query, actorId) => request('/api/listings', { query, actorId }),
  createListing: (body, actorId) => request('/api/listings', { method: 'POST', body, actorId }),
  cancelListing: (id, actorId) => request(`/api/listings/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', actorId }),
  quoteTrade: (body, actorId) => request('/api/trades/quote', { method: 'POST', body, actorId }),
  executeTrade: (body, actorId, idempotencyKey) =>
    request('/api/trades', { method: 'POST', body, actorId, idempotencyKey }),
  ledger: (query, actorId) => request('/api/ledger', { query, actorId }),
  reverseLedger: (id, reason, actorId) =>
    request(`/api/ledger/${encodeURIComponent(id)}/reverse`, { method: 'POST', body: { reason }, actorId }),
  analytics: (kind, query, actorId) => request(`/api/analytics/${kind}`, { query, actorId }),
};
