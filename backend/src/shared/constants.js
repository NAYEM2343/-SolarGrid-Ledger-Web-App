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
