const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

// Demo credits unit (Solar Credits — fictional course-demo units, not real currency).
export const CREDITS_UNIT = 'SC';
export const credits = (n) => `${Number(n || 0).toFixed(2)} ${CREDITS_UNIT}`;
export const money = credits;
export const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
export const nowUtcInput = () => new Date().toISOString().slice(0, 16);
export const makeKey = (p = 'trade') => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export function formatUtcDateTime(value, withSeconds = false) {
  if (!value) return '—';
  const s = String(value);
  const len = withSeconds ? 19 : 16;
  return `${s.slice(0, len).replace('T', ' ')} UTC`;
}

export function formatExpiry(iso, nowMs = Date.now()) {
  if (!iso) return '—';
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return '—';
  const diffMs = target - nowMs;
  if (diffMs <= 0) return 'Expired';
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h left`;
  return `${Math.max(1, totalMinutes)}m left`;
}

export function formatHealthStatus(health) {
  const src = health?.dataSource;
  if (src === 'mysql') return { label: 'MySQL Live', tone: 'ok' };
  if (src === 'mock') return { label: 'Mock API', tone: 'warn' };
  if (src === 'checking') return { label: 'Checking…', tone: 'muted' };
  return { label: 'Offline', tone: 'err' };
}

export async function request(
  path,
  { method = 'GET', body, actorId, idempotencyKey, query, includeMeta = false, signal } = {},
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
    signal,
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
      headers: res.headers,
    };
  }
  return json && 'data' in json ? json.data : json;
}

export const toList = (d) =>
  Array.isArray(d)
    ? d
    : d?.items || d?.rows || d?.entries || d?.readings || d?.listings || d?.zones || d?.participants || d?.series || [];

/** Fetches all verified readings for a participant across pages so KPIs never truncate. */
export async function fetchAllParticipantReadings(participantId, { status = 'verified', signal } = {}) {
  const limit = 100;
  let page = 1;
  let all = [];
  while (page <= 50) {
    const res = await api.readings({ participantId, status, page, limit }, { includeMeta: true, signal });
    const items = toList(res?.data ?? res);
    all = all.concat(items);
    const totalPages = Number(res?.meta?.totalPages ?? 1);
    if (page >= totalPages || items.length < limit) break;
    page += 1;
  }
  return all;
}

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
  readings: (query, opts = {}) => request('/api/readings', { query, ...opts }),
  createReading: (body, actorId) => request('/api/readings', { method: 'POST', body, actorId }),
  verifyReading: (id, actorId) => request(`/api/readings/${encodeURIComponent(id)}/verify`, { method: 'PATCH', actorId }),
  deleteReading: (id, actorId) => request(`/api/readings/${encodeURIComponent(id)}`, { method: 'DELETE', actorId }),
  listings: (query, actorId, opts = {}) => request('/api/listings', { query, actorId, ...opts }),
  createListing: (body, actorId) => request('/api/listings', { method: 'POST', body, actorId }),
  updateListing: (id, body, actorId) =>
    request(`/api/listings/${encodeURIComponent(id)}`, { method: 'PATCH', body, actorId }),
  cancelListing: (id, actorId) => request(`/api/listings/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', actorId }),
  quoteTrade: (body, actorId) => request('/api/trades/quote', { method: 'POST', body, actorId }),
  executeTrade: (body, actorId, idempotencyKey, opts = {}) =>
    request('/api/trades', { method: 'POST', body, actorId, idempotencyKey, ...opts }),
  ledger: (query, actorId, opts = {}) => request('/api/ledger', { query, actorId, ...opts }),
  reverseLedger: (id, reason, actorId) =>
    request(`/api/ledger/${encodeURIComponent(id)}/reverse`, { method: 'POST', body: { reason }, actorId }),
  simulatorStatus: (actorId, opts = {}) => request('/api/simulator/status', { actorId, ...opts }),
  simulatorStart: (config, actorId) => request('/api/simulator/start', { method: 'POST', body: config, actorId }),
  simulatorStop: (actorId) => request('/api/simulator/stop', { method: 'POST', actorId }),
  simulatorTick: (options, actorId) => request('/api/simulator/tick', { method: 'POST', body: options, actorId }),
  simulatorGenerateSelf: (options, actorId) =>
    request('/api/simulator/generate-self', { method: 'POST', body: options, actorId }),
  meters: (query, actorId) => request('/api/meters', { query, actorId }),
  meterModels: (actorId) => request('/api/meters/models', { actorId }),
  updateMeterStatus: (id, meterStatus, actorId, notes) =>
    request(`/api/meters/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { meterStatus, ...(notes ? { notes } : {}) },
      actorId,
    }),
  tariffs: (query, actorId) => request('/api/tariffs', { query, actorId }),
  updateTariff: (id, body, actorId) =>
    request(`/api/tariffs/${encodeURIComponent(id)}`, { method: 'PATCH', body, actorId }),
  walletTransactions: (query, actorId, opts = {}) =>
    request('/api/wallets/transactions', { query, actorId, ...opts }),
  walletActivity: (query, actorId, opts = {}) =>
    request('/api/wallets/activity', { query, actorId, ...opts }),
  maintenanceLogs: (query, actorId) => request('/api/maintenance', { query, actorId }),
  createMaintenanceLog: (body, actorId) =>
    request('/api/maintenance', { method: 'POST', body, actorId }),
  resolveMaintenanceLog: (id, actorId) =>
    request(`/api/maintenance/${encodeURIComponent(id)}/resolve`, { method: 'PATCH', actorId }),
  disputes: (query, actorId) => request('/api/disputes', { query, actorId }),
  createDispute: (body, actorId) => request('/api/disputes', { method: 'POST', body, actorId }),
  deleteDispute: (id, actorId) =>
    request(`/api/disputes/${encodeURIComponent(id)}`, { method: 'DELETE', actorId }),
  resolveDispute: (id, body, actorId) =>
    request(`/api/disputes/${encodeURIComponent(id)}/resolve`, { method: 'PATCH', body, actorId }),
  certificates: (query, actorId) => request('/api/certificates', { query, actorId }),
  certificateSummary: (query, actorId) => request('/api/certificates/summary', { query, actorId }),
  issueCertificate: (body, actorId) =>
    request('/api/certificates/issue', { method: 'POST', body, actorId }),
  analytics: (kind, query, actorId, opts = {}) => request(`/api/analytics/${kind}`, { query, actorId, ...opts }),
};
