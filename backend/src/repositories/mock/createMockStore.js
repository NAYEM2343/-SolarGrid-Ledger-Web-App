/**
 * Generic in-memory table factory backing every mock repository.
 *
 * Why this exists: requirement is that route handlers (and even repository
 * callers in general) can never reach in and mutate the stored records
 * directly. This factory is the ONLY place that holds a live reference to
 * the array. Every method here takes a deep clone in and hands a deep clone
 * out, so a caller can freely mutate the object it received without ever
 * touching what's stored.
 *
 * IMPORTANT — DEVELOPMENT-ONLY, IN-MEMORY DATA:
 * All data created through `create`/`update`/`remove` lives only in this
 * process's memory. It is NOT persisted anywhere. Restarting the server
 * (npm run dev / npm start) throws away every change and restores the
 * original seed data the next time `reset()` runs (reset() is also called
 * once automatically when the store is first created). Do not rely on this
 * layer surviving a restart — that is exactly what the later MySQL
 * repositories (backend/src/repositories/mysql/, not implemented yet) are
 * for.
 *
 * Future-compatibility note: every method here is intentionally named and
 * shaped (list/getById/create/update/remove/reset) to match the interface a
 * future `repositories/mysql/<domain>Repository.js` module should implement
 * — same function names, same return shapes, `async` there instead of
 * synchronous here. Domain repositories and services built against this
 * interface should need no changes beyond swapping the import once MySQL
 * repositories exist.
 */

function clone(value) {
  // structuredClone is available in Node >= 17 and handles Dates, nested
  // objects/arrays, etc. without the JSON.stringify edge cases.
  return value === undefined ? value : structuredClone(value);
}

/**
 * @param {string} tableName - used only in error/debug messages.
 * @param {Array<object>} seedRecords - initial records; each MUST have a
 *   numeric `id`. The array and its objects are never mutated by this
 *   factory — they're cloned on every reset().
 */
export function createMockStore(tableName, seedRecords) {
  if (!Array.isArray(seedRecords) || seedRecords.some((r) => typeof r.id !== 'number')) {
    throw new Error(`createMockStore("${tableName}"): seedRecords must be an array of objects each with a numeric "id".`);
  }

  // Private, closed-over state — not exported, not reachable from outside.
  let records = [];
  let nextId = 1;

  function reset() {
    records = clone(seedRecords);
    const maxSeedId = records.reduce((max, r) => Math.max(max, r.id), 0);
    nextId = maxSeedId + 1;
  }

  reset(); // populate on first use

  return {
    tableName,

    /**
     * @param {(record: object) => boolean} [predicate] optional filter
     * @returns {object[]} deep-cloned, optionally filtered records
     */
    list(predicate) {
      const source = clone(records);
      return typeof predicate === 'function' ? source.filter(predicate) : source;
    },

    /**
     * @param {number} id
     * @returns {object|undefined} a deep clone of the record, or undefined
     */
    getById(id) {
      const found = records.find((r) => r.id === id);
      return clone(found);
    },

    /**
     * @param {object} data - fields for the new record (no `id` needed/used)
     * @returns {object} the deep-cloned, newly stored record (with id,
     *   createdAt, updatedAt stamped on)
     */
    create(data) {
      const now = new Date().toISOString();
      const record = {
        ...clone(data),
        id: nextId++,
        createdAt: now,
        updatedAt: now,
      };
      records.push(record);
      return clone(record);
    },

    /**
     * @param {number} id
     * @param {object} patch - fields to shallow-merge onto the record
     * @returns {object|undefined} the updated, deep-cloned record, or
     *   undefined if no record with that id exists
     */
    update(id, patch) {
      const index = records.findIndex((r) => r.id === id);
      if (index === -1) return undefined;
      const updated = {
        ...records[index],
        ...clone(patch),
        id, // id is never changeable via patch
        updatedAt: new Date().toISOString(),
      };
      records[index] = updated;
      return clone(updated);
    },

    /**
     * @param {number} id
     * @returns {boolean} true if a record was removed, false if not found
     */
    remove(id) {
      const index = records.findIndex((r) => r.id === id);
      if (index === -1) return false;
      records.splice(index, 1);
      return true;
    },

    /**
     * Restore this table to its original seed data. Intended for
     * development/test use only (see devReset module + module docstring
     * above) — never expose this in a production build.
     */
    reset,

    /** @returns {number} current record count, for quick sanity checks */
    count() {
      return records.length;
    },
  };
}
