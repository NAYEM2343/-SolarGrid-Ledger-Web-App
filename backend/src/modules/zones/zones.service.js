import zonesRepository from '../../repositories/mock/zonesRepository.js';
import readingsRepository from '../../repositories/mock/readingsRepository.js';
import participantsRepository from '../../repositories/mock/participantsRepository.js';
import { ApiError } from '../../shared/apiResponse.js';
import { round2, sum } from '../../shared/number.js';
import { CO2_KG_PER_GENERATED_KWH, CO2_ESTIMATE_USES_VERIFIED_READINGS_ONLY } from '../../shared/constants.js';

export function listZones() {
  return zonesRepository.list();
}

/**
 * @throws {ApiError} 404 ZONE_NOT_FOUND if no such zone
 */
export function getZoneOrThrow(id) {
  const zone = zonesRepository.getById(id);
  if (!zone) {
    throw new ApiError(`Zone ${id} was not found.`, { status: 404, code: 'ZONE_NOT_FOUND' });
  }
  return zone;
}

/**
 * Per-zone energy summary. README design check: "Aggregate meter readings
 * before joining other one-to-many relationships in zone summaries to
 * avoid multiplying totals." This mock implementation naturally avoids that
 * trap by computing the readings aggregate and the participant count as two
 * independent passes over two separate collections, never via a join that
 * could duplicate rows — the same shape the future MySQL version (aggregate
 * subquery per table, joined once at the end) should preserve.
 */
export function getZoneSummaries() {
  const zones = zonesRepository.list();
  const verifiedReadings = readingsRepository.list({ verifiedOnly: CO2_ESTIMATE_USES_VERIFIED_READINGS_ONLY });
  const participants = participantsRepository.list();

  return zones.map((zone) => {
    const zoneReadings = verifiedReadings.filter((r) => r.zoneId === zone.id);
    const totalGeneratedKwh = round2(sum(zoneReadings.map((r) => r.generatedKwh)));
    const totalConsumedKwh = round2(sum(zoneReadings.map((r) => r.consumedKwh)));
    const participantCount = participants.filter((p) => p.zoneId === zone.id).length;

    return {
      ...zone,
      totalGeneratedKwh,
      totalConsumedKwh,
      netSurplusKwh: round2(totalGeneratedKwh - totalConsumedKwh),
      estimatedCo2OffsetKg: round2(totalGeneratedKwh * CO2_KG_PER_GENERATED_KWH),
      participantCount,
      verifiedReadingCount: zoneReadings.length,
    };
  });
}

export function getZoneSummaryOrThrow(id) {
  const summary = getZoneSummaries().find((z) => z.id === id);
  if (!summary) {
    throw new ApiError(`Zone ${id} was not found.`, { status: 404, code: 'ZONE_NOT_FOUND' });
  }
  return summary;
}
