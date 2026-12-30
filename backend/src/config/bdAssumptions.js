// Bangladesh origin defaults & demo assumptions.
// Values marked "demo assumption" are placeholder course-simulation parameters
// and not official BERC / utility tariffs or measurements.

export const BD_CURRENCY = Object.freeze({
  code: 'BDT',
  symbol: '৳',
  locale: 'en-IN',
  subunit: 'paisa',
  label: 'BDT (demo money)',
  isDemoMoney: true,
});

export const BD_TIME_ZONE = 'Asia/Dhaka';
export const BD_TIME_ZONE_LABEL = 'Dhaka time';
// Bangladesh observes permanent UTC+06:00 with no Daylight Saving Time.
export const BD_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

// Listing price limits (demo assumption: reference band in BDT/kWh).
export const DEFAULT_MIN_PRICE_PER_KWH = 4.63;
export const DEFAULT_MAX_PRICE_PER_KWH = 17.35;
