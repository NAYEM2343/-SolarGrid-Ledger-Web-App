import { BD_UTC_OFFSET_MS } from '../../../config/bdAssumptions.js';
import { DAY_MS, formatIsoDate, parseIsoDate } from './reporting.dates.js';
import { DEFAULT_RANGE_DAYS, GROUP_BY, MAX_RANGE_DAYS } from './reporting.constants.js';
import { validationError } from './reporting.errors.js';

const ZONE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const isBlank = (v) => v === undefined || v === '';

export function parseReportQuery(query = {}, { now = new Date() } = {}) {
  const details = [];
  const dhakaNow = new Date(now.getTime() + BD_UTC_OFFSET_MS);
  const todayMs =
    Date.UTC(dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), dhakaNow.getUTCDate()) -
    BD_UTC_OFFSET_MS;

  const readDate = (field, fallback) => {
    if (isBlank(query[field])) return fallback;
    const ms = parseIsoDate(query[field]);
    if (ms === null) {
      details.push({ field, message: `${field} must be a real calendar date in YYYY-MM-DD format.` });
    }
    return ms;
  };

  const toMs = readDate('to', todayMs);
  const fromMs = readDate('from', toMs === null ? null : toMs - (DEFAULT_RANGE_DAYS - 1) * DAY_MS);

  const groupBy = isBlank(query.groupBy) ? 'day' : query.groupBy;
  if (!GROUP_BY.includes(groupBy)) {
    details.push({ field: 'groupBy', message: `groupBy must be one of: ${GROUP_BY.join(', ')}.` });
  }

  let zoneId = null;
  if (!isBlank(query.zoneId)) {
    if (typeof query.zoneId === 'string' && ZONE_ID.test(query.zoneId)) zoneId = query.zoneId;
    else details.push({ field: 'zoneId', message: 'zoneId has an invalid format.' });
  }

  let limit = 10;
  if (!isBlank(query.limit)) {
    const n = typeof query.limit === 'string' && /^\d{1,3}$/.test(query.limit) ? Number(query.limit) : NaN;
    if (n >= 1 && n <= 50) limit = n;
    else details.push({ field: 'limit', message: 'limit must be a whole number from 1 to 50.' });
  }

  if (fromMs !== null && toMs !== null) {
    if (fromMs > toMs) {
      details.push({ field: 'from', message: 'from must be on or before to.' });
    } else if ((toMs - fromMs) / DAY_MS + 1 > MAX_RANGE_DAYS) {
      details.push({ field: 'to', message: `The date range cannot exceed ${MAX_RANGE_DAYS} days.` });
    }
  }

  if (details.length > 0) throw validationError(details);

  return {
    from: formatIsoDate(fromMs),
    to: formatIsoDate(toMs),
    fromMs,
    toExclusiveMs: toMs + DAY_MS,
    groupBy,
    zoneId,
    limit,
  };
}
