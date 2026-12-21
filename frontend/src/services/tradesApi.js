import { API_BASE_URL, ApiError } from './apiClient.js';

/**
 * Trades & ledger API client using the unified { success: true, data, meta } envelope.
 * Reuses the shared API_BASE_URL and ApiError from apiClient.js.
 */

let actorIdProvider = () => null;
export const setTradesActorProvider = (fn) => {
  actorIdProvider = fn;
};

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

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok || json?.success === false) {
    throw new ApiError({
      status: res.status,
      code: json?.error?.code ?? 'HTTP_ERROR',
      message: json?.error?.message ?? `Request failed (${res.status})`,
      details: json?.error?.details ?? [],
    });
  }

  const replayedHeader = res.headers?.get?.('Idempotency-Replayed') === 'true';
  return { payload: json, replayedHeader };
}

// Only listingId + quantityKwh are ever sent. Totals and identities are derived server-side.
export const quoteTrade = async (listingId, quantityKwh) => {
  const { payload } = await request('/api/trades/quote', {
    method: 'POST',
    body: { listingId: String(listingId), quantityKwh },
  });
  return payload.data;
};

export const executeTrade = async (listingId, quantityKwh, idempotencyKey) => {
  const { payload, replayedHeader } = await request('/api/trades', {
    method: 'POST',
    body: { listingId: String(listingId), quantityKwh },
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return {
    trade: payload.data.trade,
    replayed: Boolean(payload.data.replayed || payload.meta?.replayed || replayedHeader),
  };
};

export const fetchLedger = async ({ limit = 25, offset = 0 } = {}) => {
  const { payload } = await request(`/api/ledger?limit=${limit}&offset=${offset}`);
  return {
    entries: payload.data.entries,
    summary: payload.data.summary,
    total: payload.meta?.total ?? payload.data.entries.length,
    limit: payload.meta?.limit ?? limit,
    offset: payload.meta?.offset ?? offset,
  };
};

export const fetchTrades = async ({ role = 'all', limit = 25, offset = 0 } = {}) => {
  const { payload } = await request(`/api/trades?role=${role}&limit=${limit}&offset=${offset}`);
  return {
    trades: payload.data,
    limit: payload.meta?.limit ?? limit,
    offset: payload.meta?.offset ?? offset,
  };
};

export const reverseLedgerEntry = async (entryId, reason) => {
  const { payload } = await request(`/api/ledger/${encodeURIComponent(entryId)}/reverse`, {
    method: 'POST',
    body: { reason },
  });
  return payload.data;
};

export const verifyReading = async (readingId) => {
  const { payload } = await request(`/api/readings/${encodeURIComponent(readingId)}/verify`, {
    method: 'PATCH',
  });
  return payload.data;
};

export const submitReading = async (reading) => {
  const { payload } = await request('/api/readings', {
    method: 'POST',
    body: reading,
  });
  return payload.data;
};
