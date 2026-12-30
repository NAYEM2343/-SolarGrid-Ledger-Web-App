import { describe, expect, it } from 'vitest';
import { createListingsService } from '../modules/listings/listings.service.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../repositories/mock/mockMarketplaceRepository.js';
import { buildFixture } from './helpers.js';
import { buildFixtureListings, NOW } from './marketHelpers.js';

// HTTP requests in tests finish one at a time, so they cannot prove that
// read-check-write sequences are atomic. These calls go straight to the
// service so the awaits genuinely interleave.
function build() {
  const base = buildFixture();
  const readings = base.readings.map((r) => ({
    ...r,
    recordedAt: r.recordedAt.replace(/2026-12-0(\d)/, (_, d) => `2026-12-${String(Number(d) + 12).padStart(2, '0')}`),
  }));
  const energy = createMockEnergyRepository({ seed: { ...base, readings } });
  const marketplace = createMockMarketplaceRepository({
    energyRepository: energy,
    now: NOW,
    seedListings: buildFixtureListings(),
  });
  const service = createListingsService({ marketplaceRepository: marketplace, clock: () => NOW });
  return { energy, marketplace, service };
}

const settle = (promises) => Promise.allSettled(promises);

describe('listing writes are atomic under concurrency', () => {
  it('cannot create more listed energy than the seller\'s available surplus', async () => {
    const { energy, marketplace, service } = build();
    const seller = await energy.getParticipantById(1); // 2.375 kWh available
    const input = { quantityKwh: 1, pricePerKwh: 8, expiresAt: '2026-12-25T00:00:00.000Z' };

    const results = await settle(Array.from({ length: 8 }, () => service.create(seller, input)));

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(6);
    expect(rejected.every((r) => r.reason.code === 'INSUFFICIENT_SURPLUS')).toBe(true);
    expect((await marketplace.getListingCapacity(1, { now: NOW })).availableKwh).toBe(0.375);
  });

  it('lets only one of two simultaneous cancels succeed', async () => {
    const { energy, service } = build();
    const seller = await energy.getParticipantById(1);

    const results = await settle([service.cancel(1, seller), service.cancel(1, seller)]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected').reason.code).toBe('LISTING_NOT_OPEN');
  });

  it('does not let an edit slip in after a cancel that ran first', async () => {
    const { energy, service } = build();
    const seller = await energy.getParticipantById(1);

    const [cancelled, edited] = await settle([
      service.cancel(1, seller),
      service.update(1, seller, { pricePerKwh: 1 }),
    ]);

    expect(cancelled.status).toBe('fulfilled');
    expect(edited.status).toBe('rejected');
    expect(edited.reason.code).toBe('LISTING_NOT_OPEN');
  });
});
