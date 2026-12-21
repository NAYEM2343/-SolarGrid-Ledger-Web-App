import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AnalyticsIcon,
  BrandMark,
  CloseIcon,
  DashboardIcon,
  LedgerIcon,
  MarketplaceIcon,
  MenuIcon,
  MoonIcon,
  SunIcon,
} from '../common/Icons.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', Icon: DashboardIcon },
  { to: '/marketplace', label: 'Marketplace', Icon: MarketplaceIcon },
  { to: '/ledger', label: 'Ledger', Icon: LedgerIcon },
  { to: '/analytics/reports', label: 'Analytics', Icon: AnalyticsIcon },
];

function routeTitle(pathname) {
  if (pathname.startsWith('/marketplace/new')) return 'Marketplace / New listing';
  if (/^\/marketplace\/[^/]+\/edit/.test(pathname)) return 'Marketplace / Edit listing';
  if (pathname.startsWith('/marketplace/')) return 'Marketplace / Listing details';
  if (pathname.startsWith('/marketplace')) return 'Energy Marketplace';
  if (pathname.startsWith('/ledger')) return 'Energy Ledger';
  if (pathname.startsWith('/analytics')) return 'Reports & Analytics';
  if (pathname.startsWith('/dashboard')) return 'Energy Dashboard';
  return 'SolarGrid Ledger';
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('sgl-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors in restricted browsers or tests.
  }
  return 'dark';
}

export default function AppShell() {
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#080e1a');
    try {
      localStorage.setItem('sgl-theme', theme);
    } catch {
      // Ignore storage access errors.
    }
  }, [theme]);

  // Close mobile drawer on route change.
  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  // Allow Escape key to close mobile drawer.
  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <div
        className={`app-backdrop${navOpen ? ' is-open' : ''}`}
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
      />

      <aside className={`app-sidebar${navOpen ? ' is-open' : ''}`} aria-label="Sidebar">
        <div className="app-sidebar__head">
          <NavLink to="/dashboard" className="app-brand">
            <BrandMark size={28} className="app-brand__mark" />
            <span className="app-brand__text">
              <span>SolarGrid</span>
              <span className="app-brand__sub">Energy Ledger</span>
            </span>
          </NavLink>
          <button
            type="button"
            className="btn btn--ghost btn--icon app-sidebar__close"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav className="app-nav" aria-label="Main">
          <span className="app-nav__section-label" aria-hidden="true">
            Operations
          </span>
          {NAV_ITEMS.map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} className="app-nav__link">
              <Icon size={18} className="app-nav__icon" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="app-sidebar__foot">
          <div className="app-env-pill">
            <span className="status-dot status-dot--cyan" aria-hidden="true" />
            <span>Demo Environment</span>
          </div>
          <p className="app-sidebar__meta">
            CSE 384 microgrid simulation. Credits and kWh figures are demonstration data.
          </p>
        </div>
      </aside>

      <div className="app-workspace">
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="btn btn--ghost btn--icon app-topbar__menu"
              onClick={() => setNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={navOpen}
            >
              <MenuIcon size={20} />
            </button>
            <span className="app-topbar__crumb">{routeTitle(location.pathname)}</span>
          </div>

          <div className="app-topbar__right">
            <span className="app-topbar__tag">
              <span className="status-dot" aria-hidden="true" />
              <span>UTC Clock</span>
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="app-main" tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="app-footer">
          <div className="app-footer__inner">
            <span>
              Course project. Sample participants and readings are fictional; energy figures are
              demonstration values, not live measurements.
            </span>
            <span>SolarGrid Ledger</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
