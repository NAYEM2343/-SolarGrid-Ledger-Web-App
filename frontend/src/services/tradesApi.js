/**
 * Trades/ledger API client.
 * INTEGRATION: if the repo already has an API helper that adds the X-Demo-Participant-Id header,
 * replace `request` below with it. The component code only depends on the function names here.
 */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(
  /\/+$/,
  '',
);

let actorIdProvider = () => null;
export const setTradesActorProvider = (fn) => { actorIdProvider = fn; };

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const actorId = actorIdProvider();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { ...(actorId ? { 'X-Demo-Participant-Id': actorId } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.code = data?.error?.code;
    err.status = res.status;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

// Only listingId + quantityKwh are ever sent. Totals and identities are never sent.
export const quoteTrade = (listingId, quantityKwh) => request('/api/trades/quote', { method: 'POST', body: { listingId: String(listingId), quantityKwh } }).then((d) => d.quote);
export const executeTrade = (listingId, quantityKwh, idempotencyKey) =>
  request('/api/trades', { method: 'POST', body: { listingId: String(listingId), quantityKwh }, headers: { 'Idempotency-Key': idempotencyKey } });
export const fetchLedger = ({ limit = 25, offset = 0 } = {}) => request(`/api/ledger?limit=${limit}&offset=${offset}`);
export const fetchTrades = ({ role = 'all', limit = 25, offset = 0 } = {}) => request(`/api/trades?role=${role}&limit=${limit}&offset=${offset}`);
