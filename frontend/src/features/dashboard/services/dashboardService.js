import { apiDelete, apiGet } from '../../../services/apiClient.js';

// Each function resolves to { data, meta } exactly as returned by the API.

export function fetchZones({ signal } = {}) {
  return apiGet('/api/zones', { signal });
}

// GET /api/zones/summary: per-zone totals plus overall totals and period.
export function fetchZoneSummary({ zoneId, from, to, status } = {}, { signal } = {}) {
  return apiGet('/api/zones/summary', { params: { zoneId, from, to, status }, signal });
}

// GET /api/readings: newest first, with participant and zone context.
export function fetchReadings(
  { zoneId, from, to, status, page, limit } = {},
  { signal } = {},
) {
  return apiGet('/api/readings', { params: { zoneId, from, to, status, page, limit }, signal });
}

// DELETE /api/readings/:id: deletes an unverified reading (owner or operator only).
export function deleteReading(id, participantId, { signal } = {}) {
  return apiDelete(`/api/readings/${encodeURIComponent(id)}`, {
    headers: participantId ? { 'X-Demo-Participant-Id': String(participantId) } : undefined,
    signal,
  });
}
