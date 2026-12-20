import { createApp } from '../app.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../repositories/mock/mockMarketplaceRepository.js';
import { buildFixture, silentLogger } from './helpers.js';

export const NOW = new Date('2026-12-19T00:00:00.000Z');
export const H = 'X-Demo-Participant-Id';

// Participants (from helpers.js): 1 P One (prosumer, Alpha), 2 P Two (consumer),
// 3 P Three (prosumer, Alpha), 4 P Four (prosumer, Beta), 5 P Five (consumer, Gamma).
//
// Verified surplus (kWh): P1 13.375, P3 6, P4 -7.5 (deficit).
// Committed to listings at NOW: P1 = 5 + 4 + 2(filled) + 0 = 11 -> available 2.375
//                               P3 = 6 (+0 cancelled)          -> available 0
//                               P4 = no capacity (deficit)
// (Listing 4 for P4 is raw fixture data used only by zone-filter tests.)
export function buildFixtureListings() {
  const row = (id, sellerId, quantityKwh, remainingKwh, pricePerKwh, status, created, expires) => ({
    id,
    sellerId,
    quantityKwh,
    remainingKwh,
    pricePerKwh,
    status,
    createdAt: `${created}T00:00:00.000Z`,
    updatedAt: `${created}T00:00:00.000Z`,
    expiresAt: `${expires}T00:00:00.000Z`,
  });
  return [
    row(1, 1, 5, 5, 8.5, 'open', '2026-12-10', '2026-12-24'),
    row(2, 1, 4, 1, 9.25, 'open', '2026-12-11', '2026-12-22'),
    row(3, 3, 6, 6, 7.75, 'open', '2026-12-12', '2026-12-29'),
    row(4, 4, 3, 3, 6.5, 'open', '2026-12-13', '2026-12-25'),
    row(5, 1, 2, 0, 7.0, 'filled', '2026-12-05', '2026-12-20'),
    row(6, 3, 3, 3, 8.0, 'cancelled', '2026-12-06', '2026-12-20'),
    row(7, 1, 1, 1, 9.0, 'open', '2026-12-07', '2026-12-18'), // lapsed: effectively expired
  ];
}

export function makeMarketApp({ now = { value: NOW } } = {}) {
  const clock = () => new Date(now.value);
  const energy = createMockEnergyRepository({ seed: buildFixture() });
  const marketplace = createMockMarketplaceRepository({
    energyRepository: energy,
    now: NOW,
    seedListings: buildFixtureListings(),
  });
  const app = createApp({
    repository: energy,
    marketplaceRepository: marketplace,
    config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
    clock,
    logger: silentLogger,
  });
  return { app, energy, marketplace, now };
}
