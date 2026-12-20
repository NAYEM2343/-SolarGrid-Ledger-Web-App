# Task 08 - P2P trade execution and energy ledger (Express + mock repositories)

SQL/ACID transaction safety is NOT implemented here. It is Task 13.

## Rules applied (from the repo)
- Quantity: kWh, max 3 decimals, compared as integer milli-kWh (`shared/energy.js`).
- Price/total: credits; total = `valueOf(kwh, pricePerKwh)` from `shared/money.js` (single rounding rule). The ledger also stores `totalCents` (integer) for exact summing.
- Buyer = `req.actor` (demo identity). Seller = listing row. Client sends only `listingId` + `quantityKwh`.
- Self-trade forbidden. Operators are read-only (cannot buy) - ASSUMPTION, confirm.
- Listing statuses used: `open` -> `filled` at zero remaining; `cancelled`, `filled` and derived `expired` are unavailable.
- No wallet/balance check: not in the business rules. Deferred.

## Endpoints
| Method | Path | Notes |
|---|---|---|
| POST | /api/trades/quote | indicative, writes nothing |
| POST | /api/trades | needs `Idempotency-Key`; 201 new, 200 replay |
| GET | /api/trades | caller's history (`role`, `limit`, `offset`); operator sees all |
| GET | /api/trades/:tradeId | parties/operator; others 404 |
| GET | /api/ledger | caller's entries + summary; operator: all entries, no summary |

## Idempotency
Key per buyer, stored with fingerprint `listingId|milliKwh`. Same key+payload returns the original trade; same key+different payload is 409. Failed trades store nothing, so the key is not burned.

## Mock limitations
`mockTradeStore.transaction` runs inside the listing repository's `runExclusive`, stages changes in a clone/overlay, and commits with no await between the listing write and the state swap. This is atomic only from the application's view, inside ONE Node process. There is no durability, crash safety, multi-process safety, row locking or isolation levels. The commit step assumes `listingPort.write` is synchronous and does not throw; a throw there could leave a partial update, which a real DB transaction would roll back. Task 13 replaces this with a MySQL transaction (`SELECT ... FOR UPDATE`, guarded `UPDATE ... WHERE remaining >= ?`, `UNIQUE(buyer_id, idempotency_key)`, rollback tests).
