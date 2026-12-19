import { VERIFICATION_STATUSES } from '../../shared/constants.js';
import { ValidationError } from '../../shared/errors.js';
import {
  optionalEnum,
  optionalPositiveInt,
  parseDateRange,
  rejectUnknownParams,
} from '../../shared/validation.js';

const SUMMARY_PARAMS = ['zoneId', 'from', 'to', 'status'];

// GET /api/zones/summary?zoneId=&from=&to=&status=
export function parseZoneSummaryQuery(query) {
  const errors = [];
  rejectUnknownParams(query, SUMMARY_PARAMS, errors);
  const zoneId = optionalPositiveInt(query, 'zoneId', errors);
  const { from, to } = parseDateRange(query, errors);
  const status = optionalEnum(query, 'status', VERIFICATION_STATUSES, errors);

  if (errors.length > 0) throw new ValidationError(errors);
  return { zoneId, from, to, status };
}
