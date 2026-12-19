import { ApiError } from './apiResponse.js';

/**
 * Collects field-level validation problems and throws ONE ApiError with all
 * of them in `details`, instead of failing on the first bad field. Used by
 * every module's service layer — this is where "validate references and
 * business rules in the service layer, not only in the UI" actually lives.
 *
 * Usage:
 *   const v = createValidationCollector();
 *   if (!isFiniteNumber(data.quantityKwh)) v.addError('quantityKwh', 'must be a number');
 *   v.throwIfErrors();
 */
export function createValidationCollector() {
  const details = [];
  return {
    details,
    addError(field, message) {
      details.push({ field, message });
    },
    get hasErrors() {
      return details.length > 0;
    },
    throwIfErrors(message = 'Please check the submitted fields.') {
      if (details.length > 0) {
        throw new ApiError(message, { status: 422, code: 'VALIDATION_ERROR', details: [...details] });
      }
    },
  };
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isPositiveFiniteNumber(value) {
  return isFiniteNumber(value) && value > 0;
}

export function isNonNegativeFiniteNumber(value) {
  return isFiniteNumber(value) && value >= 0;
}

export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isIsoDateString(value) {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

export function isInteger(value) {
  return typeof value === 'number' && Number.isInteger(value);
}
