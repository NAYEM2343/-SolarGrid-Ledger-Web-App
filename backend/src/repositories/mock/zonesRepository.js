import { createMockStore } from './createMockStore.js';
import { zonesSeed } from './seedData.js';

/**
 * Repository interface (mirror this exactly in the future
 * repositories/mysql/zonesRepository.js, as async functions):
 *   list(): Zone[]
 *   getById(id: number): Zone | undefined
 *   create(data): Zone
 *   update(id, patch): Zone | undefined
 *   remove(id): boolean
 *   reset(): void   // dev/test only
 */
const store = createMockStore('zones', zonesSeed);

export default {
  list: () => store.list(),
  getById: (id) => store.getById(id),
  create: (data) => store.create(data),
  update: (id, patch) => store.update(id, patch),
  remove: (id) => store.remove(id),
  reset: () => store.reset(),
};
