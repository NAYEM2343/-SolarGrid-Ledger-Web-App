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
const CREATE_FIELDS = ['name', 'email', 'role', 'zoneId'];
const CREATE_ROLES = ['prosumer', 'consumer'];
const SERVER_BALANCE_FIELDS = ['walletBalance', 'wallet_balance', 'openingBalance', 'opening_balance'];
const SERVER_STATUS_FIELDS = ['isActive', 'is_active'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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

// POST /api/participants { name, email, role, zoneId }
export function parseCreateParticipantBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
  }

  const errors = [];
  for (const key of Object.keys(body)) {
    if (SERVER_BALANCE_FIELDS.includes(key)) {
      errors.push({
        field: key,
        message: 'Wallet balance is set by the server using schema defaults and cannot be supplied by the client.',
      });
    } else if (SERVER_STATUS_FIELDS.includes(key)) {
      errors.push({
        field: key,
        message: 'New users are always created active; account status cannot be supplied by the client.',
      });
    } else if (!CREATE_FIELDS.includes(key)) {
      errors.push({
        field: key,
        message: `Unknown field. Allowed fields: ${CREATE_FIELDS.join(', ')}.`,
      });
    }
  }

  let name;
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    errors.push({ field: 'name', message: 'Full name is required.' });
  } else if (body.name.trim().length > 100) {
    errors.push({ field: 'name', message: 'Full name must be at most 100 characters.' });
  } else {
    name = body.name.trim();
  }

  let email;
  if (typeof body.email !== 'string' || body.email.trim() === '') {
    errors.push({ field: 'email', message: 'Email address is required.' });
  } else {
    const normalized = body.email.trim().toLowerCase();
    if (normalized.length > 120) {
      errors.push({ field: 'email', message: 'Email address must be at most 120 characters.' });
    } else if (!EMAIL_PATTERN.test(normalized)) {
      errors.push({ field: 'email', message: 'Enter a valid email address.' });
    } else {
      email = normalized;
    }
  }

  let role;
  if (typeof body.role !== 'string' || body.role.trim() === '') {
    errors.push({ field: 'role', message: 'Role is required (prosumer or consumer).' });
  } else {
    const normalizedRole = body.role.trim();
    if (normalizedRole === 'operator') {
      errors.push({
        field: 'role',
        message: 'Operator accounts cannot be created here. Choose prosumer or consumer.',
      });
    } else if (!CREATE_ROLES.includes(normalizedRole)) {
      errors.push({ field: 'role', message: `Role must be one of: ${CREATE_ROLES.join(', ')}.` });
    } else {
      role = normalizedRole;
    }
  }

  let zoneId;
  const rawZone = body.zoneId;
  if (rawZone === undefined || rawZone === null || rawZone === '') {
    errors.push({ field: 'zoneId', message: 'Microgrid zone is required.' });
  } else if (typeof rawZone === 'number' && Number.isSafeInteger(rawZone) && rawZone >= 1) {
    zoneId = rawZone;
  } else if (typeof rawZone === 'string' && /^[1-9]\d*$/.test(rawZone.trim()) && Number.isSafeInteger(Number(rawZone.trim()))) {
    zoneId = Number(rawZone.trim());
  } else {
    errors.push({ field: 'zoneId', message: 'Zone must be a positive whole number.' });
  }

  if (errors.length > 0) throw new ValidationError(errors);
  return { name, email, role, zoneId };
}
