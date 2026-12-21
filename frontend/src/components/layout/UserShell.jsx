import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import AuroraCanvas from '../motion/AuroraCanvas.jsx';
import CountUp from '../motion/CountUp.jsx';

const USER_NAV = [
  ['/user/dashboard', 'My Home'],
  ['/user/marketplace', 'Market'],
  ['/user/ledger', 'My Wallet'],
  ['/user/impact', 'Impact'],
];

export default function UserShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { actor, logout, health, bootError } = useSession();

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

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-frame user-frame">
      <AuroraCanvas />
      <header className="nav-shell">
        <div className="nav-bar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">☀</span>
            <div>
              <strong>SolarGrid Home</strong>
              <span className={`status-chip ${statusTone}`}>
                <i className="pulse-dot" />
                {source}
              </span>
            </div>
          </div>

          <nav className="dock-nav" aria-label="Resident Portal">
            {USER_NAV.map(([to, label]) => {
              const active = pathname.startsWith(to);
              return (
                <NavLink key={to} to={to} className={`dock-link ${active ? 'active' : ''}`}>
                  {active && (
                    <motion.span
                      layoutId="user-nav-pill"
                      className="dock-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    />
                  )}
                  <span className="dock-text">{label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="identity-box">
            {actor && (
              <div className="wallet-chip">
                <span className="role-tag">{actor.role}</span>
                <span className="actor-chip-name">{actor.name}</span>
                <strong>
                  <CountUp value={num(actor.walletBalance ?? actor.wallet_balance)} decimals={2} prefix="৳" />
                </strong>
              </div>
            )}
            <button type="button" className="btn-ghost sm" onClick={handleLogout}>
              Switch Account / Logout
            </button>
          </div>
        </div>
      </header>

      {bootError && (
        <div className="container">
          <p className="alert-banner" role="alert">
            Backend unreachable: {bootError}.
          </p>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.main
          key={pathname}
          className="container page-main"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
