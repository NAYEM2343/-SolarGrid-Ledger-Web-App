const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

// Bangladesh taka (BDT — fictional demo money, not real currency).
export const CURRENCY_CODE = 'BDT';
export const CURRENCY_SYMBOL = '৳';
export const CURRENCY_LABEL = 'BDT (demo money)';
export const CREDITS_UNIT = CURRENCY_SYMBOL;
export const TIME_ZONE = 'Asia/Dhaka';
export const TIME_ZONE_LABEL = 'Dhaka time';
export const DEFAULT_MIN_PRICE_PER_KWH = 4.63;
export const DEFAULT_MAX_PRICE_PER_KWH = 17.35;
// Bangladesh grid CO2 emission factor (demo assumption: kg CO2 per kWh).
export const CO2_FACTOR_KG_PER_KWH = 0.62;
export const BD_SIMULATION_DISCLAIMER =
  'Peer-to-peer energy trading in this app is a course simulation, not an approved Bangladesh utility service.';

const TAKA_NUMBER_FORMAT = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const DHAKA_DT_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DHAKA_DT_SEC_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Formats demo money in Bangladesh taka: 123456.78 -> "৳1,23,456.78", -93.66 -> "-৳93.66". */
export function formatTaka(n) {
  const value = Number(n);
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${CURRENCY_SYMBOL}${TAKA_NUMBER_FORMAT.format(Math.abs(safe))}`;
}

export const credits = formatTaka;
export const money = formatTaka;
export const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);

function formatDhakaParts(formatter, date) {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  const time = parts.second !== undefined ? `${hour}:${parts.minute}:${parts.second}` : `${hour}:${parts.minute}`;
  return `${parts.year}-${parts.month}-${parts.day} ${time}`;
}

export function nowDhakaInput(now = new Date()) {
  const [datePart, timePart] = formatDhakaParts(DHAKA_DT_FORMAT, now).split(' ');
  return `${datePart}T${timePart}`;
}

// Legacy alias kept for compatibility.
export const nowUtcInput = nowDhakaInput;

let activeAuthToken = null;
export function setAuthToken(token) {
  activeAuthToken = typeof token === 'string' && token.trim() ? token.trim() : null;
}
export function getAuthToken() {
  return activeAuthToken;
}

export function isoToDhakaInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return nowDhakaInput(d);
}

/** Converts a datetime-local string entered in Dhaka time (+06:00) to a UTC ISO string. */
export function dhakaInputToUtcIso(localValue) {
  if (!localValue) return '';
  const s = String(localValue).trim();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) return new Date(s).toISOString();
  const normalized = s.length === 16 ? `${s}:00.000+06:00` : `${s}+06:00`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

export const makeKey = (p = 'trade') => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export function formatDhakaDateTime(value, withSeconds = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const text = formatDhakaParts(withSeconds ? DHAKA_DT_SEC_FORMAT : DHAKA_DT_FORMAT, date);
  return `${text} ${TIME_ZONE_LABEL}`;
}

// Keep alias so any unmigrated caller still renders Dhaka time cleanly.
export const formatUtcDateTime = formatDhakaDateTime;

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
  if (src === 'mock') return { label: 'Simulated (Mock)', tone: 'warn' };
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
  if (activeAuthToken) {
    headers.Authorization = `Bearer ${activeAuthToken}`;
  } else if (actorId) {
    headers['X-Demo-Participant-Id'] = String(actorId);
  }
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
  authMe: () => request('/api/auth/me'),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  adminOverview: (actorId) => request('/api/admin/overview', { actorId }),
  zones: () => request('/api/zones'),
  zoneInterconnections: () => request('/api/zones/interconnections'),
  zoneEnergyBalance: (id, query) => request(`/api/zones/${encodeURIComponent(id)}/energy-balance`, { query }),
  zoneSummary: (query) => request('/api/zones/summary', { query }),
  updateZoneStatus: (id, gridStatus, actorId) =>
    request(`/api/zones/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { gridStatus }, actorId }),
  participants: (query) => request('/api/participants', { query }),
  createParticipant: (body, actorId) =>
    request('/api/participants', { method: 'POST', body, actorId }),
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
