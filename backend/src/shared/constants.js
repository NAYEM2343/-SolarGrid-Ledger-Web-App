// Shared constants for the energy dashboard and meter-reading modules.
// Allowed values are assumptions until the team confirms the final schema
// (see docs/api-dashboard.md, "Assumptions to confirm").

export const KWH_UNIT = 'kWh';

export const VERIFICATION_STATUSES = Object.freeze(['verified', 'unverified']);
export const GRID_STATUSES = Object.freeze(['online', 'degraded', 'offline']);
export const PARTICIPANT_ROLES = Object.freeze(['prosumer', 'consumer', 'operator']);

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_PAGE = 1_000_000;

// Upper sanity bound for a single meter reading, in kWh.
export const MAX_KWH_PER_READING = 10_000;

// ---- Marketplace (Task 07) ----
export const LISTING_STATUSES = Object.freeze(['open', 'filled', 'cancelled', 'expired']);
export const LISTING_SORTS = Object.freeze([
  'newest',
  'price_asc',
  'price_desc',
  'quantity_asc',
  'quantity_desc',
  'expiry_soonest',
]);
export const DEFAULT_LISTING_SORT = 'newest';

// Only prosumers generate energy, so only they may offer it.
export const LISTING_SELLER_ROLES = Object.freeze(['prosumer']);

export const MIN_LISTING_KWH = 0.001;
export const MAX_LISTING_KWH = 100_000;
export const MIN_PRICE_PER_KWH = 0.01;
export const MAX_PRICE_PER_KWH = 1000;
export const PRICE_UNIT = 'credits';
export const DEFAULT_EXPIRY_DAYS = 7;
export const MAX_EXPIRY_DAYS = 30;
export const MAX_SEARCH_LENGTH = 100;

// Demonstration-only identity: there is no authentication yet. The client
// names the participant it is "acting as"; the server still checks every
// ownership and business rule against its own records.
export const DEMO_IDENTITY_HEADER = 'x-demo-participant-id';
