// Display formatting for the dashboard. Numbers always use en-US grouping so
// output is identical on every machine; dates and times are shown in UTC
// because the API filters on UTC calendar days.

const kwhFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
const countFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatKwh(value) {
  return kwhFormat.format(value === 0 ? 0 : value); // avoids "-0.00"
}

// Explicit "+" / "−" (true minus sign) so direction never relies on colour.
export function formatSignedKwh(value) {
  if (value > 0) return `+${kwhFormat.format(value)}`;
  if (value < 0) return `−${kwhFormat.format(Math.abs(value))}`;
  return kwhFormat.format(0);
}

export function formatCount(value) {
  return countFormat.format(value);
}

export function formatDate(isoTimestamp) {
  return isoTimestamp.slice(0, 10);
}

export function formatDateTimeUtc(isoTimestamp) {
  return `${isoTimestamp.slice(0, 10)} ${isoTimestamp.slice(11, 16)} UTC`;
}

// Text for the period the totals cover. `period` comes from the API:
// { from, to, firstReadingAt, lastReadingAt }.
export function describePeriod(period) {
  const { from, to, firstReadingAt, lastReadingAt } = period;
  if (from && to) return `${from} to ${to} (UTC days)`;
  if (from) return `${from} onwards (UTC days)`;
  if (to) return `up to ${to} (UTC days)`;
  if (firstReadingAt && lastReadingAt) {
    return `all available readings, ${formatDate(firstReadingAt)} to ${formatDate(lastReadingAt)} (UTC days)`;
  }
  return 'all available readings';
}

export function describeSurplus(surplusKwh) {
  if (surplusKwh > 0) {
    return { tone: 'positive', hint: 'Surplus: generated energy exceeds consumed energy.' };
  }
  if (surplusKwh < 0) {
    return {
      tone: 'negative',
      hint: 'Deficit: consumed energy exceeds generated energy, so there is no surplus available.',
    };
  }
  return { tone: undefined, hint: 'Balanced: generated and consumed energy are equal.' };
}
