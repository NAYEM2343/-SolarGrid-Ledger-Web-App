/** Single source of truth for route paths and primary navigation. */
export const ROUTES = {
  home: '/',
  dashboard: '/dashboard',
  marketplace: '/marketplace',
  marketplaceNew: '/marketplace/new',
  ledger: '/ledger',
  analytics: '/analytics',
};

/** Items shown in the main navigation. /marketplace/new is reached from the marketplace page. */
export const NAV_ITEMS = [
  { to: ROUTES.dashboard, label: 'Dashboard' },
  { to: ROUTES.marketplace, label: 'Marketplace' },
  { to: ROUTES.ledger, label: 'Ledger' },
  { to: ROUTES.analytics, label: 'Analytics' },
];
