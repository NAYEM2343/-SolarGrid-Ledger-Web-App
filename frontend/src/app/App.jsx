import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import { DashboardPage } from '../features/dashboard/index.js';
import { MarketplacePage, NewListingPage } from '../features/marketplace/index.js';
import { LedgerPage } from '../features/ledger/index.js';
import { AnalyticsPage } from '../features/analytics/index.js';
import NotFoundPage from './NotFoundPage.jsx';
import { ROUTES } from './routes.js';

/**
 * Route table. The router itself (BrowserRouter / MemoryRouter) is supplied by
 * main.jsx or by tests so this component stays easy to test.
 */
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to={ROUTES.dashboard} replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="marketplace" element={<MarketplacePage />} />
        <Route path="marketplace/new" element={<NewListingPage />} />
        <Route path="ledger" element={<LedgerPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
