import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { formatHealthStatus } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { BoltIcon, CloseIcon, LogoutIcon, MenuIcon } from '../common/AppIcons.jsx';
import AuroraCanvas from '../motion/AuroraCanvas.jsx';

const ADMIN_NAV = [
  ['/admin/overview', 'Overview'],
  ['/admin/verifications', 'Verifications'],
  ['/admin/operations', 'Operations'],
  ['/admin/disputes', 'Disputes'],
  ['/admin/ledger', 'Audit Ledger'],
  ['/admin/directory', 'Directory'],
  ['/admin/analytics', 'Analytics'],
];

export default function AdminShell() {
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
    <div className="app-frame admin-frame">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <AuroraCanvas variant="admin" />
      <header className="nav-shell admin-bar">
        <div className="nav-bar">
          <div className="brand">
            <span className="brand-mark admin-mark" aria-hidden="true">
              <BoltIcon size={19} />
            </span>
            <div>
              <div className="admin-brand-row">
                <strong>SolarGrid</strong>
                <span className="admin-badge">ADMIN CONSOLE</span>
              </div>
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
            aria-controls="admin-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
          </button>

          <nav id="admin-nav" className={`dock-nav admin-dock ${menuOpen ? 'is-open' : ''}`} aria-label="Admin Console">
            {ADMIN_NAV.map(([to, label]) => {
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
                      layoutId="admin-nav-pill"
                      className="dock-pill admin-dock-pill"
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
              <div className="wallet-chip admin-actor-chip">
                <span className="role-tag">OPERATOR</span>
                <span className="actor-chip-name">{actor.name}</span>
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
