import { ApiError, apiGet } from './apiClient.js';

export class AnalyticsApiError extends ApiError {
  constructor(message, { code = 'REQUEST_FAILED', status = 0, details = [] } = {}) {
    super({ status, code, message, details });
    this.name = 'AnalyticsApiError';
  }
}

async function getReport(path, params = {}, { signal } = {}) {
  try {
    return await apiGet(`/api/analytics/${path}`, { params, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    if (err instanceof ApiError) {
      throw new AnalyticsApiError(err.message, {
        code: err.code,
        status: err.status,
        details: err.details,
      });
    }
    throw new AnalyticsApiError(err?.message ?? 'Analytics request failed.');
  }
}

export const fetchEnergy = (p, o) => getReport('energy', p, o);
export const fetchTrades = (p, o) => getReport('trades', p, o);
export const fetchActivity = (p, o) => getReport('activity', p, o);
export const fetchZoneComparison = (p, o) => getReport('zones', p, o);
export const fetchParticipantSummary = (p, o) => getReport('participants', p, o);
