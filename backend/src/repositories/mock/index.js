import zonesRepository from './zonesRepository.js';
import participantsRepository from './participantsRepository.js';
import readingsRepository from './readingsRepository.js';
import listingsRepository from './listingsRepository.js';
import ledgerRepository from './ledgerRepository.js';

/**
 * Single import point for every mock repository, plus a development/test
 * -only helper to restore ALL five tables back to their original seed data
 * in one call (e.g. between test files, or via the dev-only reset route in
 * modules/dev/dev.routes.js).
 *
 * Reminder: none of this persists. A process restart already resets every
 * table to its seed state on its own, because createMockStore() calls
 * reset() once when each module is first imported.
 */
export function resetAllMockData() {
  zonesRepository.reset();
  participantsRepository.reset();
  readingsRepository.reset();
  listingsRepository.reset();
  ledgerRepository.reset();
}

export {
  zonesRepository,
  participantsRepository,
  readingsRepository,
  listingsRepository,
  ledgerRepository,
};
