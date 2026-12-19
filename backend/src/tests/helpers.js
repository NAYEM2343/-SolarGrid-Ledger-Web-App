import { createApp } from '../app.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';

// Small hand-computed dataset. Zone 1 deliberately has THREE participants
// and several readings each, so any join-before-aggregate bug would multiply
// its totals. Zone 3 has a participant but no readings at all.
//
// Zone 1 (all):  generated 29.725  consumed 13.55   surplus 16.175  readings 5
// Zone 2 (all):  generated 22      consumed 17.5    surplus 4.5     readings 2
// Zone 3 (all):  generated 0       consumed 0       surplus 0       readings 0
// Totals (all):  generated 51.725  consumed 31.05   surplus 20.675  readings 7
export function buildFixture() {
  return {
    zones: [
      { id: 1, name: 'Alpha', location: 'North (test)', capacityKw: 100, gridStatus: 'online' },
      { id: 2, name: 'Beta', location: 'South (test)', capacityKw: 80, gridStatus: 'degraded' },
      { id: 3, name: 'Gamma', location: 'East (test)', capacityKw: 60, gridStatus: 'offline' },
    ],
    participants: [
      { id: 1, name: 'P One', role: 'prosumer', zoneId: 1 },
      { id: 2, name: 'P Two', role: 'consumer', zoneId: 1 },
      { id: 3, name: 'P Three', role: 'prosumer', zoneId: 1 },
      { id: 4, name: 'P Four', role: 'prosumer', zoneId: 2 },
      { id: 5, name: 'P Five', role: 'consumer', zoneId: 3 },
    ],
    readings: [
      { id: 1, participantId: 1, recordedAt: '2026-12-01T10:00:00.000Z', generatedKwh: 10.5, consumedKwh: 4.25, batteryStateOfChargePct: 80, verificationStatus: 'verified' },
      { id: 2, participantId: 1, recordedAt: '2026-12-02T10:00:00.000Z', generatedKwh: 12.125, consumedKwh: 5, batteryStateOfChargePct: 75, verificationStatus: 'verified' },
      { id: 3, participantId: 2, recordedAt: '2026-12-02T12:00:00.000Z', generatedKwh: 0, consumedKwh: 3.1, batteryStateOfChargePct: null, verificationStatus: 'verified' },
      { id: 4, participantId: 3, recordedAt: '2026-12-03T09:00:00.000Z', generatedKwh: 0.1, consumedKwh: 0.2, batteryStateOfChargePct: null, verificationStatus: 'unverified' },
      { id: 5, participantId: 3, recordedAt: '2026-12-03T23:59:59.999Z', generatedKwh: 7, consumedKwh: 1, batteryStateOfChargePct: null, verificationStatus: 'verified' },
      { id: 6, participantId: 4, recordedAt: '2026-12-04T00:00:00.000Z', generatedKwh: 2, consumedKwh: 9.5, batteryStateOfChargePct: 40, verificationStatus: 'verified' },
      { id: 7, participantId: 4, recordedAt: '2026-12-05T08:00:00.000Z', generatedKwh: 20, consumedKwh: 8, batteryStateOfChargePct: 55, verificationStatus: 'unverified' },
    ],
  };
}

export const silentLogger = { error() {} };

export function makeApp({ clock, repository } = {}) {
  const repo = repository ?? createMockEnergyRepository({ seed: buildFixture() });
  const app = createApp({
    repository: repo,
    config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
    clock: clock ?? (() => new Date('2026-12-19T00:00:00.000Z')),
    logger: silentLogger,
  });
  return { app, repository: repo };
}
