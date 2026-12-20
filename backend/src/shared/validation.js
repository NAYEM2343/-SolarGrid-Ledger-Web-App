// Query-parameter parsing helpers. Each helper pushes { field, message }
// objects onto a shared `errors` array so that a request reports every
// problem at once instead of one at a time.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function rejectUnknownParams(query, allowed, errors) {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) {
      errors.push({
        field: key,
        message: `Unknown query parameter. Allowed parameters: ${allowed.join(', ')}.`,
      });
    }
  }
}

// Returns the trimmed string value, or undefined (recording an error when
// the value is present but unusable, e.g. repeated, nested or empty).
function singleValue(query, field, errors) {
  const raw = query[field];
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) {
    errors.push({ field, message: 'Provide this parameter only once.' });
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: 'Must be a plain value.' });
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    errors.push({ field, message: 'Must not be empty. Omit the parameter to skip this filter.' });
    return undefined;
  }
  return trimmed;
}

export function optionalPositiveInt(query, field, errors, { max } = {}) {
  const raw = singleValue(query, field, errors);
  if (raw === undefined) return undefined;
  const rangeText = max ? `a whole number between 1 and ${max}` : 'a positive whole number';
  if (!/^[1-9]\d*$/.test(raw)) {
    errors.push({ field, message: `Must be ${rangeText}.` });
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || (max && value > max)) {
    errors.push({ field, message: `Must be ${rangeText}.` });
    return undefined;
  }
  return value;
}

export function optionalDateOnly(query, field, errors) {
  const raw = singleValue(query, field, errors);
  if (raw === undefined) return undefined;
  if (!isRealDate(raw)) {
    errors.push({ field, message: 'Must be a real calendar date in YYYY-MM-DD format.' });
    return undefined;
  }
  return raw;
}

export function optionalEnum(query, field, allowed, errors) {
  const raw = singleValue(query, field, errors);
  if (raw === undefined) return undefined;
  if (!allowed.includes(raw)) {
    errors.push({ field, message: `Must be one of: ${allowed.join(', ')}.` });
    return undefined;
  }
  return raw;
}

export function parseDateRange(query, errors) {
  const from = optionalDateOnly(query, 'from', errors);
  const to = optionalDateOnly(query, 'to', errors);
  if (from && to && from > to) {
    errors.push({ field: 'from', message: '"from" must not be after "to".' });
  }
  return { from, to };
}

// Converts inclusive UTC calendar days into a half-open range
// [from, endExclusive), matching `recorded_at >= ? AND recorded_at < ?`.
export function toUtcRange({ from, to } = {}) {
  return {
    from: from ? new Date(`${from}T00:00:00.000Z`) : null,
    endExclusive: to ? new Date(Date.parse(`${to}T00:00:00.000Z`) + DAY_MS) : null,
  };
}

// Optional decimal query value within [min, max]; `maxDecimals` limits the
// precision (e.g. 3 for kWh, 2 for prices).
export function optionalDecimal(query, field, errors, { min = 0, max, maxDecimals }) {
  const raw = singleValue(query, field, errors);
  if (raw === undefined) return undefined;
  const limit = max === undefined ? '' : ` and ${max}`;
  const message = `Must be a number between ${min}${limit}.`;
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    errors.push({ field, message });
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || (max !== undefined && value > max)) {
    errors.push({ field, message });
    return undefined;
  }
  if (maxDecimals !== undefined) {
    const factor = 10 ** maxDecimals;
    if (Math.abs(value * factor - Math.round(value * factor)) > 1e-6) {
      errors.push({ field, message: `Use at most ${maxDecimals} decimal places.` });
      return undefined;
    }
  }
  return value;
}

export function optionalText(query, field, errors, { maxLength }) {
  const raw = singleValue(query, field, errors);
  if (raw === undefined) return undefined;
  if (raw.length > maxLength) {
    errors.push({ field, message: `Must be at most ${maxLength} characters.` });
    return undefined;
  }
  return raw;
}

// Strict positive-integer path parameter (e.g. /listings/:id).
export function parseIdParam(value, field = 'id') {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    return { error: { field, message: 'Must be a positive whole number.' } };
  }
  return { value: Number(value) };
}
