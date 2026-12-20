import {
  DEFAULT_PAGE,
  MAX_PAGE,
  MAX_PAGE_LIMIT,
  MAX_SEARCH_LENGTH,
  PARTICIPANT_ROLES,
} from '../../shared/constants.js';
import { ValidationError } from '../../shared/errors.js';
import {
  optionalEnum,
  optionalPositiveInt,
  optionalText,
  rejectUnknownParams,
} from '../../shared/validation.js';

const PARAMS = ['role', 'zoneId', 'q', 'page', 'limit'];
export const DEFAULT_PARTICIPANT_LIMIT = 50;

// GET /api/participants?role=&zoneId=&q=&page=&limit=
export function parseParticipantsQuery(query) {
  const errors = [];
  rejectUnknownParams(query, PARAMS, errors);
  const role = optionalEnum(query, 'role', PARTICIPANT_ROLES, errors);
  const zoneId = optionalPositiveInt(query, 'zoneId', errors);
  const q = optionalText(query, 'q', errors, { maxLength: MAX_SEARCH_LENGTH });
  const page = optionalPositiveInt(query, 'page', errors, { max: MAX_PAGE });
  const limit = optionalPositiveInt(query, 'limit', errors, { max: MAX_PAGE_LIMIT });
  if (errors.length > 0) throw new ValidationError(errors);
  return { role, zoneId, q, page: page ?? DEFAULT_PAGE, limit: limit ?? DEFAULT_PARTICIPANT_LIMIT };
}
