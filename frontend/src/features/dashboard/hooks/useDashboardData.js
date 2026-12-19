import { useCallback, useEffect, useState } from 'react';
import { fetchReadings, fetchZoneSummary } from '../services/dashboardService.js';

export const RECENT_READINGS_LIMIT = 10;

// Fetches the zone summary (totals) and the most recent readings together for
// the given filters. status: 'loading' | 'success' | 'error'.
// Pass enabled = false to skip fetching (for example, while the filters are
// invalid); an in-flight request is cancelled when the filters change.
export function useDashboardData(filters, enabled = true) {
  const { zoneId, from, to, status: verification } = filters;
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({
    status: 'loading',
    summary: null,
    readings: null,
    error: null,
  });

  useEffect(() => {
    if (!enabled) return undefined;

    const controller = new AbortController();
    const options = { signal: controller.signal };
    setState({ status: 'loading', summary: null, readings: null, error: null });

    Promise.all([
      fetchZoneSummary({ zoneId, from, to, status: verification }, options),
      fetchReadings(
        { zoneId, from, to, status: verification, page: 1, limit: RECENT_READINGS_LIMIT },
        options,
      ),
    ])
      .then(([summary, readings]) => {
        setState({ status: 'success', summary, readings, error: null });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', summary: null, readings: null, error });
      });

    return () => controller.abort();
  }, [zoneId, from, to, verification, enabled, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);

  return { ...state, reload };
}
