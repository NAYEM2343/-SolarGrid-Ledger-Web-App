import { createMockStore } from './createMockStore.js';
import { participantsSeed } from './seedData.js';

/**
 * Repository interface (mirror this exactly in the future
 * repositories/mysql/participantsRepository.js, as async functions):
 *   list(filters?): Participant[]
 *   getById(id: number): Participant | undefined
 *   create(data): Participant
 *   update(id, patch): Participant | undefined
 *   remove(id): boolean
 *   adjustWalletBalance(id, deltaCredits): Participant | undefined
 *   reset(): void   // dev/test only
 */
const store = createMockStore('participants', participantsSeed);

function list({ role, zoneId } = {}) {
  return store.list((p) => {
    if (role !== undefined && p.role !== role) return false;
    if (zoneId !== undefined && p.zoneId !== zoneId) return false;
    return true;
  });
}

/**
 * Applies a signed credit delta to a participant's wallet balance.
 * Returns the updated (cloned) participant, or undefined if not found.
 * Does NOT itself validate sufficient funds — callers (trades.service.js)
 * must validate business rules before calling this.
 */
function adjustWalletBalance(id, deltaCredits) {
  const current = store.getById(id);
  if (!current) return undefined;
  const nextBalance = Math.round((current.walletBalanceCredits + deltaCredits) * 100) / 100;
  return store.update(id, { walletBalanceCredits: nextBalance });
}

export default {
  list,
  getById: (id) => store.getById(id),
  create: (data) => store.create(data),
  update: (id, patch) => store.update(id, patch),
  remove: (id) => store.remove(id),
  adjustWalletBalance,
  reset: () => store.reset(),
};
