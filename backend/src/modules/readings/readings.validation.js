import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  MAX_KWH_PER_READING,
  MAX_PAGE,
  MAX_PAGE_LIMIT,
  VERIFICATION_STATUSES,
} from '../../shared/constants.js';
import { hasAtMostThreeDecimals } from '../../shared/energy.js';
import { ValidationError } from '../../shared/errors.js';
import {
  isRealDate,
  optionalEnum,
  optionalPositiveInt,
  parseDateRange,
  rejectUnknownParams,
} from '../../shared/validation.js';

const LIST_PARAMS = ['zoneId', 'participantId', 'from', 'to', 'status', 'page', 'limit'];

// GET /api/readings?zoneId=&participantId=&from=&to=&status=&page=&limit=
export function parseReadingsQuery(query) {
  const errors = [];
  rejectUnknownParams(query, LIST_PARAMS, errors);
  const zoneId = optionalPositiveInt(query, 'zoneId', errors);
  const participantId = optionalPositiveInt(query, 'participantId', errors);
  const { from, to } = parseDateRange(query, errors);
  const status = optionalEnum(query, 'status', VERIFICATION_STATUSES, errors);
  const page = optionalPositiveInt(query, 'page', errors, { max: MAX_PAGE });
  const limit = optionalPositiveInt(query, 'limit', errors, { max: MAX_PAGE_LIMIT });

  if (errors.length > 0) throw new ValidationError(errors);
  return {
    zoneId,
    participantId,
    from,
    to,
    status,
    page: page ?? DEFAULT_PAGE,
    limit: limit ?? DEFAULT_PAGE_LIMIT,
  };
}

const CREATE_FIELDS = [
  'participantId',
  'recordedAt',
  'generatedKwh',
  'consumedKwh',
  'batteryStateOfChargePct',
];
// The server derives these; a client must never set them (same principle as
// the README's trade security rule).
const SERVER_DERIVED_FIELDS = ['id', 'zoneId', 'netKwh', 'verificationStatus'];

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function requiredKwh(body, field, errors) {
  const value = body[field];
  if (value === undefined || value === null) {
    errors.push({ field, message: 'Required.' });
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push({ field, message: 'Must be a number of kWh.' });
    return undefined;
  }
  if (value < 0) {
    errors.push({ field, message: 'Must not be negative.' });
    return undefined;
  }
  if (value > MAX_KWH_PER_READING) {
    errors.push({ field, message: `Must not exceed ${MAX_KWH_PER_READING} kWh per reading.` });
    return undefined;
  }
  if (!hasAtMostThreeDecimals(value)) {
    errors.push({ field, message: 'Use at most 3 decimal places.' });
    return undefined;
  }
  return value;
}

// POST /api/readings body. `now` is injected so tests control the clock.
// When `actor` is a resident (prosumer/consumer), participantId may be omitted
// and defaults to actor.id; supplying a different valid id is rejected in the
// service with 403 OWNERSHIP_REQUIRED.
export function parseCreateReadingBody(body, now, actor = null) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
  }

  const errors = [];

  for (const key of Object.keys(body)) {
    if (SERVER_DERIVED_FIELDS.includes(key)) {
      errors.push({ field: key, message: 'Not accepted: this value is set by the server.' });
    } else if (!CREATE_FIELDS.includes(key)) {
      errors.push({ field: key, message: `Unknown field. Allowed fields: ${CREATE_FIELDS.join(', ')}.` });
    }
  }

  const isResident = actor && (actor.role === 'prosumer' || actor.role === 'consumer');
  let participantId;
  if (body.participantId === undefined || body.participantId === null) {
    if (isResident) {
      participantId = Number(actor.id);
    } else {
      errors.push({ field: 'participantId', message: 'Required.' });
    }
  } else if (!Number.isSafeInteger(body.participantId) || body.participantId < 1) {
    errors.push({ field: 'participantId', message: 'Must be a positive whole number.' });
  } else {
    participantId = body.participantId;
  }

  let recordedAt;
  if (body.recordedAt === undefined || body.recordedAt === null) {
    errors.push({ field: 'recordedAt', message: 'Required.' });
  } else if (
    typeof body.recordedAt !== 'string' ||
    !ISO_WITH_OFFSET.test(body.recordedAt) ||
    !isRealDate(body.recordedAt.slice(0, 10)) ||
    Number.isNaN(Date.parse(body.recordedAt))
  ) {
    errors.push({
      field: 'recordedAt',
      message: 'Must be an ISO 8601 date-time with a time zone, e.g. 2026-12-18T18:00:00Z.',
    });
  } else if (Date.parse(body.recordedAt) > now.getTime()) {
    errors.push({ field: 'recordedAt', message: 'Must not be in the future.' });
  } else {
    recordedAt = new Date(body.recordedAt).toISOString();
  }

  const generatedKwh = requiredKwh(body, 'generatedKwh', errors);
  const consumedKwh = requiredKwh(body, 'consumedKwh', errors);

  let batteryStateOfChargePct = null;
  const battery = body.batteryStateOfChargePct;
  if (battery !== undefined && battery !== null) {
    if (typeof battery !== 'number' || !Number.isFinite(battery) || battery < 0 || battery > 100) {
      errors.push({
        field: 'batteryStateOfChargePct',
        message: 'Must be a number from 0 to 100 (percent), or omitted.',
      });
    } else if (Math.abs(battery * 100 - Math.round(battery * 100)) > 1e-6) {
      errors.push({
        field: 'batteryStateOfChargePct',
        message: 'Use at most 2 decimal places.',
      });
    } else {
      batteryStateOfChargePct = battery;
    }
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return { participantId, recordedAt, generatedKwh, consumedKwh, batteryStateOfChargePct };
}
