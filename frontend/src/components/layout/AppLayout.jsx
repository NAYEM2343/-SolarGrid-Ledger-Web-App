import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../../app/routes.js';
import Badge from '../common/Badge.jsx';
import BrandMark from './BrandMark.jsx';
import MainNav from './MainNav.jsx';

export default function AppLayout() {
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const isFirstRender = useRef(true);

  // Move keyboard/screen-reader focus to the page content after in-app navigation.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="app-header">
        <Link className="brand" to={ROUTES.dashboard}>
          <BrandMark />
          <span>SolarGrid Ledger</span>
        </Link>
        <Badge tone="demo">Mock-data phase</Badge>
      </header>
      <div className="app-body">
        <MainNav />
        <main id="main-content" className="app-main" tabIndex={-1} ref={mainRef}>
          <Outlet />
        </main>
      </div>
      <footer className="app-footer">
        Course project demo. Sample participants, trades, and energy figures are fictional. CO₂ values are estimates.
      </footer>
    </div>
  );
}
