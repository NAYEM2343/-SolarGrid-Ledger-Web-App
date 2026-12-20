export const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Returns UTC-midnight milliseconds, or null for anything that is not a real calendar date. */
export function parseIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === value ? ms : null; // rejects 2026-02-31
}

export const formatIsoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

export function bucketStart(ms, groupBy) {
  const d = new Date(ms);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (groupBy === 'day') return midnight;
  if (groupBy === 'week') {
    const mondayOffset = (new Date(midnight).getUTCDay() + 6) % 7;
    return midnight - mondayOffset * DAY_MS;
  }
  if (groupBy === 'month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  throw new Error(`Unsupported groupBy: ${groupBy}`);
}

export function nextBucketStart(startMs, groupBy) {
  if (groupBy === 'day') return startMs + DAY_MS;
  if (groupBy === 'week') return startMs + 7 * DAY_MS;
  const d = new Date(startMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Every bucket start that overlaps [fromMs, toExclusiveMs), so empty periods are still listed. */
export function listBuckets(fromMs, toExclusiveMs, groupBy) {
  const starts = [];
  for (let cur = bucketStart(fromMs, groupBy); cur < toExclusiveMs; cur = nextBucketStart(cur, groupBy)) {
    starts.push(cur);
  }
  return starts;
}

export function periodLabel(startMs, groupBy) {
  const iso = formatIsoDate(startMs);
  if (groupBy === 'week') return `Week of ${iso}`;
  if (groupBy === 'month') return iso.slice(0, 7);
  return iso;
}
