import { Link, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell.jsx';
import DashboardPage from '../features/dashboard/pages/DashboardPage.jsx';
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
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
