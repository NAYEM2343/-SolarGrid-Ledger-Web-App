import {
  DEFAULT_LISTING_SORT,
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  DEFAULT_EXPIRY_DAYS,
  LISTING_SORTS,
  LISTING_STATUSES,
  MAX_EXPIRY_DAYS,
  MAX_LISTING_KWH,
  MAX_PAGE,
  MAX_PAGE_LIMIT,
  MAX_PRICE_PER_KWH,
  MAX_SEARCH_LENGTH,
  MIN_LISTING_KWH,
  MIN_PRICE_PER_KWH,
  PRICE_UNIT,
} from '../../shared/constants.js';
import { hasAtMostThreeDecimals } from '../../shared/energy.js';
import { hasAtMostTwoDecimals } from '../../shared/money.js';
import { ValidationError } from '../../shared/errors.js';
import {
  isRealDate,
  optionalDecimal,
  optionalEnum,
  optionalPositiveInt,
  optionalText,
  rejectUnknownParams,
} from '../../shared/validation.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const LIST_PARAMS = [
  'zoneId', 'sellerId', 'status', 'minKwh', 'maxKwh', 'minPrice', 'maxPrice',
  'q', 'sort', 'page', 'limit',
];

// GET /api/listings
export function parseListingsQuery(query) {
  const errors = [];
  rejectUnknownParams(query, LIST_PARAMS, errors);

  const zoneId = optionalPositiveInt(query, 'zoneId', errors);
  const sellerId = optionalPositiveInt(query, 'sellerId', errors);
  const status = optionalEnum(query, 'status', LISTING_STATUSES, errors);
  const minKwh = optionalDecimal(query, 'minKwh', errors, { min: 0, max: MAX_LISTING_KWH, maxDecimals: 3 });
  const maxKwh = optionalDecimal(query, 'maxKwh', errors, { min: 0, max: MAX_LISTING_KWH, maxDecimals: 3 });
  const minPrice = optionalDecimal(query, 'minPrice', errors, { min: 0, max: MAX_PRICE_PER_KWH, maxDecimals: 2 });
  const maxPrice = optionalDecimal(query, 'maxPrice', errors, { min: 0, max: MAX_PRICE_PER_KWH, maxDecimals: 2 });
  const q = optionalText(query, 'q', errors, { maxLength: MAX_SEARCH_LENGTH });
  const sort = optionalEnum(query, 'sort', LISTING_SORTS, errors);
  const page = optionalPositiveInt(query, 'page', errors, { max: MAX_PAGE });
  const limit = optionalPositiveInt(query, 'limit', errors, { max: MAX_PAGE_LIMIT });

  if (minKwh !== undefined && maxKwh !== undefined && minKwh > maxKwh) {
    errors.push({ field: 'minKwh', message: '"minKwh" must not be greater than "maxKwh".' });
  }
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    errors.push({ field: 'minPrice', message: '"minPrice" must not be greater than "maxPrice".' });
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return {
    zoneId, sellerId, status, minKwh, maxKwh, minPrice, maxPrice, q,
    sort: sort ?? DEFAULT_LISTING_SORT,
    page: page ?? DEFAULT_PAGE,
    limit: limit ?? DEFAULT_PAGE_LIMIT,
  };
}

const WRITABLE_FIELDS = ['quantityKwh', 'pricePerKwh', 'expiresAt'];

// The server decides all of these. A client that sends one is rejected
// instead of silently ignored, so nobody believes a client total was used.
const SERVER_DERIVED_FIELDS = [
  'id', 'sellerId', 'participantId', 'seller', 'zoneId', 'zone', 'remainingKwh', 'soldKwh',
  'status', 'total', 'totalPrice', 'totalValue', 'totalAmount', 'remainingValue', 'amount',
  'currency', 'createdAt', 'updatedAt', 'actions',
];

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function checkShape(body, errors) {
  for (const key of Object.keys(body)) {
    if (SERVER_DERIVED_FIELDS.includes(key)) {
      errors.push({ field: key, message: 'Not accepted: this value is set by the server.' });
    } else if (!WRITABLE_FIELDS.includes(key)) {
      errors.push({ field: key, message: `Unknown field. Allowed fields: ${WRITABLE_FIELDS.join(', ')}.` });
    }
  }
}

