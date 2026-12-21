import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setTradesActorProvider } from '../../../services/tradesApi.js';
import { fetchListingCapacity, fetchParticipants } from '../services/marketplaceService.js';

// DEMONSTRATION ONLY. There is no sign-in. This context remembers which
// participant the person is pretending to be so it can be sent to the API as
// X-Demo-Participant-Id. It grants nothing by itself: the server decides what
// that participant may do, and the UI only displays the server's answers.

const STORAGE_KEY = 'solargrid.demoParticipantId';
const DemoIdentityContext = createContext(null);

function readStored() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStored(value) {
  try {
    if (value) window.sessionStorage.setItem(STORAGE_KEY, value);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts until reload.
  }
}

export function DemoIdentityProvider({ children }) {
  const [actingParticipantId, setActing] = useState(readStored);
  const [directory, setDirectory] = useState({ status: 'loading', participants: [], error: null });
  const [capacity, setCapacity] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  // Keep synchronous provider updated immediately so child effects on mount
  // (e.g. LedgerPage) send X-Demo-Participant-Id on their first request!
  setTradesActorProvider(() => actingParticipantId || null);

  useEffect(() => {
    const controller = new AbortController();
    setDirectory((previous) => ({ ...previous, status: 'loading', error: null }));
    fetchParticipants({ signal: controller.signal })
      .then(({ data }) => setDirectory({ status: 'success', participants: data, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setDirectory({ status: 'error', participants: [], error });
      });
    return () => controller.abort();
  }, [reloadCount]);

  const actingParticipant = useMemo(
    () => directory.participants.find((p) => String(p.id) === actingParticipantId) ?? null,
    [directory.participants, actingParticipantId],
  );

  // Fetch live available surplus for active prosumer.
  useEffect(() => {
    if (!actingParticipant || actingParticipant.role !== 'prosumer') {
      setCapacity(null);
      return undefined;
    }
    const controller = new AbortController();
    fetchListingCapacity(actingParticipant.id, { signal: controller.signal })
      .then(({ data }) => setCapacity(data))
      .catch(() => {
        if (!controller.signal.aborted) setCapacity(null);
      });
    return () => controller.abort();
  }, [actingParticipant?.id, actingParticipant?.role, reloadCount]);

  const setActingParticipantId = useCallback((value) => {
    const next = value ? String(value) : '';
    writeStored(next);
    setTradesActorProvider(() => next || null);
    setActing(next);
  }, []);

  const refreshActorMetrics = useCallback(() => {
    setReloadCount((count) => count + 1);
  }, []);

  // A remembered id that the server no longer lists would only produce
  // "unknown participant" errors, so drop it.
  useEffect(() => {
    if (
      directory.status === 'success' &&
      actingParticipantId &&
      !directory.participants.some((p) => String(p.id) === actingParticipantId)
    ) {
      setActingParticipantId('');
    }
  }, [directory, actingParticipantId, setActingParticipantId]);

  const value = useMemo(
    () => ({
      actingParticipantId,
      actingParticipant,
      availableSurplusKwh: capacity?.availableKwh ?? null,
      verifiedSurplusKwh: capacity?.verifiedSurplusKwh ?? null,
      setActingParticipantId,
      refreshActorMetrics,
      participants: directory.participants,
      participantsStatus: directory.status,
      participantsError: directory.error,
      reloadParticipants: refreshActorMetrics,
    }),
    [actingParticipantId, actingParticipant, capacity, directory, setActingParticipantId, refreshActorMetrics],
  );

  return <DemoIdentityContext.Provider value={value}>{children}</DemoIdentityContext.Provider>;
}

export function useDemoIdentity() {
  const context = useContext(DemoIdentityContext);
  if (!context) throw new Error('useDemoIdentity must be used inside <DemoIdentityProvider>.');
  return context;
}
