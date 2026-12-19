import { createMockStore } from './createMockStore.js';
import { energyLedgerSeed } from './seedData.js';

/**
 * Repository interface (mirror this exactly in the future
 * repositories/mysql/ledgerRepository.js, as async functions):
 *   list(filters?): EnergyLedgerEntry[]
 *   getById(id: number): EnergyLedgerEntry | undefined
 *   create(data): EnergyLedgerEntry
 *   update(id, patch): EnergyLedgerEntry | undefined
 *   reset(): void   // dev/test only
 *
 * No remove(): ledger entries are an audit trail and are never deleted,
 * even for a reversed/disputed trade — see LEDGER_STATUSES.
 */
const store = createMockStore('energyLedger', energyLedgerSeed);

function list({ zoneId, buyerId, sellerId, listingId, status } = {}) {
  return store.list((entry) => {
    if (zoneId !== undefined && entry.zoneId !== zoneId) return false;
    if (buyerId !== undefined && entry.buyerId !== buyerId) return false;
    if (sellerId !== undefined && entry.sellerId !== sellerId) return false;
    if (listingId !== undefined && entry.listingId !== listingId) return false;
    if (status !== undefined && entry.status !== status) return false;
    return true;
  });
}

export default {
  list,
  getById: (id) => store.getById(id),
  create: (data) => store.create(data),
  update: (id, patch) => store.update(id, patch),
  reset: () => store.reset(),
};
