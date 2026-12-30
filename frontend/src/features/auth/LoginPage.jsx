import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { BD_SIMULATION_DISCLAIMER, api, credits, formatHealthStatus, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ShieldCheckIcon,
  SunIcon,
} from '../../components/common/AppIcons.jsx';
import ThemeSwitch from '../../components/common/ThemeSwitch.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

function getInitials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

function TopologyPreview({ zones, residentCount, isAdmin }) {
  const still = useReducedMotion();
  const nodes = zones;
  const accent = isAdmin ? 'var(--cyan)' : 'var(--amber)';
  const count = nodes.length;
  const viewW = 560;
  const busY = 132;
  const slot = count > 0 ? (viewW - 60) / count : 0;

  return (
    <div className={`topo-card ${isAdmin ? 'is-admin' : ''}`}>
      <div className="topo-card__top">
        <span className="topo-card__label">Microgrid Ledger Topology</span>
        <span className="topo-card__live">
          <i className="pulse-dot" />
          Dhaka time synced
        </span>
      </div>

      {count > 0 ? (
        <div className="topo-svg-scroll">
        <svg
          viewBox="0 0 560 198"
          className="topo-svg"
          role="img"
          aria-label="Microgrid zone clusters feeding the central append-only ledger bus"
        >
          {nodes.map((node, idx) => {
            const cx = 30 + slot * (idx + 0.5);
            const pathD = `M ${cx} 64 C ${cx} 102, 280 100, 280 ${busY}`;
            const status = node.gridStatus ?? 'online';
            const dotColor = status === 'online' ? 'var(--emerald)' : status === 'degraded' ? 'var(--amber)' : 'var(--rose)';
            const boxW = Math.min(160, Math.max(100, slot - 16));
            const label = String(node.name);
            const clipped = label.length > 18 ? `${label.slice(0, 17)}…` : label;

            return (
              <g key={node.id}>
                <path d={pathD} fill="none" stroke="color-mix(in srgb, var(--text) 24%, transparent)" strokeWidth="2" strokeLinecap="round" />
                {status !== 'offline' && (
                  <motion.path
                    d={pathD}
                    fill="none"
                    stroke={dotColor}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeDasharray={status === 'degraded' ? '6 10' : '16 84'}
                    initial={still ? { strokeDashoffset: 0, opacity: 0.55 } : { strokeDashoffset: 100, opacity: 0.85 }}
                    animate={still ? { strokeDashoffset: 0, opacity: 0.55 } : { strokeDashoffset: 0, opacity: 0.9 }}
                    transition={
                      still
                        ? undefined
                        : { duration: status === 'degraded' ? 3.8 : 2.5 + idx * 0.3, repeat: Infinity, ease: 'linear' }
                    }
                  />
                )}
                <rect
                  x={cx - boxW / 2}
                  y={18}
                  width={boxW}
                  height="46"
                  rx="10"
                  fill="var(--surface-inset)"
                  stroke={status === 'degraded' ? 'color-mix(in srgb, var(--amber) 50%, transparent)' : 'color-mix(in srgb, var(--text) 22%, transparent)'}
                  strokeWidth="1.2"
                />
                <circle cx={cx - boxW / 2 + 14} cy={41} r="4" fill={dotColor} />
                <text
                  x={cx - boxW / 2 + 25}
                  y={36}
                  fill="var(--text)"
                  fontSize="13.5"
                  fontWeight="600"
                >
                  {clipped}
                </text>
                <text
                  x={cx - boxW / 2 + 25}
                  y={54}
                  fill="var(--muted)"
                  fontSize="13"
                >
                  {status}
                </text>
              </g>
            );
          })}

          <rect
            x="130"
            y="130"
            width="300"
            height="54"
            rx="11"
            fill="var(--surface-inset)"
            stroke={accent}
            strokeOpacity="0.62"
            strokeWidth="1.4"
          />
          <text
            x="280"
            y="153"
            textAnchor="middle"
            fill="var(--text)"
            fontSize="14"
            fontWeight="600"
          >
            Neighborhood Energy Ledger
          </text>
          <text
            x="280"
            y="173"
            textAnchor="middle"
            fill={accent}
            fontSize="13"
          >
            Atomic P2P · Append-only
          </text>
        </svg>
        </div>
      ) : (
        <div className="loading-bar">Loading live microgrid zones…</div>
      )}

      <div className="topo-stats">
        <div className="topo-stat">
          <span className="topo-stat__val mono">{zones.length}</span>
          <span className="topo-stat__lbl">Configured Zones</span>
        </div>
        <div className="topo-stat">
          <span className="topo-stat__val mono">{residentCount}</span>
          <span className="topo-stat__lbl">Resident Accounts</span>
        </div>
        <div className="topo-stat">
          <span className="topo-stat__val mono">Append-only</span>
          <span className="topo-stat__lbl">Audit Ledger</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { health, zones, isAuthenticated, portal, login, bootError, sessionNotice, zoneName } = useSession();
  const [tab, setTab] = useState('user');
  const [roleFilter, setRoleFilter] = useState('all');
  const [accounts, setAccounts] = useState({ users: [], admins: [] });
  const [demoEnabled, setDemoEnabled] = useState(true);
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loginMethod, setLoginMethod] = useState('email');
  const [identifier, setIdentifier] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { label: source, tone: statusTone } = formatHealthStatus(health);

  const destinationFor = (nextPortal) => {
    const from = location.state?.from;
    if (typeof from === 'string') {
      if (nextPortal === 'admin' && from.startsWith('/admin/')) return from;
      if (nextPortal === 'user' && from.startsWith('/user/')) return from;
    }
    return nextPortal === 'admin' ? '/admin/overview' : '/user/dashboard';
  };

  useEffect(() => {
    if (isAuthenticated) {
      navigate(destinationFor(portal), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, portal, navigate]);

  useEffect(() => {
    let active = true;
    api
      .authAccounts()
      .then((res) => {
        if (!active) return;
        const users = Array.isArray(res?.users) ? res.users : [];
        const admins = Array.isArray(res?.admins) ? res.admins : [];
        setAccounts({ users, admins });
        setDemoEnabled(res?.demoMode !== false && (users.length > 0 || admins.length > 0));
      })
      .catch((e) => {
        if (!active) return;
        if (e?.status === 403 || e?.code === 'DEMO_MODE_DISABLED' || e?.code === 'FORBIDDEN') {
          setDemoEnabled(false);
        } else {
          setErr(e.message);
        }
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
      navigate(destinationFor(result.portal), { replace: true });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const rawId = identifier.trim();
    const rawCode = accessCode.trim().toUpperCase();

    if (loginMethod === 'email') {
      if (!rawId) return setErr('Enter your email or Gmail address.');
    } else if (!/^[1-9]\d*$/.test(rawId)) {
      return setErr('Enter a valid numeric User ID (e.g. 1).');
    }

    if (!rawCode) {
      return setErr('Enter your unique access code (e.g. SG-XXXXXX).');
    }

    return signIn(
      loginMethod === 'email'
        ? { email: rawId, accessCode: rawCode }
        : { participantId: Number(rawId), accessCode: rawCode },
    );
  };

  const isAdmin = tab === 'admin';

  const primaryDemoUser = useMemo(
    () => accounts.users.find((u) => u.isActive !== false && u.role === 'prosumer')
      ?? accounts.users.find((u) => u.isActive !== false)
      ?? accounts.users[0]
      ?? null,
    [accounts.users],
  );
  const primaryDemoAdmin = useMemo(
    () => accounts.admins.find((a) => a.isActive !== false) ?? accounts.admins[0] ?? null,
    [accounts.admins],
  );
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

  return (
    <div className={`app-frame login-page ${isAdmin ? 'theme-admin' : 'theme-resident'}`}>
      <main className="container login-split">
        <ThemeSwitch />
        <section className="login-hero" aria-label="SolarGrid Ledger overview">
          <div className="brand login-brand">
            <span className={`brand-mark ${isAdmin ? 'admin-mark' : ''}`} aria-hidden="true">
              {isAdmin ? <BoltIcon size={19} /> : <SunIcon size={19} />}
            </span>
            <div className="login-brand__text">
              <strong>SolarGrid Ledger</strong>
              {source && (
                <span className={`status-chip ${statusTone}`}>
                  <i className="pulse-dot" />
                  {source}
                </span>
              )}
            </div>
          </div>

          <div className="login-headline">
            <h1 className="hero-title">
              <BlurText text="Trade rooftop sunshine" as="span" className="hero-title__line" delay={0.04} />
              <motion.span
                className="hero-title__line"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
              >
                across your neighborhood.
              </motion.span>
            </h1>
            <p className="login-sub">
              Microgrid telemetry tracking, server-quoted peer-to-peer solar trading in Bangladesh taka (৳, demo money),
              and an append-only settlement ledger with strict role-scoped portals. {BD_SIMULATION_DISCLAIMER}
            </p>
          </div>

          <TopologyPreview zones={zones} residentCount={accounts.users.length} isAdmin={isAdmin} />

          <ul className="capability-strip" aria-label="Platform capabilities">
            <li><CheckIcon size={14} /> Atomic P2P Settlement</li>
            <li><CheckIcon size={14} /> Immutable Audit Trail</li>
            <li><CheckIcon size={14} /> Role-Scoped Portals</li>
          </ul>
        </section>

        <section className="login-auth-col" aria-label="Portal sign-in">
          <SpotlightCard
            className={`auth-card ${isAdmin ? 'is-admin' : 'is-resident'}`}
            spotlightColor={isAdmin ? 'color-mix(in srgb, var(--cyan) 12%, transparent)' : 'color-mix(in srgb, var(--amber) 12%, transparent)'}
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

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="login-method-toggle" role="group" aria-label="Sign-in identifier type">
                {[
                  ['email', 'Email / Gmail'],
                  ['id', 'User ID'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`role-chip ${loginMethod === value ? 'active' : ''}`}
                    aria-pressed={loginMethod === value}
                    onClick={() => {
                      setLoginMethod(value);
                      setIdentifier('');
                      setErr('');
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="auth-label">
                <span>
                  {loginMethod === 'email'
                    ? (isAdmin ? 'Operator email / Gmail' : 'Resident email / Gmail')
                    : (isAdmin ? 'Operator User ID' : 'Resident User ID')}
                </span>
                <input
                  type={loginMethod === 'email' ? 'email' : 'text'}
                  inputMode={loginMethod === 'id' ? 'numeric' : undefined}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    loginMethod === 'email'
                      ? (isAdmin ? 'kamal.sarker@example.test' : 'amina.rahman@example.test')
                      : (isAdmin ? 'e.g. 10' : 'e.g. 1')
                  }
                  autoComplete={loginMethod === 'email' ? 'email' : 'username'}
                  required
                />
              </label>

              <label className="auth-label">
                <span>Unique access code</span>
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <input
                    type={showCode ? 'text' : 'password'}
                    className="access-code"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    placeholder="e.g. SG-XXXXXX"
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                  <button
                    type="button"
                    className="btn-ghost sm"
                    onClick={() => setShowCode((v) => !v)}
                    aria-label={showCode ? 'Hide access code' : 'Show access code'}
                  >
                    {showCode ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                className={`auth-submit ${isAdmin ? 'is-admin' : 'is-resident'}`}
                disabled={busy}
              >
                <span>
                  {busy
                    ? 'Signing in…'
                    : isAdmin
                      ? 'Enter Admin Console'
                      : 'Enter Resident Portal'}
                </span>
                {!busy && <ArrowRightIcon size={15} />}
              </button>
              <span className="field-hint">
                Course-demo access mode: enter your Email / Gmail or User ID plus your unique access code (not production password auth).
              </span>
            </form>

            {sessionNotice && <p className="msg-info" role="status">{sessionNotice}</p>}
            {bootError && <p className="msg-err auth-err" role="alert">Backend offline: {bootError}</p>}
            {err && <p className="msg-err auth-err" role="alert">{err}</p>}

            {demoEnabled && (
              <>
                <div className="auth-divider" role="separator">
                  <span>Quick demo login (classroom simulation)</span>
                </div>

                <div className="demo-quick-pair" aria-label="One-click demo logins">
                  {loading && <p className="demo-list__empty">Loading demo accounts…</p>}
                  {!loading && primaryDemoUser && (
                    <button
                      type="button"
                      disabled={busy || primaryDemoUser.isActive === false}
                      onClick={() => signIn({ participantId: primaryDemoUser.id, accessCode: primaryDemoUser.accessCode })}
                      className={`demo-row ${primaryDemoUser.isActive === false ? 'is-inactive' : ''}`}
                      data-testid="demo-login-user"
                    >
                      <span className="demo-avatar is-prosumer" aria-hidden="true">
                        {getInitials(primaryDemoUser.fullName)}
                      </span>
                      <span className="demo-row__main">
                        <strong>Demo User · {primaryDemoUser.fullName}</strong>
                        <small className="mono">
                          #{primaryDemoUser.id}{primaryDemoUser.accessCode ? ` · ${primaryDemoUser.accessCode}` : ''} · {zones.length ? zoneName(primaryDemoUser.zoneId) : `Zone #${primaryDemoUser.zoneId}`}
                        </small>
                      </span>
                      <span className="demo-role-pill is-prosumer">
                        {primaryDemoUser.isActive === false ? 'Suspended' : primaryDemoUser.role}
                      </span>
                      <span className="demo-row__bal mono">
                        {credits(num(primaryDemoUser.walletBalance))}
                      </span>
                      <span className="demo-row__arrow" aria-hidden="true">
                        <ArrowRightIcon size={14} />
                      </span>
                    </button>
                  )}
                  {!loading && primaryDemoAdmin && (
                    <button
                      type="button"
                      disabled={busy || primaryDemoAdmin.isActive === false}
                      onClick={() => signIn({ participantId: primaryDemoAdmin.id, accessCode: primaryDemoAdmin.accessCode })}
                      className={`operator-card ${primaryDemoAdmin.isActive === false ? 'is-inactive' : ''}`}
                      data-testid="demo-login-admin"
                    >
                      <div className="operator-card__top">
                        <span className="operator-shield">
                          <ShieldCheckIcon size={13} />
                          Demo Admin · Grid operator
                        </span>
                        <span className="demo-row__arrow" aria-hidden="true">
                          <ArrowRightIcon size={14} />
                        </span>
                      </div>
                      <div className="operator-card__body">
                        <span className="demo-avatar is-operator" aria-hidden="true">
                          {getInitials(primaryDemoAdmin.fullName)}
                        </span>
                        <span className="demo-row__main">
                          <strong>{primaryDemoAdmin.fullName}</strong>
                          <small className="mono">{primaryDemoAdmin.email}</small>
                          <small className="access-code">
                            ID #{primaryDemoAdmin.id}{primaryDemoAdmin.accessCode ? ` · ${primaryDemoAdmin.accessCode}` : ''}
                          </small>
                        </span>
                      </div>
                      <span className="operator-card__zone">
                        {zones.length ? zoneName(primaryDemoAdmin.zoneId) : `Zone #${primaryDemoAdmin.zoneId}`}
                      </span>
                    </button>
                  )}
                </div>

                {!loading && accounts.users.length > 1 && (
                  <details className="demo-more-accounts">
                    <summary className="field-hint" style={{ cursor: 'pointer' }}>
                      More resident accounts for testing ({accounts.users.length})
                    </summary>
                    <div className="demo-panel" style={{ marginTop: '0.5rem' }}>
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
                        {!filteredResidents.length && (
                          <p className="demo-list__empty">No resident accounts match this filter.</p>
                        )}
                        {filteredResidents.map((acc) => {
                          const inactive = acc.isActive === false;
                          const isProsumer = acc.role === 'prosumer';
                          const zLabel = zones.length ? zoneName(acc.zoneId) : `Zone #${acc.zoneId}`;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              role="listitem"
                              disabled={busy || inactive}
                              onClick={() => signIn({ participantId: acc.id, accessCode: acc.accessCode })}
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
                                <small className="mono">
                                  #{acc.id}{acc.accessCode ? ` · ${acc.accessCode}` : ''} · {zLabel}
                                </small>
                              </span>
                              <span className={`demo-role-pill ${isProsumer ? 'is-prosumer' : 'is-consumer'}`}>
                                {inactive ? 'Suspended' : acc.role}
                              </span>
                              <span className="demo-row__bal mono">
                                {credits(num(acc.walletBalance))}
                              </span>
                              <span className="demo-row__arrow" aria-hidden="true">
                                <ArrowRightIcon size={14} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </details>
                )}
              </>
            )}
          </SpotlightCard>
        </section>
      </main>
    </div>
  );
}
