/**
 * Mock unit of work for trades, ledger and idempotency records.
 *
 * NOT A DATABASE TRANSACTION. Task 13 replaces this with a MySQL transaction.
 *
 * transaction(fn):
 *   1. runs inside listingPort.runExclusive(...)  -> serialized with every other listing writer
 *   2. clones trade-owned state into a draft; listing changes go to an overlay (never the live rows)
 *   3. runs fn(tx); any throw/reject discards draft + overlay, so committed state is untouched
 *   4. commit = write overlay rows through the listing port, then swap the draft in, with no await between
 *
 * listingPort (bind to mockMarketplaceRepository in the real repo):
 *   runExclusive(work) -> Promise   existing serializer
 *   read(id)  -> row | null          returns a COPY of the stored listing row
 *   write(id, row) -> void           replaces the stored row; must be synchronous and must not throw
 */
export function createMockTradeStore({ listingPort }) {
  let committed = { trades: new Map(), ledger: [], idempotency: new Map() };
  const faults = new Map();
  const fire = (name) => {
    const f = faults.get(name);
    if (f) throw f;
  };

  const tradeRepo = (state) => ({
    insert(t) {
      fire('trades.insert');
      if (state.trades.has(t.id)) throw new Error(`duplicate trade id ${t.id}`);
      state.trades.set(t.id, { ...t });
    },
    get: (id) => (state.trades.has(id) ? { ...state.trades.get(id) } : null),
    list(actorId, { role, limit, offset }) {
      return [...state.trades.values()]
        .filter((t) => (actorId === null ? true : role === 'buyer' ? t.buyerId === actorId : role === 'seller' ? t.sellerId === actorId : t.buyerId === actorId || t.sellerId === actorId))
        .reverse()
        .slice(offset, offset + limit)
        .map((t) => ({ ...t }));
    },
  });

  const ledgerRepo = (state) => ({
    append(e) {
      fire('ledger.append');
      state.ledger.push({ ...e });
    },
    forActor(actorId) {
      return state.ledger.filter((e) => actorId === null || e.buyerId === actorId || e.sellerId === actorId).map((e) => ({ ...e }));
    },
  });

  const idemRepo = (state) => ({
    get: (buyerId, key) => (state.idempotency.has(`${buyerId}::${key}`) ? { ...state.idempotency.get(`${buyerId}::${key}`) } : null),
    put(buyerId, key, rec) {
      fire('idempotency.put');
      state.idempotency.set(`${buyerId}::${key}`, { ...rec });
    },
  });

  return {
    transaction(fn) {
      return listingPort.runExclusive(async () => {
        const draft = structuredClone(committed);
        const overlay = new Map();
        const tx = {
          listings: {
            get: (id) => (overlay.has(id) ? { ...overlay.get(id) } : listingPort.read(id)),
            set(id, row) {
              fire('listings.set');
              overlay.set(id, { ...row });
            },
          },
          trades: tradeRepo(draft),
          ledger: ledgerRepo(draft),
          idempotency: idemRepo(draft),
        };
        const result = await fn(tx);
        fire('commit'); // last point where a failure still leaves everything untouched
        for (const [id, row] of overlay) listingPort.write(id, row);
        committed = draft;
        return result;
      });
    },

    /** Read-only view of committed trade-owned state; listings come from the live port. */
    read(fn) {
      const snap = structuredClone(committed);
      return fn({
        listings: { get: (id) => listingPort.read(id) },
        trades: tradeRepo(snap),
        ledger: ledgerRepo(snap),
      });
    },

    // test helpers
    snapshot: () => structuredClone(committed),
    setFault: (name, err) => faults.set(name, err),
    clearFaults: () => faults.clear(),
  };
}
