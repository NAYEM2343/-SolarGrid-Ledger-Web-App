import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAuthToken, toList } from './liveApi.js';

const STORAGE_KEY = 'sg_session';

function readStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Number(parsed.actorId) > 0 &&
      (parsed.portal === 'user' || parsed.portal === 'admin')
    ) {
      return {
        actorId: Number(parsed.actorId),
        portal: parsed.portal,
        token: typeof parsed.token === 'string' && parsed.token ? parsed.token : null,
        expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
      };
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
    }
  } catch {
    // Ignore storage errors in restricted browsers/tests.
  }
}

async function fetchAllParticipants() {
  const limit = 100;
  let page = 1;
  let all = [];
  while (page <= 20) {
    const res = await api.participants({ page, limit }, { includeMeta: true });
    const items = toList(res?.data ?? res);
    all = all.concat(items.map((p) => ({ ...p, zoneId: p.zoneId ?? p.zone?.id ?? null })));
    const totalPages = Number(res?.meta?.totalPages ?? 1);
    if (page >= totalPages || items.length < limit) break;
    page += 1;
  }
  return all;
}

export const SessionContext = createContext();
const SessionCtx = SessionContext;
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }) {
  const [initial] = useState(() => {
    const s = readStoredSession();
    if (s?.token) setAuthToken(s.token);
    return s;
  });

  const [health, setHealth] = useState({ status: 'checking', dataSource: 'checking' });
  const [participants, setParticipants] = useState([]);
  const [zones, setZones] = useState([]);
  const [actorId, setActorId] = useState(initial?.actorId ?? null);
  const [portal, setPortal] = useState(initial?.portal ?? null);
  const [token, setToken] = useState(initial?.token ?? null);
  const [sessionParticipant, setSessionParticipant] = useState(null);
  const [capacity, setCapacity] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootError, setBootError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');

  const clearSession = useCallback((notice = '') => {
    setAuthToken(null);
    setToken(null);
    setActorId(null);
    setPortal(null);
    setSessionParticipant(null);
    setCapacity(null);
    writeStoredSession(null);
    if (notice) setSessionNotice(notice);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const [h, zRes] = await Promise.all([
        api.health().catch(() => ({ status: 'offline', dataSource: 'offline' })),
        api.zones(),
      ]);
      setHealth(h || { status: 'ok', dataSource: 'mock' });
      setZones(toList(zRes));
      setBootError('');

      if (token) {
        try {
          const [me, pList] = await Promise.all([
            api.authMe(),
            fetchAllParticipants(),
          ]);
          const meParticipant = me?.participant;
          if (!meParticipant || meParticipant.isActive === false) {
            setParticipants([]);
            clearSession('Your account has been suspended or is no longer active.');
          } else {
            const derivedPortal = meParticipant.role === 'operator' ? 'admin' : 'user';
            setParticipants(pList);
            setSessionParticipant({
              ...meParticipant,
              name: meParticipant.name ?? meParticipant.fullName,
              zoneId: meParticipant.zoneId ?? meParticipant.zone?.id ?? null,
            });
            setActorId(Number(meParticipant.id));
            setPortal(derivedPortal);
          }
        } catch (err) {
          if (err?.status === 401 || err?.status === 403) {
            setParticipants([]);
            clearSession(err.message || 'Your session has expired. Please sign in again.');
          }
        }
      } else if (actorId !== null) {
        clearSession('Please sign in again to start a verified session.');
        setParticipants([]);
      } else {
        setParticipants([]);
      }
    } catch (e) {
      setBootError(e.message);
      setHealth({ status: 'offline', dataSource: 'offline' });
    } finally {
      setAuthReady(true);
    }
  }, [actorId, token, clearSession]);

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

  // Boot once on mount (prevents double-fetch on login & unnecessary fetch on logout).
  useEffect(() => {
    refreshSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (actorId) refreshCapacity(actorId);
    else setCapacity(null);
  }, [authReady, actorId, refreshCapacity]);

  const login = useCallback(
    async (credentials) => {
      const res = await api.login(credentials);
      const nextParticipant = res?.participant;
      const nextToken = res?.token ?? null;
      const nextExpiresAt = res?.expiresAt ?? null;
      const nextPortal = res?.portal || (nextParticipant?.role === 'operator' ? 'admin' : 'user');
      if (!nextParticipant?.id) {
        throw new Error('Login did not return a valid participant account.');
      }
      const nextId = Number(nextParticipant.id);
      setAuthToken(nextToken);
      setToken(nextToken);
      setActorId(nextId);
      setPortal(nextPortal);
      setSessionParticipant({
        ...nextParticipant,
        name: nextParticipant.name ?? nextParticipant.fullName,
        zoneId: nextParticipant.zoneId ?? nextParticipant.zone?.id ?? null,
      });
      setSessionNotice('');
      writeStoredSession({
        actorId: nextId,
        portal: nextPortal,
        token: nextToken,
        expiresAt: nextExpiresAt,
      });

      await Promise.all([
        fetchAllParticipants().then(setParticipants).catch(() => {}),
        api.zones().then((r) => setZones(toList(r))).catch(() => {}),
        refreshCapacity(nextId),
      ]);

      return { participant: nextParticipant, portal: nextPortal };
    },
    [refreshCapacity],
  );

  const logout = useCallback(() => {
    setParticipants([]);
    clearSession('');
  }, [clearSession]);

  const actor =
    (actorId ? participants.find((p) => Number(p.id) === Number(actorId)) : null) ||
    sessionParticipant ||
    null;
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
        token,
        isAuthenticated,
        authReady,
        capacity,
        bootError,
        sessionNotice,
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