function numberField(body, field, errors, { min, max, decimals, unit }) {
  const value = body[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push({ field, message: 'Must be a number.' });
    return undefined;
  }
  if (value <= 0) {
    errors.push({ field, message: 'Must be greater than zero.' });
    return undefined;
  }
  if (value < min || value > max) {
    errors.push({ field, message: `Must be between ${min} and ${max} ${unit}.` });
    return undefined;
  }
  const ok = decimals === 3 ? hasAtMostThreeDecimals(value) : hasAtMostTwoDecimals(value);
  if (!ok) {
    errors.push({ field, message: `Use at most ${decimals} decimal places.` });
    return undefined;
  }
  return value;
}

function expiryField(body, errors, now) {
  const value = body.expiresAt;
  if (
    typeof value !== 'string' ||
    !ISO_WITH_OFFSET.test(value) ||
    !isRealDate(value.slice(0, 10)) ||
    Number.isNaN(Date.parse(value))
  ) {
    errors.push({
      field: 'expiresAt',
      message: 'Must be an ISO 8601 date-time with a time zone, e.g. 2026-12-31T23:59:59Z.',
    });
    return undefined;
  }
  const time = Date.parse(value);
  if (time <= now.getTime()) {
    errors.push({ field: 'expiresAt', message: 'Must be in the future.' });
    return undefined;
  }
  if (time > now.getTime() + MAX_EXPIRY_DAYS * DAY_MS) {
    errors.push({ field: 'expiresAt', message: `Must be within ${MAX_EXPIRY_DAYS} days from now.` });
    return undefined;
  }
  return new Date(time).toISOString();
}

function ensureObject(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
  }
}

const QUANTITY_RULE = { min: MIN_LISTING_KWH, max: MAX_LISTING_KWH, decimals: 3, unit: 'kWh' };
const PRICE_RULE = { min: MIN_PRICE_PER_KWH, max: MAX_PRICE_PER_KWH, decimals: 2, unit: `${PRICE_UNIT} per kWh` };

// POST /api/listings body. `now` is injected so tests control the clock.
export function parseCreateListingBody(body, now) {
  ensureObject(body);
  const errors = [];
  checkShape(body, errors);

  let quantityKwh;
  if (body.quantityKwh === undefined || body.quantityKwh === null) {
    errors.push({ field: 'quantityKwh', message: 'Required.' });
  } else {
    quantityKwh = numberField(body, 'quantityKwh', errors, QUANTITY_RULE);
  }

  let pricePerKwh;
  if (body.pricePerKwh === undefined || body.pricePerKwh === null) {
    errors.push({ field: 'pricePerKwh', message: 'Required.' });
  } else {
    pricePerKwh = numberField(body, 'pricePerKwh', errors, PRICE_RULE);
  }

  let expiresAt;
  if (body.expiresAt === undefined || body.expiresAt === null) {
    expiresAt = new Date(now.getTime() + DEFAULT_EXPIRY_DAYS * DAY_MS).toISOString();
  } else {
    expiresAt = expiryField(body, errors, now);
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return { quantityKwh, pricePerKwh, expiresAt };
}

// PATCH /api/listings/:id body: any of the writable fields, at least one.
export function parseUpdateListingBody(body, now) {
  ensureObject(body);
  const errors = [];
  checkShape(body, errors);

  const patch = {};
  if (body.quantityKwh !== undefined) {
    patch.quantityKwh = numberField(body, 'quantityKwh', errors, QUANTITY_RULE);
  }
  if (body.pricePerKwh !== undefined) {
    patch.pricePerKwh = numberField(body, 'pricePerKwh', errors, PRICE_RULE);
  }
  if (body.expiresAt !== undefined) {
    patch.expiresAt = expiryField(body, errors, now);
  }

  if (errors.length === 0 && WRITABLE_FIELDS.every((field) => body[field] === undefined)) {
    errors.push({
      field: 'body',
      message: `Provide at least one of: ${WRITABLE_FIELDS.join(', ')}.`,
    });
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return patch;
}
