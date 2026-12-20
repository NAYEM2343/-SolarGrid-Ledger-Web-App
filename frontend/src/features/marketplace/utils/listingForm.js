// Listing form rules. These mirror the server's limits so mistakes are
// explained next to the field, but the SERVER is the authority: it validates
// again and decides seller, zone, status and every total.

export const LIMITS = {
  minKwh: 0.001,
  maxKwh: 10000,
  minPrice: 0.01,
  maxPrice: 1000,
  maxExpiryDays: 30,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function parsePositiveNumber(text, { label, min, max, decimals, unit }) {
  const trimmed = text.trim();
  if (trimmed === '') return { error: `${label} is required.` };
  if (/^-/.test(trimmed)) return { error: `${label} must be greater than zero. Negative values are not allowed.` };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { error: `${label} must be a number, using digits and one decimal point.` };
  const value = Number(trimmed);
  if (value <= 0) return { error: `${label} must be greater than zero.` };
  if ((trimmed.split('.')[1] ?? '').length > decimals) {
    return { error: `${label} can have at most ${decimals} decimal places.` };
  }
  if (value < min || value > max) return { error: `${label} must be between ${min} and ${max} ${unit}.` };
  return { value };
}

export function parseQuantity(text) {
  return parsePositiveNumber(text, {
    label: 'Quantity', min: LIMITS.minKwh, max: LIMITS.maxKwh, decimals: 3, unit: 'kWh',
  });
}

export function parsePrice(text) {
  return parsePositiveNumber(text, {
    label: 'Price', min: LIMITS.minPrice, max: LIMITS.maxPrice, decimals: 2, unit: 'credits per kWh',
  });
}

export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function latestExpiryDate(now = new Date()) {
  return new Date(now.getTime() + LIMITS.maxExpiryDays * DAY_MS).toISOString().slice(0, 10);
}

// The date field means "valid until the end of this UTC day".
export function expiryToIso(dateText) {
  return `${dateText}T23:59:59Z`;
}

function checkExpiry(dateText, now) {
  if (dateText === '') return undefined; // optional: the server applies its default
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText) || Number.isNaN(Date.parse(`${dateText}T00:00:00Z`))) {
    return 'Choose a valid date.';
  }
  const end = Date.parse(expiryToIso(dateText));
  if (end <= now.getTime()) return 'The expiry date must not be in the past.';
  if (end > now.getTime() + LIMITS.maxExpiryDays * DAY_MS) {
    return `The expiry date must be within ${LIMITS.maxExpiryDays} days from today.`;
  }
  return undefined;
}

// values: { quantityKwh, pricePerKwh, expiresOn } (all strings).
// options.availableKwh: create mode only; the server's own capacity figure.
export function validateListingForm(values, { now = new Date(), availableKwh } = {}) {
  const errors = {};
  const quantity = parseQuantity(values.quantityKwh);
  if (quantity.error) errors.quantityKwh = quantity.error;
  else if (availableKwh !== undefined && quantity.value > availableKwh) {
    errors.quantityKwh = `Quantity is above the ${availableKwh} kWh you have available to list.`;
  }
  const price = parsePrice(values.pricePerKwh);
  if (price.error) errors.pricePerKwh = price.error;
  const expiry = checkExpiry(values.expiresOn, now);
  if (expiry) errors.expiresOn = expiry;
  return errors;
}

// Create sends every field. Edit sends only what the person changed, so an
// untouched expiry is never re-submitted. Returns null when nothing changed.
export function buildPayload(values, { mode, initial }) {
  const body = {};
  const quantity = parseQuantity(values.quantityKwh).value;
  const price = parsePrice(values.pricePerKwh).value;

  if (mode === 'create') {
    body.quantityKwh = quantity;
    body.pricePerKwh = price;
    if (values.expiresOn !== '') body.expiresAt = expiryToIso(values.expiresOn);
    return body;
  }

  if (values.quantityKwh.trim() !== initial.quantityKwh) body.quantityKwh = quantity;
  if (values.pricePerKwh.trim() !== initial.pricePerKwh) body.pricePerKwh = price;
  if (values.expiresOn !== initial.expiresOn && values.expiresOn !== '') {
    body.expiresAt = expiryToIso(values.expiresOn);
  }
  return Object.keys(body).length > 0 ? body : null;
}

export function initialValuesFor(listing) {
  return {
    quantityKwh: String(listing.quantityKwh),
    pricePerKwh: String(listing.pricePerKwh),
    expiresOn: listing.expiresAt.slice(0, 10),
  };
}

// Display-only estimate; the server calculates the real value.
export function previewValue(values) {
  const quantity = parseQuantity(values.quantityKwh);
  const price = parsePrice(values.pricePerKwh);
  if (quantity.error || price.error) return null;
  return Math.round((Math.round(quantity.value * 1000) * Math.round(price.value * 100)) / 1000) / 100;
}

// Maps API error details onto form fields (expiresAt is shown on expiresOn).
export function fieldErrorsFromApi(error) {
  const map = { quantityKwh: 'quantityKwh', pricePerKwh: 'pricePerKwh', expiresAt: 'expiresOn' };
  const fields = {};
  const other = [];
  for (const detail of error?.details ?? []) {
    if (map[detail.field] && !fields[map[detail.field]]) fields[map[detail.field]] = detail.message;
    else other.push(detail);
  }
  return { fields, other };
}
