import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setTradesActorProvider } from '../../../services/tradesApi.js';
import { fetchParticipants } from '../services/marketplaceService.js';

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
  const [reloadCount, setReloadCount] = useState(0);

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

  const setActingParticipantId = useCallback((value) => {
    const next = value ? String(value) : '';
    writeStored(next);
    setActing(next);
  }, []);

  useEffect(() => {
    setTradesActorProvider(() => actingParticipantId || null);
  }, [actingParticipantId]);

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
      actingParticipant:
        directory.participants.find((p) => String(p.id) === actingParticipantId) ?? null,
      setActingParticipantId,
      participants: directory.participants,
      participantsStatus: directory.status,
      participantsError: directory.error,
      reloadParticipants: () => setReloadCount((count) => count + 1),
    }),
    [actingParticipantId, directory, setActingParticipantId],
  );

  return <DemoIdentityContext.Provider value={value}>{children}</DemoIdentityContext.Provider>;
}

export function useDemoIdentity() {
  const context = useContext(DemoIdentityContext);
  if (!context) throw new Error('useDemoIdentity must be used inside <DemoIdentityProvider>.');
  return context;
}
