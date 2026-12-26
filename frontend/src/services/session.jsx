import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, toList } from './liveApi.js';

const STORAGE_KEY = 'sg_session';

function readStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Number(parsed.actorId) > 0 && (parsed.portal === 'user' || parsed.portal === 'admin')) {
      return { actorId: Number(parsed.actorId), portal: parsed.portal };
    }
  } catch {
    // Ignore storage errors or invalid JSON.
  }
  return null;
}

function writeStoredSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('sg_actor_id');
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      localStorage.setItem('sg_actor_id', String(session.actorId));
    }
  } catch {
    // Ignore storage errors in restricted browsers/tests.
  }
}

export const SessionContext = createContext();
const SessionCtx = SessionContext;
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }) {
  const [stored] = useState(() => readStoredSession());
  const [health, setHealth] = useState({ status: 'checking', dataSource: 'checking' });
  const [participants, setParticipants] = useState([]);
  const [zones, setZones] = useState([]);
  const [actorId, setActorId] = useState(stored?.actorId ?? null);
  const [portal, setPortal] = useState(stored?.portal ?? null);
  const [capacity, setCapacity] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootError, setBootError] = useState('');

  const refreshSession = useCallback(async () => {
    try {
      const [h, pRes, zRes] = await Promise.all([
        api.health().catch(() => ({ status: 'offline', dataSource: 'offline' })),
        api.participants({ limit: 100 }),
        api.zones(),
      ]);
      const pList = toList(pRes).map((p) => ({
        ...p,
        zoneId: p.zoneId ?? p.zone?.id ?? null,
      }));
      setHealth(h || { status: 'ok', dataSource: 'mock' });
      setParticipants(pList);
      setZones(toList(zRes));
      setBootError('');

      if (actorId !== null) {
        const match = pList.find((p) => Number(p.id) === Number(actorId));
        if (!match || match.isActive === false) {
          setActorId(null);
          setPortal(null);
          setCapacity(null);
          writeStoredSession(null);
        } else {
          const derivedPortal = match.role === 'operator' ? 'admin' : 'user';
          if (derivedPortal !== portal) {
            setPortal(derivedPortal);
            writeStoredSession({ actorId: Number(match.id), portal: derivedPortal });
          }
        }
      }
    } catch (e) {
      setBootError(e.message);
      setHealth({ status: 'offline', dataSource: 'offline' });
    } finally {
      setAuthReady(true);
    }
  }, [actorId, portal]);

  const refreshCapacity = useCallback(
    async (id = actorId) => {
      if (!id) {
        setCapacity(null);
        return;
      }
      try {
        setCapacity(await api.capacity(id));
      } catch {
        setCapacity(null);
      }
    },
    [actorId],
  );

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!authReady) return;
    if (actorId) refreshCapacity(actorId);
    else setCapacity(null);
  }, [authReady, actorId, refreshCapacity]);

  const login = useCallback(
    async (credentials) => {
      const res = await api.login(credentials);
      const nextParticipant = res?.participant;
      const nextPortal = res?.portal || (nextParticipant?.role === 'operator' ? 'admin' : 'user');
      if (!nextParticipant?.id) {
        throw new Error('Login did not return a valid participant account.');
      }
      const nextId = Number(nextParticipant.id);
      setActorId(nextId);
      setPortal(nextPortal);
      writeStoredSession({ actorId: nextId, portal: nextPortal });

      // Refresh directory & capacity immediately so top bar balances and zones stay fresh.
      await Promise.all([
        api.participants({ limit: 100 })
          .then((r) => setParticipants(toList(r).map((p) => ({ ...p, zoneId: p.zoneId ?? p.zone?.id ?? null }))))
          .catch(() => {}),
        api.zones().then((r) => setZones(toList(r))).catch(() => {}),
        refreshCapacity(nextId),
      ]);

      return { participant: nextParticipant, portal: nextPortal };
    },
    [refreshCapacity],
  );

  const logout = useCallback(() => {
    setActorId(null);
    setPortal(null);
    setCapacity(null);
    writeStoredSession(null);
  }, []);

  const actor = actorId ? participants.find((p) => Number(p.id) === Number(actorId)) || null : null;
  const isAuthenticated = Boolean(actor && portal && actor.isActive !== false);
  const zoneName = (id) => {
    if (id === null || id === undefined || id === '') return 'Unknown zone';
    return zones.find((z) => Number(z.id) === Number(id))?.name || `Zone #${id}`;
  };

  return (
    <SessionCtx.Provider
      value={{
        health,
        participants,
        zones,
        actorId,
        setActorId,
        actor,
        portal,
        isAuthenticated,
        authReady,
        capacity,
        bootError,
        login,
        logout,
        refreshSession,
        refreshCapacity,
        zoneName,
      }}
    >
      {children}
    </SessionCtx.Provider>
  );
}
