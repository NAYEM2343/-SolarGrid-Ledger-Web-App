export const DAY_MS = 86_400_000;
export const MAX_RANGE_DAYS = 366;

export const toIsoDate = (date) => date.toISOString().slice(0, 10);

/** Inclusive UTC range ending today; matches the backend default. */
export function defaultRange(days = 30, now = new Date()) {
  return { from: toIsoDate(new Date(now.getTime() - (days - 1) * DAY_MS)), to: toIsoDate(now) };
}

export function validateRange(from, to) {
  if (!from || !to) return 'Choose both a start and an end date.';
  const f = Date.parse(`${from}T00:00:00Z`);
  const t = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(f) || Number.isNaN(t)) return 'Enter valid dates.';
  if (f > t) return 'The start date must be on or before the end date.';
  if ((t - f) / DAY_MS + 1 > MAX_RANGE_DAYS) return `Choose a range of ${MAX_RANGE_DAYS} days or fewer.`;
  return null;
}

export function formatNumber(value, digits = 2) {
  const n = Number(value);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number.isFinite(n) ? n : 0);
}

export const formatPrice = (value) => (value === null || value === undefined ? '–' : formatNumber(value, 4));
