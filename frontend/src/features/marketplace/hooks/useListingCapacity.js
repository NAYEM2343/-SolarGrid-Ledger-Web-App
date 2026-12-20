import { useCallback, useEffect, useState } from 'react';
import { fetchListingCapacity } from '../services/marketplaceService.js';

// How much the participant may still offer, as computed by the server.
export function useListingCapacity(participantId) {
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({ status: 'loading', capacity: null, error: null });

  useEffect(() => {
    if (!participantId) return undefined;
    const controller = new AbortController();
    setState({ status: 'loading', capacity: null, error: null });
    fetchListingCapacity(participantId, { signal: controller.signal })
      .then(({ data }) => setState({ status: 'success', capacity: data, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', capacity: null, error });
      });
    return () => controller.abort();
  }, [participantId, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  return { ...state, reload };
}
