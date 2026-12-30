import { describe, expect, it } from 'vitest';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../repositories/mock/mockMarketplaceRepository.js';
import { buildSeedListings } from '../repositories/mock/seedListings.js';

describe('demonstration marketplace seed', () => {
  const now = new Date('2026-12-19T00:00:00.000Z');
  const energy = createMockEnergyRepository();
  const marketplace = createMockMarketplaceRepository({ energyRepository: energy, now });

  it('never lists more than each seller\'s verified surplus', async () => {
    const sellers = new Set(buildSeedListings(now).map((l) => l.sellerId));
    for (const sellerId of sellers) {
      const { verifiedSurplusKwh, committedKwh } = await marketplace.getListingCapacity(sellerId, { now });
      expect(verifiedSurplusKwh - committedKwh, `seller ${sellerId}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('only uses prosumers as sellers', async () => {
    const participants = await energy.listParticipants();
    for (const listing of buildSeedListings(now)) {
      expect(participants.find((p) => p.id === listing.sellerId).role).toBe('prosumer');
    }
  });

  it('shows every lifecycle status so each UI state can be demonstrated', async () => {
    const { items } = await marketplace.findListings({ sort: 'newest', page: 1, limit: 100, now });
    expect(new Set(items.map((l) => l.status))).toEqual(new Set(['open', 'filled', 'cancelled', 'expired']));
  });

  it('keeps remaining within [0, quantity] and prices within the allowed range', () => {
    for (const l of buildSeedListings(now)) {
      expect(l.remainingKwh).toBeGreaterThanOrEqual(0);
      expect(l.remainingKwh).toBeLessThanOrEqual(l.quantityKwh);
      expect(l.pricePerKwh).toBeGreaterThanOrEqual(4.63);
      expect(l.pricePerKwh).toBeLessThanOrEqual(17.35);
    }
  });
});
