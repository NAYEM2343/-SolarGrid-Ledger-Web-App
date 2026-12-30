import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { SessionProvider, useSession } from '../services/session.jsx';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';
import UserShell from '../components/layout/UserShell.jsx';
import AdminShell from '../components/layout/AdminShell.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import UserDashboardPage from '../features/user/UserDashboardPage.jsx';
import UserDisputesPage from '../features/user/UserDisputesPage.jsx';
import UserImpactPage from '../features/user/UserImpactPage.jsx';
import AdminOverviewPage from '../features/admin/AdminOverviewPage.jsx';
import AdminOperationsPage from '../features/admin/AdminOperationsPage.jsx';
import AdminDisputesPage from '../features/admin/AdminDisputesPage.jsx';
import AdminVerificationsPage from '../features/admin/AdminVerificationsPage.jsx';
import AdminLedgerPage from '../features/admin/AdminLedgerPage.jsx';
import AdminDirectoryPage from '../features/admin/AdminDirectoryPage.jsx';
import Market from '../features/marketplace/pages/Market.jsx';
import Ledger from '../features/ledger/pages/Ledger.jsx';
import Analytics from '../features/analytics/pages/Analytics.jsx';
import '../styles/app.css';

const PAGE_TITLES = {
  '/login': 'Sign in',
  '/user/dashboard': 'My Home',
  '/user/marketplace': 'Marketplace',
  '/user/ledger': 'My Wallet',
  '/user/disputes': 'Disputes',
  '/user/impact': 'Carbon Impact',
  '/admin/overview': 'Operator Overview',
  '/admin/verifications': 'Verifications',
  '/admin/operations': 'Operations',
  '/admin/disputes': 'Disputes',
  '/admin/ledger': 'Audit Ledger',
  '/admin/directory': 'Directory',
  '/admin/analytics': 'Analytics',
};

function RouteTitleManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    const label = PAGE_TITLES[pathname];
    document.title = label ? `${label} | SolarGrid Ledger` : 'SolarGrid Ledger';
  }, [pathname]);
  return null;
}

function SmartHomeRedirect() {
  const { authReady, isAuthenticated, portal } = useSession();
  if (!authReady) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={portal === 'admin' ? '/admin/overview' : '/user/dashboard'} replace />;
}

function AppRoutes() {
  return (
    <>
    <RouteTitleManager />
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Normal User Portal (prosumer & consumer) */}
      <Route element={<ProtectedRoute allowedRoles={['prosumer', 'consumer']} />}>
        <Route path="/user" element={<UserShell />}>
          <Route index element={<Navigate to="/user/dashboard" replace />} />
          <Route path="dashboard" element={<UserDashboardPage />} />
          <Route path="marketplace" element={<Market />} />
          <Route path="ledger" element={<Ledger />} />
          <Route path="disputes" element={<UserDisputesPage />} />
          <Route path="impact" element={<UserImpactPage />} />
        </Route>
      </Route>

      {/* Admin / Grid Operator Console (operator only) */}
      <Route element={<ProtectedRoute allowedRoles={['operator']} />}>
        <Route path="/admin" element={<AdminShell />}>
          <Route index element={<Navigate to="/admin/overview" replace />} />
          <Route path="overview" element={<AdminOverviewPage />} />
          <Route path="verifications" element={<AdminVerificationsPage />} />
          <Route path="operations" element={<AdminOperationsPage />} />
          <Route path="disputes" element={<AdminDisputesPage />} />
          <Route path="ledger" element={<AdminLedgerPage />} />
          <Route path="directory" element={<AdminDirectoryPage />} />
          <Route path="analytics" element={<Analytics />} />
        </Route>
      </Route>

      {/* Friendly redirects from old single-portal paths */}
      <Route path="/" element={<SmartHomeRedirect />} />
      <Route path="/dashboard" element={<Navigate to="/user/dashboard" replace />} />
      <Route path="/market" element={<Navigate to="/user/marketplace" replace />} />
      <Route path="/marketplace" element={<Navigate to="/user/marketplace" replace />} />
      <Route path="/ledger" element={<Navigate to="/user/ledger" replace />} />
      <Route path="/analytics" element={<Navigate to="/admin/analytics" replace />} />
      <Route path="/analytics/reports" element={<Navigate to="/admin/analytics" replace />} />
      <Route path="*" element={<SmartHomeRedirect />} />
    </Routes>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </BrowserRouter>
  </MotionConfig>,
);
