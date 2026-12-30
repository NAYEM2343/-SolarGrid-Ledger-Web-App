import { BD_UTC_OFFSET_MS } from '../../../config/bdAssumptions.js';

export const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns Dhaka-midnight (Asia/Dhaka, UTC+06:00) in UTC epoch milliseconds,
 * or null for anything that is not a real calendar date.
 */
export function parseIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00.000+06:00`);
  if (Number.isNaN(ms)) return null;
  return formatIsoDate(ms) === value ? ms : null; // rejects 2026-02-31
}

/** Formats an epoch timestamp as YYYY-MM-DD in Asia/Dhaka (UTC+06:00). */
export const formatIsoDate = (ms) =>
  new Date(ms + BD_UTC_OFFSET_MS).toISOString().slice(0, 10);

export function bucketStart(ms, groupBy) {
  // Shift into Asia/Dhaka calendar coordinates, snap to day/week/month boundary, then shift back to UTC epoch ms.
  const shifted = new Date(ms + BD_UTC_OFFSET_MS);
  const dhakaMidnightAsUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  if (groupBy === 'day') return dhakaMidnightAsUtc - BD_UTC_OFFSET_MS;
  if (groupBy === 'week') {
    const mondayOffset = (new Date(dhakaMidnightAsUtc).getUTCDay() + 6) % 7;
    return dhakaMidnightAsUtc - mondayOffset * DAY_MS - BD_UTC_OFFSET_MS;
  }
  if (groupBy === 'month') {
    return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - BD_UTC_OFFSET_MS;
  }
  throw new Error(`Unsupported groupBy: ${groupBy}`);
}

export function nextBucketStart(startMs, groupBy) {
  if (groupBy === 'day') return startMs + DAY_MS;
  if (groupBy === 'week') return startMs + 7 * DAY_MS;
  const shifted = new Date(startMs + BD_UTC_OFFSET_MS);
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 1) - BD_UTC_OFFSET_MS;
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
