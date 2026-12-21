import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { api, money, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import AuroraCanvas from '../../components/motion/AuroraCanvas.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const FALLBACK_CLUSTERS = [
  { id: 'slot-1', name: 'Cluster A', gridStatus: 'online' },
  { id: 'slot-2', name: 'Cluster B', gridStatus: 'online' },
  { id: 'slot-3', name: 'Cluster C', gridStatus: 'degraded' },
];

const CURVE_PATHS = [
  'M 92 64 C 92 114, 214 112, 276 136',
  'M 280 64 C 280 98, 280 108, 280 132',
  'M 468 64 C 468 114, 346 112, 284 136',
];

function getInitials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

function ShieldIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function TopologyPreview({ zones, residentCount, isAdmin }) {
  const still = useReducedMotion();
  const nodes = zones.length ? zones.slice(0, 3) : FALLBACK_CLUSTERS;
  const xs = [92, 280, 468];
  const accent = isAdmin ? '#22d3ee' : '#f59e0b';
  const pulseColors = ['#10b981', accent, '#38bdf8'];

  return (
    <div className={`topo-card ${isAdmin ? 'is-admin' : ''}`}>
      <div className="topo-card__top">
        <span className="topo-card__label">Live Microgrid Ledger Topology</span>
        <span className="topo-card__live">
          <i className="pulse-dot" />
          Synced UTC
        </span>
      </div>

      <svg viewBox="0 0 560 190" className="topo-svg" role="img" aria-label="Animated microgrid cluster topology feeding the central neighborhood ledger bus">
        <defs>
          <linearGradient id="topoHubGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.16" />
          </linearGradient>
          <filter id="topoGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Base curved feeder paths */}
        {CURVE_PATHS.map((d, idx) => (
          <g key={d}>
            <path d={d} fill="none" stroke="rgba(148, 163, 184, 0.24)" strokeWidth="2" strokeLinecap="round" />
            <motion.path
              d={d}
              fill="none"
              stroke={pulseColors[idx]}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="16 84"
              filter="url(#topoGlow)"
              initial={still ? { strokeDashoffset: 0, opacity: 0.45 } : { strokeDashoffset: 100, opacity: 0.9 }}
              animate={still ? { strokeDashoffset: 0, opacity: 0.45 } : { strokeDashoffset: 0, opacity: 0.95 }}
              transition={still ? undefined : { duration: 2.2 + idx * 0.35, repeat: Infinity, ease: 'linear', delay: idx * 0.4 }}
            />
          </g>
        ))}

        {/* Cluster nodes */}
        {nodes.map((node, idx) => {
          const cx = xs[idx] ?? 280;
          const online = (node.gridStatus ?? 'online') === 'online';
          const dotColor = online ? '#10b981' : node.gridStatus === 'degraded' ? '#f59e0b' : '#f43f5e';
          return (
            <g key={node.id ?? idx}>
              <rect
                x={cx - 80}
                y={18}
                width="160"
                height="46"
                rx="11"
                fill="rgba(15, 23, 42, 0.92)"
                stroke={idx === 1 ? accent : 'rgba(255, 255, 255, 0.14)'}
                strokeWidth="1.2"
              />
              <circle cx={cx - 64} cy={41} r="4" fill={dotColor} />
              <text
                x={cx - 52}
                y={38}
                fill="#f8fafc"
                fontSize="11"
                fontWeight="600"
                fontFamily="IBM Plex Sans, sans-serif"
              >
                {String(node.name).length > 20 ? `${String(node.name).slice(0, 19)}…` : node.name}
              </text>
              <text
                x={cx - 52}
                y={52}
                fill="#94a3b8"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {node.gridStatus ?? 'online'}
              </text>
            </g>
          );
        })}

        {/* Central Neighborhood Ledger Bus */}
        <motion.rect
          x="158"
          y="130"
          width="244"
          height="46"
          rx="12"
          fill="url(#topoHubGrad)"
          stroke={accent}
          strokeOpacity="0.65"
          strokeWidth="1.4"
          initial={{ opacity: 0.92 }}
          animate={still ? { opacity: 0.95 } : { opacity: [0.88, 1, 0.88] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        <text
          x="280"
          y="150"
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="IBM Plex Sans, sans-serif"
        >
          Neighborhood Energy Ledger
        </text>
        <text
          x="280"
          y="165"
          textAnchor="middle"
          fill={accent}
          fontSize="9.5"
          fontFamily="IBM Plex Mono, monospace"
        >
          ACID P2P · APPEND-ONLY
        </text>
      </svg>

      <div className="topo-stats">
        <div className="topo-stat">
          <span className="topo-stat__val mono">{zones.length || 3}</span>
          <span className="topo-stat__lbl">Active Zones</span>
        </div>
        <div className="topo-stat">
          <span className="topo-stat__val mono">{residentCount || 9}</span>
          <span className="topo-stat__lbl">Resident Accounts</span>
        </div>
        <div className="topo-stat">
          <span className="topo-stat__val mono">100%</span>
          <span className="topo-stat__lbl">Append-Only Ledger</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { health, zones, isAuthenticated, portal, login, zoneName } = useSession();
  const [tab, setTab] = useState('user');
  const [roleFilter, setRoleFilter] = useState('all');
  const [accounts, setAccounts] = useState({ users: [], admins: [] });
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      navigate(portal === 'admin' ? '/admin/overview' : '/user/dashboard', { replace: true });
    }
  }, [isAuthenticated, portal, navigate]);

  useEffect(() => {
    let active = true;
    api
      .authAccounts()
      .then((res) => {
        if (!active) return;
        setAccounts({
          users: Array.isArray(res?.users) ? res.users : [],
          admins: Array.isArray(res?.admins) ? res.admins : [],
        });
      })
      .catch((e) => {
        if (active) setErr(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = async (credentials) => {
    setBusy(true);
    setErr('');
    try {
      const result = await login(credentials);
      navigate(result.portal === 'admin' ? '/admin/overview' : '/user/dashboard', { replace: true });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return setErr('Enter your account email address.');
    return signIn({ email: email.trim() });
  };

  const isAdmin = tab === 'admin';

  const prosumerCount = useMemo(
    () => accounts.users.filter((u) => u.role === 'prosumer').length,
    [accounts.users],
  );
  const consumerCount = useMemo(
    () => accounts.users.filter((u) => u.role === 'consumer').length,
    [accounts.users],
  );
  const filteredResidents = useMemo(() => {
    if (roleFilter === 'all') return accounts.users;
    return accounts.users.filter((u) => u.role === roleFilter);
  }, [accounts.users, roleFilter]);

  const source =
    health?.dataSource === 'mysql'
      ? 'MySQL Live'
      : health?.dataSource === 'mock'
        ? 'Mock API'
        : health?.dataSource === 'checking'
          ? 'Checking…'
          : 'Offline';
  const statusTone =
    health?.dataSource === 'mysql' ? 'ok' : health?.dataSource === 'mock' ? 'warn' : 'err';

  return (
    <div className={`app-frame login-page ${isAdmin ? 'theme-admin' : 'theme-resident'}`}>
      <AuroraCanvas />
      <main className="container login-split">
        {/* Left Column (~54%) — Product Showcase Hero */}
        <section className="login-hero" aria-label="SolarGrid Ledger overview">
          <div className="brand login-brand">
            <span className="brand-mark" aria-hidden="true">☀</span>
            <div className="login-brand__text">
              <strong>SolarGrid Ledger</strong>
              <span className={`status-chip ${statusTone}`}>
                <i className="pulse-dot" />
                {source}
              </span>
            </div>
          </div>

          <div className="login-headline">
            <h1 className="hero-title">
              <BlurText text="Trade rooftop sunshine" as="span" className="hero-title__line" delay={0.04} />
              <motion.span
                className="hero-title__line hero-gradient-line"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                across your neighborhood.
              </motion.span>
            </h1>
            <p className="login-sub">
              Real-time microgrid telemetry, server-quoted peer-to-peer solar trading, and an
              immutable settlement ledger with strict role-scoped access.
            </p>
          </div>

          <TopologyPreview zones={zones} residentCount={accounts.users.length} isAdmin={isAdmin} />

          <ul className="capability-strip" aria-label="Platform capabilities">
            <li><CheckIcon /> Atomic P2P Settlement</li>
            <li><CheckIcon /> Immutable Audit Trail</li>
            <li><CheckIcon /> Role-Scoped Portals</li>
          </ul>
        </section>

        {/* Right Column (~46%) — Elevated Frosted Auth Card */}
        <section className="login-auth-col" aria-label="Portal sign-in">
          <SpotlightCard
            className={`auth-card ${isAdmin ? 'is-admin' : 'is-resident'}`}
            spotlightColor={isAdmin ? 'rgba(34, 211, 238, 0.16)' : 'rgba(245, 158, 11, 0.18)'}
          >
            <MagneticTabs
              layoutId="login-portal-tab"
              className="seg-tabs--full"
              value={tab}
              onChange={(next) => {
                setTab(next);
                setErr('');
              }}
              items={[
                { value: 'user', label: 'Resident Portal' },
                { value: 'admin', label: 'Admin Console' },
              ]}
            />

            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="auth-label">
                <span>{isAdmin ? 'Operator email address' : 'Resident email address'}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    isAdmin ? 'kamal.sarker@example.test' : 'amina.rahman@example.test'
                  }
                  autoComplete="email"
                  required
                />
              </label>

              <motion.button
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                type="submit"
                className={`auth-submit ${isAdmin ? 'is-admin' : 'is-resident'}`}
                disabled={busy}
              >
                {busy
                  ? 'Signing in…'
                  : isAdmin
                    ? 'Enter Admin Console →'
                    : 'Enter Resident Portal →'}
              </motion.button>
            </form>

            {err && <p className="msg-err auth-err" role="alert">{err}</p>}

            <div className="auth-divider" role="separator">
              <span>Quick 1-click demo access</span>
            </div>

            <AnimatePresence mode="wait">
              {!isAdmin ? (
                <motion.div
                  key="resident-list"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="demo-panel"
                >
                  <div className="role-chips" role="group" aria-label="Filter resident accounts">
                    <button
                      type="button"
                      className={`role-chip ${roleFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setRoleFilter('all')}
                    >
                      All ({accounts.users.length})
                    </button>
                    <button
                      type="button"
                      className={`role-chip ${roleFilter === 'prosumer' ? 'active' : ''}`}
                      onClick={() => setRoleFilter('prosumer')}
                    >
                      Prosumer ({prosumerCount})
                    </button>
                    <button
                      type="button"
                      className={`role-chip ${roleFilter === 'consumer' ? 'active' : ''}`}
                      onClick={() => setRoleFilter('consumer')}
                    >
                      Consumer ({consumerCount})
                    </button>
                  </div>

                  <div className="demo-list" role="list" aria-label="Resident demo accounts">
                    {loading && (
                      <p className="demo-list__empty">Loading demo accounts…</p>
                    )}
                    {!loading && !filteredResidents.length && (
                      <p className="demo-list__empty">No resident accounts match this filter.</p>
                    )}
                    {!loading &&
                      filteredResidents.map((acc) => {
                        const inactive = acc.isActive === false;
                        const isProsumer = acc.role === 'prosumer';
                        const zLabel = zones.length ? zoneName(acc.zoneId) : `Zone #${acc.zoneId}`;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            role="listitem"
                            disabled={busy || inactive}
                            onClick={() => signIn({ participantId: acc.id })}
                            className={`demo-row ${inactive ? 'is-inactive' : ''}`}
                          >
                            <span
                              className={`demo-avatar ${isProsumer ? 'is-prosumer' : 'is-consumer'}`}
                              aria-hidden="true"
                            >
                              {getInitials(acc.fullName)}
                            </span>
                            <span className="demo-row__main">
                              <strong>{acc.fullName}</strong>
                              <small>{zLabel}</small>
                            </span>
                            <span className={`demo-role-pill ${isProsumer ? 'is-prosumer' : 'is-consumer'}`}>
                              {inactive ? 'Suspended' : acc.role}
                            </span>
                            <span className="demo-row__bal mono">
                              {money(num(acc.walletBalance))}
                            </span>
                            <span className="demo-row__arrow" aria-hidden="true">→</span>
                          </button>
                        );
                      })}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="admin-panel"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="admin-access-panel"
                >
                  {loading && (
                    <p className="demo-list__empty">Loading operator accounts…</p>
                  )}
                  {!loading &&
                    accounts.admins.map((acc) => {
                      const inactive = acc.isActive === false;
                      const zLabel = zones.length ? zoneName(acc.zoneId) : `Zone #${acc.zoneId}`;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          disabled={busy || inactive}
                          onClick={() => signIn({ participantId: acc.id })}
                          className={`operator-card ${inactive ? 'is-inactive' : ''}`}
                        >
                          <div className="operator-card__top">
                            <span className="operator-shield">
                              <ShieldIcon />
                              GRID OPERATOR
                            </span>
                            <span className="demo-row__arrow" aria-hidden="true">→</span>
                          </div>
                          <div className="operator-card__body">
                            <span className="demo-avatar is-operator" aria-hidden="true">
                              {getInitials(acc.fullName)}
                            </span>
                            <span className="demo-row__main">
                              <strong>{acc.fullName}</strong>
                              <small className="mono">{acc.email}</small>
                            </span>
                          </div>
                          <span className="operator-card__zone">{zLabel}</span>
                        </button>
                      );
                    })}

                  <ul className="admin-priv-list" aria-label="Operator privileges">
                    <li><CheckIcon /> Verify Readings</li>
                    <li><CheckIcon /> Toggle Zone Status</li>
                    <li><CheckIcon /> Post Append-Only Reversals</li>
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </SpotlightCard>
        </section>
      </main>
    </div>
  );
}
