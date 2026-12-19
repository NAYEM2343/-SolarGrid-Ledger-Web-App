import readingsRepository from '../../repositories/mock/readingsRepository.js';
import { getParticipantOrThrow } from '../participants/participants.service.js';
import { getZoneOrThrow } from '../zones/zones.service.js';
import { ApiError } from '../../shared/apiResponse.js';
import {
  createValidationCollector,
  isInteger,
  isNonNegativeFiniteNumber,
  isIsoDateString,
} from '../../shared/validate.js';
import { PARTICIPANT_ROLES } from '../../shared/constants.js';

export function listReadings(filters = {}) {
  // Validate any referenced ids up front so a bad filter fails with a clear
  // 404 instead of silently returning an empty list.
  if (filters.zoneId !== undefined) getZoneOrThrow(filters.zoneId);
  if (filters.participantId !== undefined) getParticipantOrThrow(filters.participantId);
  return readingsRepository.list(filters);
}

export function getReadingOrThrow(id) {
  const reading = readingsRepository.getById(id);
  if (!reading) {
    throw new ApiError(`Meter reading ${id} was not found.`, { status: 404, code: 'READING_NOT_FOUND' });
  }
  return reading;
}

/**
 * Creates a meter reading after validating:
 *  - participantId references a real participant (service-layer FK check)
 *  - the reporting participant actually belongs to a zone (operators,
 *    whose zoneId is null, cannot submit meter readings)
 *  - zoneId, if supplied, matches that participant's own zone — a reading
 *    can't be attributed to a zone the participant doesn't belong to
 *  - generatedKwh / consumedKwh are non-negative numbers
 *  - batterySocPercent, if supplied, is 0–100 or null
 *  - recordedAt is a valid ISO date string
 */
export function createReading(data = {}) {
  const v = createValidationCollector();

  if (!isInteger(data.participantId)) {
    v.addError('participantId', 'is required and must be an integer.');
  }
  if (!isNonNegativeFiniteNumber(data.generatedKwh)) {
    v.addError('generatedKwh', 'is required and must be a number >= 0.');
  }
  if (!isNonNegativeFiniteNumber(data.consumedKwh)) {
    v.addError('consumedKwh', 'is required and must be a number >= 0.');
  }
  if (
    data.batterySocPercent !== null &&
    data.batterySocPercent !== undefined &&
    !(typeof data.batterySocPercent === 'number' && data.batterySocPercent >= 0 && data.batterySocPercent <= 100)
  ) {
    v.addError('batterySocPercent', 'must be null or a number between 0 and 100.');
  }
  if (!isIsoDateString(data.recordedAt)) {
    v.addError('recordedAt', 'is required and must be a valid ISO 8601 date string.');
  }
  v.throwIfErrors();

  // Cross-reference checks (participant must exist before we can know its zone).
  const participant = getParticipantOrThrow(data.participantId);

  if (participant.role === PARTICIPANT_ROLES.OPERATOR || participant.zoneId === null) {
    throw new ApiError('Operators are not attached to a zone and cannot submit meter readings.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'participantId', message: 'participant has no zone to report a reading for.' }],
    });
  }

  if (data.zoneId !== undefined && data.zoneId !== participant.zoneId) {
    throw new ApiError('zoneId does not match the reporting participant\'s own zone.', {
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'zoneId', message: `must equal the participant's zoneId (${participant.zoneId}).` }],
    });
  }

  return readingsRepository.create({
    participantId: participant.id,
    zoneId: participant.zoneId,
    generatedKwh: data.generatedKwh,
    consumedKwh: data.consumedKwh,
    batterySocPercent: data.batterySocPercent ?? null,
    verified: false, // new readings always start unverified
    recordedAt: data.recordedAt,
  });
}
