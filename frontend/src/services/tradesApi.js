import { API_BASE_URL, ApiError } from './apiClient.js';

/**
 * Trades/ledger API client.
 * Reuses the shared API_BASE_URL and ApiError from apiClient.js while keeping
 * the Task 08 trades/ledger response shapes compatible with existing screens.
 */

let actorIdProvider = () => null;
export const setTradesActorProvider = (fn) => { actorIdProvider = fn; };

async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const actorId = actorIdProvider();
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(actorId ? { 'X-Demo-Participant-Id': String(actorId) } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the SolarGrid API. Check that the backend is running, then try again.',
    });
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok || data?.success === false) {
    throw new ApiError({
      status: res.status,
      code: data?.error?.code ?? 'HTTP_ERROR',
      message: data?.error?.message ?? `Request failed (${res.status})`,
      details: data?.error?.details ?? [],
    });
  }
  return data;
}

// Only listingId + quantityKwh are ever sent. Totals and identities are never sent.
export const quoteTrade = (listingId, quantityKwh) => request('/api/trades/quote', { method: 'POST', body: { listingId: String(listingId), quantityKwh } }).then((d) => d.quote);
export const executeTrade = (listingId, quantityKwh, idempotencyKey) =>
  request('/api/trades', { method: 'POST', body: { listingId: String(listingId), quantityKwh }, headers: { 'Idempotency-Key': idempotencyKey } });
export const fetchLedger = ({ limit = 25, offset = 0 } = {}) => request(`/api/ledger?limit=${limit}&offset=${offset}`);
export const fetchTrades = ({ role = 'all', limit = 25, offset = 0 } = {}) => request(`/api/trades?role=${role}&limit=${limit}&offset=${offset}`);
