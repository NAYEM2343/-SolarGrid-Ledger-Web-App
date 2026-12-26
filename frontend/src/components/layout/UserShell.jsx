import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { formatHealthStatus, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { CloseIcon, LogoutIcon, MenuIcon, SunIcon } from '../common/AppIcons.jsx';
import AuroraCanvas from '../motion/AuroraCanvas.jsx';
import CountUp from '../motion/CountUp.jsx';

const USER_NAV = [
  ['/user/dashboard', 'My Home'],
  ['/user/marketplace', 'Market'],
  ['/user/ledger', 'My Wallet'],
  ['/user/disputes', 'Disputes'],
  ['/user/impact', 'Impact'],
];

export default function UserShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { actor, logout, health, bootError } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  const { label: source, tone: statusTone } = formatHealthStatus(health);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-frame user-frame">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <AuroraCanvas variant="resident" />
      <header className="nav-shell">
        <div className="nav-bar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <SunIcon size={19} />
            </span>
            <div>
              <strong>SolarGrid Home</strong>
              <span className={`status-chip ${statusTone}`}>
                <i className="pulse-dot" />
                {source}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="icon-btn nav-toggle"
            aria-expanded={menuOpen}
            aria-controls="resident-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
          </button>

          <nav id="resident-nav" className={`dock-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Resident Portal">
            {USER_NAV.map(([to, label]) => {
              const active = pathname.startsWith(to);
              return (
                <NavLink
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`dock-link ${active ? 'active' : ''}`}
                >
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

          <div className={`identity-box ${menuOpen ? 'is-open' : ''}`}>
            {actor && (
              <div className="wallet-chip">
                <span className="role-tag">{actor.role}</span>
                <span className="actor-chip-name">{actor.name}</span>
                <strong>
                  <CountUp value={num(actor.walletBalance ?? actor.wallet_balance)} decimals={2} suffix=" SC" />
                </strong>
              </div>
            )}
            <button type="button" className="btn-ghost sm btn-with-icon" onClick={handleLogout}>
              <LogoutIcon size={14} />
              <span>Switch / Logout</span>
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
          id="main-content"
          key={pathname}
          className="container page-main"
          tabIndex={-1}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
