import { createMockStore } from './createMockStore.js';
import { energyListingsSeed } from './seedData.js';

/**
 * Repository interface (mirror this exactly in the future
 * repositories/mysql/listingsRepository.js, as async functions):
 *   list(filters?): EnergyListing[]
 *   getById(id: number): EnergyListing | undefined
 *   create(data): EnergyListing
 *   update(id, patch): EnergyListing | undefined
 *   remove(id): boolean
 *   reset(): void   // dev/test only
 *
 * There is no separate "cancel()" repository method: cancelling is a
 * business rule (only an OPEN listing may be cancelled, and cancelling is
 * really "update status to cancelled"), so it belongs in
 * modules/listings/listings.service.js, built on top of this repository's
 * plain update().
 */
const store = createMockStore('energyListings', energyListingsSeed);

function list({ zoneId, sellerId, status } = {}) {
  return store.list((l) => {
    if (zoneId !== undefined && l.zoneId !== zoneId) return false;
    if (sellerId !== undefined && l.sellerId !== sellerId) return false;
    if (status !== undefined && l.status !== status) return false;
    return true;
  });
}

export default {
  list,
  getById: (id) => store.getById(id),
  create: (data) => store.create(data),
  update: (id, patch) => store.update(id, patch),
  remove: (id) => store.remove(id),
  reset: () => store.reset(),
};
