/**
 * Mock unit of work for trades, ledger, idempotency records, and wallet balances.
 *
 * NOT A DATABASE TRANSACTION. Task 13 replaces this with a MySQL transaction.
 *
 * transaction(fn):
 *   1. runs inside listingPort.runExclusive(...)  -> serialized with every other listing writer
 *   2. clones trade-owned state into a draft; listing and wallet changes go to overlays
 *   3. runs fn(tx); any throw/reject discards draft + overlays, so committed state is untouched
 *   4. commit = write overlay rows through the ports, then swap the draft in, with no await between
 */
export function createMockTradeStore({
  listingPort,
  walletPort = null,
  walletTxPort = null,
  initialTrades = [],
  initialLedger = [],
}) {
  const tradeMap = new Map();
  for (const t of initialTrades) {
    tradeMap.set(t.id, { ...t });
  }
  let committed = {
    trades: tradeMap,
    ledger: initialLedger.map((e) => ({ ...e })),
    idempotency: new Map(),
  };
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
        .filter((t) =>
          actorId === null
            ? true
            : role === 'buyer'
              ? t.buyerId === actorId
              : role === 'seller'
                ? t.sellerId === actorId
                : t.buyerId === actorId || t.sellerId === actorId,
        )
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
    getById(id) {
      const found = state.ledger.find(
        (e) => String(e.id) === String(id) || String(e.tradeId) === String(id),
      );
      return found ? { ...found } : null;
    },
    getEntryById(id) {
      const found = state.ledger.find((e) => String(e.id) === String(id));
      return found ? { ...found } : null;
    },
    hasReversal(ledgerId) {
      return state.ledger.some(
        (e) => e.entryType === 'REVERSAL' && String(e.reversesLedgerId) === String(ledgerId),
      );
    },
    forActor(actorId) {
      return state.ledger
        .filter((e) => actorId === null || e.buyerId === actorId || e.sellerId === actorId)
        .map((e) => ({ ...e }));
    },
    all() {
      return state.ledger.map((e) => ({ ...e }));
    },
  });

  const idemRepo = (state) => ({
    get: (buyerId, key) =>
      state.idempotency.has(`${buyerId}::${key}`)
        ? { ...state.idempotency.get(`${buyerId}::${key}`) }
        : null,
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
        const walletOverlay = new Map();
        const walletTxDraft = [];
        const tx = {
          listings: {
            get: (id) => (overlay.has(id) ? { ...overlay.get(id) } : listingPort.read(id)),
            set(id, row) {
              fire('listings.set');
              overlay.set(id, { ...row });
            },
          },
          wallets: walletPort
            ? {
                get: (id) => {
                  const key = String(id);
                  if (walletOverlay.has(key)) return walletOverlay.get(key);
                  return walletPort.readBalance(id);
                },
                set(id, balance) {
                  fire('wallets.set');
                  walletOverlay.set(String(id), Number(balance));
                },
                appendTx(entry) {
                  walletTxDraft.push({ ...entry });
                },
              }
            : null,
          trades: tradeRepo(draft),
          ledger: ledgerRepo(draft),
          idempotency: idemRepo(draft),
        };
        const result = await fn(tx);
        fire('commit'); // last point where a failure still leaves everything untouched
        for (const [id, row] of overlay) listingPort.write(id, row);
        if (walletPort) {
          for (const [id, bal] of walletOverlay) walletPort.writeBalance(id, bal);
        }
        if (walletTxPort && walletTxDraft.length > 0) {
          walletTxPort.append(walletTxDraft);
        }
        committed = draft;
        return result;
      });
    },

    /** Read-only view of committed trade-owned state; listings come from the live port. */
    read(fn) {
      const snap = structuredClone(committed);
      return fn({
        listings: { get: (id) => listingPort.read(id) },
        wallets: walletPort
          ? { get: (id) => walletPort.readBalance(id) }
          : null,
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
