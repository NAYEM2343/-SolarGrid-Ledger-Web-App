import { Link, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell.jsx';
import ReportingAnalyticsPage from '../features/analytics/pages/ReportingAnalyticsPage.jsx';
import DashboardPage from '../features/dashboard/pages/DashboardPage.jsx';
import LedgerPage from '../features/ledger/LedgerPage.jsx';
import DemoIdentityBar from '../features/marketplace/components/DemoIdentityBar.jsx';
import { DemoIdentityProvider, useDemoIdentity } from '../features/marketplace/context/DemoIdentityContext.jsx';
import ListingDetailPage from '../features/marketplace/pages/ListingDetailPage.jsx';
import ListingFormPage from '../features/marketplace/pages/ListingFormPage.jsx';
import MarketplaceLayout from '../features/marketplace/pages/MarketplaceLayout.jsx';
import MarketplacePage from '../features/marketplace/pages/MarketplacePage.jsx';

function NotFoundPage() {
  return (
    <section>
      <h1>Page not found</h1>
      <p>
        That page does not exist. <Link to="/dashboard">Go to the energy dashboard</Link>.
      </p>
    </section>
  );
}

function LedgerRoute() {
  const { actingParticipantId } = useDemoIdentity();
  return <LedgerPage key={actingParticipantId || 'none'} />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/marketplace" element={<MarketplaceLayout />}>
          <Route index element={<MarketplacePage />} />
          <Route path="new" element={<ListingFormPage mode="create" />} />
          <Route path=":id" element={<ListingDetailPage />} />
          <Route path=":id/edit" element={<ListingFormPage mode="edit" />} />
        </Route>
        <Route
          path="/ledger"
          element={
            <DemoIdentityProvider>
              <div className="marketplace">
                <DemoIdentityBar />
                <LedgerRoute />
              </div>
            </DemoIdentityProvider>
          }
        />
        <Route path="/analytics/reports" element={<ReportingAnalyticsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
