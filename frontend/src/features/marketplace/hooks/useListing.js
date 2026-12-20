import { useCallback, useEffect, useState } from 'react';
import { fetchListing } from '../services/marketplaceService.js';

// Loads one listing, including the server's actions { canEdit, canCancel } for
// the acting demo participant.
export function useListing(id, actingParticipantId) {
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({ status: 'loading', listing: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, status: 'loading', error: null }));
    fetchListing(id, { signal: controller.signal, actingParticipantId })
      .then(({ data }) => setState({ status: 'success', listing: data, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ status: 'error', listing: null, error });
      });
    return () => controller.abort();
  }, [id, actingParticipantId, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  return { ...state, reload };
}
