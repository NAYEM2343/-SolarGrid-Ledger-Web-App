export const DEMO_LABEL =
  'Demo data: fictional participants, readings, listings and trades for course demonstration only.';
export const UNITS = Object.freeze({
  energy: 'kWh',
  money: 'BDT (demo money)',
  price: 'BDT per kWh (demo money)',
});
export const GROUP_BY = Object.freeze(['day', 'week', 'month']);
export const MAX_RANGE_DAYS = 366;
export const DEFAULT_RANGE_DAYS = 30;

export const VERIFIED_STATUS = 'verified';
export const COUNTED_TRADE_STATUS = 'completed';
export const TRADE_STATUSES = Object.freeze(['completed', 'reversed', 'disputed']);
export const LISTING_STATUSES = Object.freeze([
  'open',
  'filled',
  'cancelled',
  'expired',
]);

export const BASIS = Object.freeze({
  energy:
    'Verified meter readings only. Net surplus = generated minus consumed (negative means deficit).',
  trades: 'Completed trades only, bucketed by execution time.',
  activity:
    'Listings are bucketed by creation time; listing statuses are current statuses of listings created in range. Trade statuses cover all ledger rows executed in range.',
  zones: 'Verified readings and completed trades per zone; a trade belongs to its seller\'s zone.',
  participants:
    'Aliases only. Verified readings and completed trades. Names, contact details and wallet balances are never returned.',
});
