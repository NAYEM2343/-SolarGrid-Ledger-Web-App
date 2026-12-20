import { NavLink, Outlet } from 'react-router-dom';

export default function AppShell() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="app-header__inner">
          <NavLink to="/dashboard" className="app-brand">
            SolarGrid Ledger
          </NavLink>
          <nav className="app-nav" aria-label="Main">
            <NavLink to="/dashboard" className="app-nav__link">
              Dashboard
            </NavLink>
            <NavLink to="/marketplace" className="app-nav__link">
              Marketplace
            </NavLink>
            <NavLink to="/ledger" className="app-nav__link">
              Ledger
            </NavLink>
            <NavLink to="/analytics/reports" className="app-nav__link">
              Analytics
            </NavLink>
          </nav>
        </div>
      </header>
      <main id="main-content" className="app-main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="app-footer__inner">
          Course project. Sample participants and readings are fictional; energy figures are
          demonstration values, not live measurements.
        </div>
      </footer>
    </>
  );
}
