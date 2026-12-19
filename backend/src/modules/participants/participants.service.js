import participantsRepository from '../../repositories/mock/participantsRepository.js';
import readingsRepository from '../../repositories/mock/readingsRepository.js';
import { ApiError } from '../../shared/apiResponse.js';
import { round2, sum } from '../../shared/number.js';
import { CO2_KG_PER_GENERATED_KWH, CO2_ESTIMATE_USES_VERIFIED_READINGS_ONLY } from '../../shared/constants.js';

export function listParticipants(filters) {
  return participantsRepository.list(filters);
}

/**
 * The single place every other domain service should go through to confirm
 * a participantId reference is valid before using it (FK-style validation
 * done in the service layer, never left to the database alone).
 * @throws {ApiError} 404 PARTICIPANT_NOT_FOUND if no such participant
 */
export function getParticipantOrThrow(id) {
  const participant = participantsRepository.getById(id);
  if (!participant) {
    throw new ApiError(`Participant ${id} was not found.`, { status: 404, code: 'PARTICIPANT_NOT_FOUND' });
  }
  return participant;
}

/**
 * Participant profile = base record + CO2 estimate derived from THEIR OWN
 * verified meter readings only (see shared/constants.js for that decision).
 */
export function getParticipantProfile(id) {
  const participant = getParticipantOrThrow(id);
  const readings = readingsRepository.list({
    participantId: id,
    verifiedOnly: CO2_ESTIMATE_USES_VERIFIED_READINGS_ONLY,
  });

  const totalGeneratedKwh = round2(sum(readings.map((r) => r.generatedKwh)));
  const totalConsumedKwh = round2(sum(readings.map((r) => r.consumedKwh)));

  return {
    ...participant,
    totalGeneratedKwh,
    totalConsumedKwh,
    netSurplusKwh: round2(totalGeneratedKwh - totalConsumedKwh),
    estimatedCo2OffsetKg: round2(totalGeneratedKwh * CO2_KG_PER_GENERATED_KWH),
    verifiedReadingCount: readings.length,
  };
}
