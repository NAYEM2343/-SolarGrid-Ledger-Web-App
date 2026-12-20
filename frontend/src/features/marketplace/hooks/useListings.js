import { useCallback, useEffect, useState } from 'react';
import { fetchListings } from '../services/marketplaceService.js';

export const LISTINGS_PAGE_SIZE = 10;

// status: 'loading' | 'success' | 'error'. Refetches when the filters or the
// demo participant change (the server's per-listing action flags depend on it).
export function useListings(filters, actingParticipantId, enabled = true) {
  const { zoneId, status: listingStatus, minKwh, maxKwh, minPrice, maxPrice, q, sort, page } = filters;
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({ status: 'loading', listings: null, meta: null, error: null });

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setState({ status: 'loading', listings: null, meta: null, error: null });

    fetchListings(
      { zoneId, status: listingStatus, minKwh, maxKwh, minPrice, maxPrice, q, sort, page, limit: LISTINGS_PAGE_SIZE },
      { signal: controller.signal, actingParticipantId },
    )
      .then(({ data, meta }) => setState({ status: 'success', listings: data, meta, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', listings: null, meta: null, error });
      });

    return () => controller.abort();
  }, [zoneId, listingStatus, minKwh, maxKwh, minPrice, maxPrice, q, sort, page, actingParticipantId, enabled, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  return { ...state, reload };
}
