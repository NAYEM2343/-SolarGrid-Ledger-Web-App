import { createMockStore } from './createMockStore.js';
import { meterReadingsSeed } from './seedData.js';

/**
 * Repository interface (mirror this exactly in the future
 * repositories/mysql/readingsRepository.js, as async functions):
 *   list(filters?): MeterReading[]
 *   getById(id: number): MeterReading | undefined
 *   create(data): MeterReading
 *   update(id, patch): MeterReading | undefined
 *   remove(id): boolean
 *   reset(): void   // dev/test only
 */
const store = createMockStore('meterReadings', meterReadingsSeed);

function list({ zoneId, participantId, verifiedOnly, from, to } = {}) {
  return store.list((r) => {
    if (zoneId !== undefined && r.zoneId !== zoneId) return false;
    if (participantId !== undefined && r.participantId !== participantId) return false;
    if (verifiedOnly && !r.verified) return false;
    if (from && r.recordedAt < from) return false;
    if (to && r.recordedAt > to) return false;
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
