/**
 * Domain-wide constants shared by every module and repository (mock today,
 * MySQL later). Keeping these in one place means the mock layer and the
 * future MySQL layer can't quietly drift apart on units or enum spelling.
 */

// Units ---------------------------------------------------------------
export const ENERGY_UNIT = 'kWh';
export const CREDIT_UNIT = 'credits'; // fictional settlement unit, not real currency

// CO2 estimate, per README: "0.45 kg per generated kWh, clearly labelled as
// an estimate." Open design question from README ("Confirm whether the CO2
// function should include only verified readings") is resolved here:
// YES — only verified meter readings count toward the CO2 estimate, so an
// unverified/self-reported reading can't inflate a participant's offset.
export const CO2_KG_PER_GENERATED_KWH = 0.45;
export const CO2_ESTIMATE_USES_VERIFIED_READINGS_ONLY = true;

// Enums -----------------------------------------------------------------
export const PARTICIPANT_ROLES = Object.freeze({
  PROSUMER: 'prosumer',
  CONSUMER: 'consumer',
  OPERATOR: 'operator',
});

export const ZONE_GRID_STATUSES = Object.freeze({
  ONLINE: 'online',
  MAINTENANCE: 'maintenance',
  OFFLINE: 'offline',
});

export const LISTING_STATUSES = Object.freeze({
  OPEN: 'open',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
  EXPIRED: 'expired',
});

export const LEDGER_STATUSES = Object.freeze({
  COMPLETED: 'completed',
  REVERSED: 'reversed',
  DISPUTED: 'disputed',
});
