import { useEffect, useState } from 'react';
import { fetchZones } from '../services/dashboardService.js';

// Loads the zone list once, for the zone filter. A failure here is not fatal:
// the dashboard still works, the filter just cannot list zone names.
export function useZones() {
  const [state, setState] = useState({ status: 'loading', zones: [], error: null });

  useEffect(() => {
    const controller = new AbortController();
    fetchZones({ signal: controller.signal })
      .then(({ data }) => setState({ status: 'success', zones: data, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', zones: [], error });
      });
    return () => controller.abort();
  }, []);

  return state;
}
