import { apiGet, apiPatch, apiPost } from '../../../services/apiClient.js';

// Demonstration identity only (no authentication yet). The server treats the
// named participant as the actor and re-checks every rule itself.
export const DEMO_IDENTITY_HEADER = 'X-Demo-Participant-Id';

const identityHeaders = (actingParticipantId) =>
  actingParticipantId ? { [DEMO_IDENTITY_HEADER]: String(actingParticipantId) } : undefined;

// Each function resolves to { data, meta } exactly as returned by the API.

export function fetchListings(filters = {}, { signal, actingParticipantId } = {}) {
  const { zoneId, status, minKwh, maxKwh, minPrice, maxPrice, q, sort, page, limit } = filters;
  return apiGet('/api/listings', {
    params: { zoneId, status, minKwh, maxKwh, minPrice, maxPrice, q, sort, page, limit },
    headers: identityHeaders(actingParticipantId),
    signal,
  });
}

export function fetchListing(id, { signal, actingParticipantId } = {}) {
  return apiGet(`/api/listings/${encodeURIComponent(id)}`, {
    headers: identityHeaders(actingParticipantId),
    signal,
  });
}

export function fetchParticipants({ signal } = {}) {
  return apiGet('/api/participants', { params: { limit: 100 }, signal });
}

export function fetchListingCapacity(participantId, { signal } = {}) {
  return apiGet(`/api/participants/${encodeURIComponent(participantId)}/listing-capacity`, { signal });
}

// Bodies carry only quantityKwh, pricePerKwh and expiresAt. The seller, zone,
// status and totals are never sent: the server derives them.
export function createListing(body, { actingParticipantId, signal } = {}) {
  return apiPost('/api/listings', body, { headers: identityHeaders(actingParticipantId), signal });
}

export function updateListing(id, body, { actingParticipantId, signal } = {}) {
  return apiPatch(`/api/listings/${encodeURIComponent(id)}`, body, {
    headers: identityHeaders(actingParticipantId),
    signal,
  });
}

export function cancelListing(id, { actingParticipantId, signal } = {}) {
  return apiPatch(`/api/listings/${encodeURIComponent(id)}/cancel`, undefined, {
    headers: identityHeaders(actingParticipantId),
    signal,
  });
}
