# SolarGrid Ledger — Architecture

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App
Companion documents: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md), [API_CONTRACT.md](API_CONTRACT.md), [DATA_MODEL.md](DATA_MODEL.md), [DECISIONS.md](DECISIONS.md). Earlier planning: [architecture/00-master-plan.md](architecture/00-master-plan.md), [conventions.md](conventions.md).

Stack (fixed): React + Vite + JavaScript (ES modules) · Node.js + Express (ES modules) · MySQL 8.4 + `mysql2` with raw parameterized SQL (database phase) · in-memory mock repositories first. No TypeScript, ORM, Firebase or MongoDB.

---

## 1. Principles

1. **The API contract is the product boundary.** The frontend depends on [API_CONTRACT.md](API_CONTRACT.md) only. Swapping mock for MySQL must not change a request, response, status code or error code.
2. **Business rules live in one place per rule.** Pure rules (validation, rounding, authorisation) live in services and shared utilities. Rules that must be atomic with data changes live behind a repository *port* whose MySQL implementation is a stored procedure / transaction and whose mock implementation is a serialized in-memory operation.
3. **The server is the source of truth** for seller, price, totals, balances, remaining quantity and status.
4. **No floating point for energy or money.** Decimals are strings on the wire and scaled integers in code and `DECIMAL` in SQL.
5. **Append-only audit.** The ledger is only ever inserted into.
6. **The frontend never talks to MySQL** and never computes authoritative totals.

---

## 2. System topology

```mermaid
flowchart LR
  subgraph Browser
    UI[React + Vite SPA]
  end
  subgraph Node[Node.js + Express API]
    MW[Middleware pipeline]
    R[Routes/Controllers]
    S[Services]
    P[Repository ports]
  end
  M[(Mock store in memory)]
  D[(MySQL 8.4)]
  UI -- "HTTPS/JSON /api, X-Participant-Id" --> MW --> R --> S --> P
  P -. "DATA_SOURCE=mock" .-> M
  P -. "DATA_SOURCE=mysql" .-> D
```

Local development: Vite dev server (`http://localhost:5173`) → Express (`http://localhost:4000`). `VITE_API_BASE_URL` points the SPA at the API; `CORS_ORIGIN` on the API allows the SPA origin.

---

## 3. Backend structure

```
backend/src/
  server.js            process entry (reads config, creates app, listens)
  app.js               createApp(deps) — Express app factory, no listen (testable)
  config/              env loading, validated settings, constants
  middleware/          requestId, security headers, cors, body limit, logging, actor, validate, notFound, errorHandler
  shared/              response envelope, DomainError + code→HTTP map, decimal/money/energy utilities, pagination helpers, async wrapper
  modules/<name>/      <name>.routes.js, .controller.js, .service.js, .schema.js
  repositories/
    contracts.js       documented port shapes (JSDoc) + shared error vocabulary
    index.js           factory: DATA_SOURCE → adapter set
    mock/              in-memory store, seed, adapters, mutex, failure-injection hook
    mysql/             pool, row mappers, adapters, error mapping  (database phase)
  tests/               unit, api, contract, concurrency
```

### 3.1 Layer responsibilities

| Layer | Does | Must not |
|---|---|---|
| Route | Maps method + path to a controller; attaches validation and role guards | Contain logic |
| Controller | Reads validated input, calls one service method, shapes the envelope | Touch repositories or SQL |
| Service | Authorisation (role/ownership), derived values, preview computation, orchestration | Import `mysql2` or the mock store; hold state |
| Repository port | Persistence and **atomic multi-row operations**; throws `DomainError` for business-rule failures | Know about HTTP |
| Middleware | Cross-cutting: request id, headers, actor resolution, error mapping | Contain business rules |

### 3.2 Modules and ownership

| Module | Routes | Writes tables | Notes |
|---|---|---|---|
| zones | `/api/zones*` | none (seeded) | Summary aggregates readings before joining. |
| participants | `/api/participants*` | none (seeded) | Profile combines energy totals, listable surplus, CO₂. Wallet is changed only by trades/reversals. |
| readings | `/api/readings*` | `meter_readings` | Create, verify, delete; duplicate guard. |
| listings | `/api/listings*`, `/api/admin/listings/expire-due` | `energy_listings` | Create (surplus-checked), cancel, expire-due. Never changes `remaining_kwh` outside a trade. |
| trades | `/api/trades*` | `energy_ledger`, and through the atomic port `participants.wallet_balance` and `energy_listings.remaining_kwh/status` | The **only** module allowed to move money or energy. |
| analytics | `/api/analytics*` | none | Read-only; backs the SQL-coursework queries. |

---

## 4. Request pipeline

Order of middleware for every request:

1. `requestId` — accept a valid inbound `X-Request-Id` or generate one; set on the response and on the log context.
2. Security headers (`helmet`) and `cors` (allow-list from `CORS_ORIGIN`; never a wildcard).
3. Body parser (`express.json`, limit 16 KB, strict) and content-type check → `MALFORMED_REQUEST` (400).
4. Request logging (`morgan`) — method, path, status, duration, request id. No bodies, no headers other than the request id.
5. `actor` — for non-public routes, load the participant from `X-Participant-Id` → `req.actor` (id, role, zoneId, isActive). Missing/unknown → 401; inactive → 403.
6. Route-level `validate(schema)` — path, query, body, headers. Unknown body fields are rejected. Returns 422 with per-field `details`.
7. Role guard (declared per route from the permission matrix in PRODUCT_BRIEF.md §2.3). Ownership checks that need data (for example "is this my listing?") run in the service.
8. Controller → service → repository.
9. `notFound` (404 `NOT_FOUND`) and `errorHandler`: maps `DomainError.code` → status via one table; unexpected errors become 500 `INTERNAL_ERROR` with a generic message and a logged stack trace keyed by request id.

---

## 5. Repository ports (the mock-to-MySQL contract)

### 5.1 Rules for all ports

- **Return shape.** Canonical domain objects: `camelCase` keys; ids are numbers; energy/money/percent are fixed-scale decimal **strings**; timestamps are ISO-8601 UTC strings; absent values are `null`; enumerations are the exact API strings.
- **Atomicity by contract.** A port method that touches more than one row (or reads-then-writes) is atomic: it either completes entirely or leaves no change. Services never receive a transaction handle, so transaction code cannot leak out of the adapter.
- **Errors.** Business failures are thrown as `DomainError(code, message, details)` using the catalogue in API_CONTRACT.md §1.6. Adapters translate their native failures (unique-key violations, `CHECK` violations, `SIGNAL`s) into those same codes. Unknown failures propagate as ordinary errors.
- **Clock.** "Now" comes from the adapter: an injectable clock in the mock; the database clock (`UTC_TIMESTAMP(3)`) in MySQL. Services never call `Date.now()` for persisted decisions (they may for pre-checks and previews, which are re-checked atomically).
- **Ordering and pagination** follow API_CONTRACT.md exactly, including tie-breakers.
- **No leakage.** Ports return domain objects, never raw rows, and never expose SQL or store internals.

### 5.2 Port catalogue

| Port | Method | Atomic | Description |
|---|---|---|---|
| `zones` | `list({gridStatus})` · `getById(id)` · `summary({zoneId, from, to})` | read | Summary aggregates VERIFIED readings per participant/zone **before** joining. |
| `participants` | `list({q, zoneId, role, isActive, page, pageSize})` · `getById(id)` · `getProfileData(id)` | read | Profile data = verified totals, pending count, wallet, listable surplus. |
| `readings` | `list(filter, paging)` · `summary(filter)` · `getById(id)` | read | |
| | `create(cmd)` | yes | Insert; unique `(participant, interval)` violation → `DUPLICATE_READING`. |
| | `setVerification(id, status, operatorId)` | yes | Only from PENDING; else `READING_FINALIZED`. |
| | `delete(id)` | yes | Only PENDING/REJECTED; else `READING_FINALIZED`. |
| `listings` | `search(filter, paging)` · `getById(id)` | read | Returns **effective** status and derived sold quantity. |
| | `create({sellerId, quantityKwh, pricePerKwh, expiresAt})` | yes | Locks the seller row, computes listable surplus, inserts; `INSUFFICIENT_SURPLUS` / `ZONE_OFFLINE`. |
| | `cancel(id, {actorId, isOperator})` | yes | Guarded transition to CANCELLED; `LISTING_NOT_AVAILABLE`; ownership failure → `FORBIDDEN`. |
| | `expireDue()` | yes | Idempotent; returns count. |
| `trades` | `preview({buyerId, listingId, quantityKwh})` | read | Computes totals and blockers using the same rule list as execute; takes no locks and writes nothing. |
| | `execute({buyerId, listingId, quantityKwh, idempotencyKey})` | **yes** | The atomic trade — §8. Returns `{entry, listing, buyerBalance, replayed}`. |
| | `reverse({ledgerId, operatorId, reason})` | yes | **Stretch.** Atomic compensating entry. |
| `ledger` | `list(filter, paging)` · `getById(id)` | read | Entries include derived effective status. |
| `analytics` | `surplusLeaders(f)` · `unlistedSurplus(f)` · `zoneRevenue(f)` | read | |

### 5.3 Adapter equivalence

Both adapters are built from the same canonical seed data set and must pass the **same contract test suite** (§12). The suite is the definition of "identical behaviour"; a rule is not done until both adapters pass it.

---

## 6. Mock adapter semantics

- One in-memory store object holds arrays/maps for the five tables with auto-increment counters.
- **Serialization:** every mutating port method runs inside one per-store async mutex (a FIFO promise queue). This reproduces row-lock serialization: two concurrent trades on the same listing execute one after the other.
- **Rollback:** a mutating method works on a draft (copy-on-write of the touched records, or an undo log) and publishes it only at the end. Any thrown error discards the draft. This is what makes AC-T4 testable.
- **Constraint parity:** the mock re-implements the unique keys (reading interval, idempotency key), `CHECK` equivalents (non-negative balance, remaining bounds, status/remaining consistency) and foreign-key existence checks, throwing the same `DomainError` codes.
- **Failure injection (tests only):** an optional hook `failAfterStep(n)` is accepted only when `NODE_ENV=test`. It simulates an error between trade steps to prove nothing was persisted.
- **Clock:** injectable; tests freeze and advance time for expiry rules.

---

## 7. MySQL adapter semantics (database phase)

| Concern | Decision |
|---|---|
| Driver | `mysql2/promise` connection **pool**; `multipleStatements` disabled; all values bound with `?` placeholders; identifiers never built from user input (sort tokens map through a fixed allow-list). |
| Types | `decimalNumbers: false` so `DECIMAL` returns strings; `dateStrings: true`; session `time_zone = '+00:00'`; row mappers convert to canonical shapes (fixed scale, ISO strings with `Z`, ids as numbers). |
| Trade | `trades.execute` calls `sp_execute_trade` (one `CALL`). The procedure contains the transaction (`START TRANSACTION … COMMIT`, handler → `ROLLBACK` + `RESIGNAL`). Business failures use `SIGNAL SQLSTATE '45000'` with message `CODE: text`; the adapter parses the code. |
| Other atomic ports | Implemented with explicit `BEGIN … COMMIT` on a dedicated pooled connection (`getConnection`), released in `finally`. |
| Error mapping | `ER_DUP_ENTRY` on the reading key → `DUPLICATE_READING`; `ER_CHECK_CONSTRAINT_VIOLATED` on wallet → `INSUFFICIENT_BALANCE`, on remaining → `INSUFFICIENT_QUANTITY` (indicates a missed pre-check; also logged); `ER_LOCK_DEADLOCK` (1213) and `ER_LOCK_WAIT_TIMEOUT` (1205) → retry (§8.4). |
| Views | Read ports query `v_zone_energy_summary`, `v_listing_effective`, `v_ledger_detail` so the SQL coursework views are used by real pages. |
| Config | `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE` from environment only. Pool size modest (e.g. 10). |

---

## 8. Trade transaction sequence and concurrency strategy

### 8.1 Sequence

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as Express (controller/service)
  participant Port as trades.execute (adapter / sp_execute_trade)
  participant DB as Data (listing, participants, ledger)
  UI->>API: POST /api/trades/execute (Idempotency-Key, X-Participant-Id, {listingId, quantityKwh})
  API->>API: validate shape, resolve actor, role guard (PROSUMER/CONSUMER)
  API->>Port: execute({buyerId=actor, listingId, quantityKwh, idempotencyKey})
  Port->>DB: BEGIN
  Port->>DB: replay check on (buyer, idempotencyKey)
  alt key already used
    Port-->>API: same body? replay result : IDEMPOTENCY_CONFLICT
  else new key
    Port->>DB: lock listing row (FOR UPDATE)
    Port->>DB: lock buyer + seller rows, ascending id order
    Port->>Port: validate rules 4-9 on locked values, compute total
    Port->>DB: guarded debit buyer (balance >= total)
    Port->>DB: credit seller
    Port->>DB: guarded decrement listing (remaining >= qty, available, not expired)
    Port->>DB: INSERT ledger row (TRADE)
    Port->>DB: COMMIT
    Port-->>API: entry, listing, buyerBalance
  end
  API-->>UI: 201 (or 200 replay / 409 / ...)
  Note over Port,DB: any error → ROLLBACK, nothing persisted
```

### 8.2 Steps in the atomic operation

1. **Begin** a transaction (InnoDB default isolation `REPEATABLE READ`; all decisions use *locking* reads, so snapshot staleness does not matter).
2. **Replay check:** look up `(buyer_id, idempotency_key)` in the ledger. Found → compare `listing_id` and `quantity_kwh`; equal → return the stored result as a replay (no writes); different → `IDEMPOTENCY_CONFLICT`.
3. **Lock the listing** row (`SELECT … FOR UPDATE`). Missing → `NOT_FOUND`.
4. **Lock participants** — buyer and seller together in **ascending id order**.
5. **Validate** rules 4–9 of DATA_MODEL.md §6.4 against the locked values; compute `total = ROUND(qty × price, 2)` (`fn_trade_total` in SQL).
6. **Debit buyer** with a guarded update: `balance = balance − total WHERE id = buyer AND balance >= total`. Zero rows affected → `INSUFFICIENT_BALANCE`.
7. **Credit seller.**
8. **Decrement listing** with a guarded update: `remaining = remaining − qty` where `remaining >= qty AND status IN (OPEN, PARTIALLY_FILLED) AND expires_at > now`, setting status to FILLED when the result is 0 else PARTIALLY_FILLED. (MySQL evaluates `SET` assignments left to right, so the status expression must be written so it uses the *pre-update* remaining value, or be computed from the locked value.) Zero rows affected → rollback with the matching code.
9. **Insert the ledger row** (`entry_type = TRADE`, snapshot `unit_price`, `total_amount`, seller's `zone_id`, idempotency key).
10. **Commit.** Any error at any step → **rollback**; nothing persists.

### 8.3 How overselling is prevented (defence in depth)

| Layer | Mechanism |
|---|---|
| 1. Serialization | The listing row lock makes competing buyers of the same listing execute one at a time; each later buyer re-reads the already-decremented `remaining_kwh`. |
| 2. Guarded update | `UPDATE … WHERE remaining_kwh >= ?` makes the decrement itself conditional; the affected-row count is checked. |
| 3. Database constraints | `CHECK (remaining_kwh >= 0 AND remaining_kwh <= quantity_kwh)` and `CHECK (wallet_balance >= 0)` make an invalid state impossible even if code is wrong. |
| 4. Tests | AC-T5: ≥ 10 concurrent buyers against one listing, repeated; total sold ≤ quantity, no negative balance, invariants I1–I4 hold. Runs on both adapters. |

### 8.4 Deadlock avoidance and retry

- **Global lock order:** listing → participants (ascending id) → insert ledger. Listing creation locks only the seller participant row and inserts a new row; cancellation locks only the listing; reversal locks the participants involved in ascending id order. No operation takes locks against this order.
- If a deadlock (1213) or lock wait timeout (1205) still occurs, the adapter rolls back and **retries up to 2 times** with short jittered backoff, then returns 503 `CONCURRENCY_CONFLICT`. Retried attempts are safe because they are atomic and idempotent by key.

### 8.5 How duplicate trade execution is prevented

| Scenario | Protection |
|---|---|
| Double-click / network retry | Same `Idempotency-Key` → `UNIQUE(buyer_id, idempotency_key)` plus the replay check returns the original result; the UI disables the Confirm button while pending. |
| Two simultaneous requests with the same key | The second insert hits the unique key (or blocks on locks, then sees the first commit on its replay check retry); the loser rolls back and re-reads → replay. |
| Same key, different payload | `IDEMPOTENCY_CONFLICT`. |
| Two *different* keys for the same intent | Treated as two real trades (no server can know intent). Mitigation: the UI creates one key per confirmation dialog and reuses it for retries. |
| Failed attempt retried with the same key | Nothing was persisted, so the retry executes normally. |

---

## 9. Other concurrency rules

| Operation | Protection |
|---|---|
| Create listing | Lock the seller participant row, compute listable surplus, insert; two concurrent creations serialize so combined quantity cannot exceed surplus (AC-M4). |
| Cancel listing | Guarded `UPDATE … WHERE id = ? AND status IN (OPEN, PARTIALLY_FILLED)`; if a trade commits first, the cancel acts on the new remainder; if the cancel commits first, the trade fails `LISTING_NOT_AVAILABLE`. |
| Create reading | Unique key `(participant_id, interval_start)`; the insert is the check (no select-then-insert race). |
| Verify reading | Guarded `UPDATE … WHERE status = 'PENDING'`. |
| Expire-due | Idempotent set-based update. |

---

## 10. Security and validation requirements

### 10.1 Application

| # | Requirement |
|---|---|
| S1 | Every request body, query string, path parameter and relevant header is validated against a declared schema; **unknown body fields are rejected**. |
| S2 | Decimal fields must match strict patterns (`^\d{1,9}(\.\d{1,3})?$` for kWh, `^\d{1,10}(\.\d{1,2})?$` for credits) and be sent as strings. |
| S3 | Authorisation is derived from the server-loaded actor, never from body fields (buyer = actor; seller, price and totals come from the listing). |
| S4 | Roles and ownership are checked before business validation; business validation runs before any write. |
| S5 | SQL uses bound parameters only. Sort/filter tokens map through allow-lists; no string-built SQL; `multipleStatements` is off. |
| S6 | Request body limit 16 KB; `helmet` headers; CORS allow-list; no wildcard origin. |
| S7 | Error responses never include stack traces, SQL text, file paths or secrets; unexpected errors return a generic message with a request id. |
| S8 | Logs exclude request bodies and any credentials; include request id, actor id, route, status and error code. |
| S9 | Secrets live only in untracked `.env` files; `.env.example` has names and placeholders only; the repository is public. |
| S10 | The "acting as" header is documented as a demo mechanism, not authentication. If real authentication is ever added it replaces `actor` middleware only. |
| S11 | The React app renders API strings as text (no `dangerouslySetInnerHTML`); numbers/dates are formatted for display from validated strings. |
| S12 | Rate limiting is optional for the demo; if added, apply it to write endpoints and document the limits. |

### 10.2 Database (database phase — demonstrates CREATE USER / GRANT / REVOKE)

| Account | Purpose | Privileges (least privilege) |
|---|---|---|
| `solargrid_admin` | Schema owner for setup and migrations; **never used by the running app** | Full rights on the project schema |
| `solargrid_app` | Runtime account used by the API | `SELECT` on tables and views; `INSERT` on `meter_readings` and `energy_listings`; `UPDATE` on selected columns only (`meter_readings.verification_status/verified_by/verified_at`, `energy_listings.status/cancelled_at`); `DELETE` on `meter_readings` only; `EXECUTE` on `sp_execute_trade` and the functions. **No** privileges to modify `energy_ledger`, `participants.wallet_balance` or `energy_listings.remaining_kwh` directly — those change only through the procedure, which runs with `SQL SECURITY DEFINER`. |
| `solargrid_readonly` | Reporting / viewer | `SELECT` on views only |

Demonstration script: create the users, `GRANT` as above, show an attempted `UPDATE energy_ledger` and an attempted direct wallet update from `solargrid_app` being refused (privilege error), then `REVOKE` a privilege from a user and show the effect. Optional triggers on `energy_ledger` raise an error on `UPDATE`/`DELETE` as defence in depth.

---

## 11. Frontend architecture

```
frontend/src/
  app/                  router, layout shell, ActingAsProvider (selected participant, persisted in memory/sessionStorage)
  components/           layout/ common/ data-display/ feedback/
  features/
    dashboard/          pages/ components/ hooks/ services/
    marketplace/        pages/ components/ hooks/ services/
    ledger/             pages/ components/ hooks/ services/   (trade preview/confirm dialog + history)
    analytics/          pages/ components/ hooks/ services/
  services/             apiClient (base URL, headers, envelope decoding, ApiError), optional fixtures
  styles/               design tokens and base styles
```

| Topic | Decision |
|---|---|
| Routing | React Router: `/` dashboard, `/marketplace`, `/marketplace/:listingId`, `/ledger`, `/analytics`. |
| API access | Only through `services/apiClient`; feature `services/` wrap endpoints. Components never call `fetch`. The client adds `X-Participant-Id`, decodes the envelope, throws `ApiError {status, code, message, details}`. |
| Fixtures | `VITE_API_MODE=fixture` serves envelope-shaped fixtures so UI work can precede the API; `http` (default) calls the real API. Fixtures must validate against API_CONTRACT.md examples. |
| Server state | Plain hooks (`useEffect`/custom hooks) with loading / error / empty states; no extra data-fetching library is assumed. |
| Money/energy | Values stay strings; formatting helpers show fixed decimals and the `SC` symbol; no arithmetic on them except display-only helpers. |
| Trade UI | Confirmation dialog creates one `Idempotency-Key` (`crypto.randomUUID()`) when opened and reuses it for retries; the Confirm button disables while pending; after any outcome the listing and balance are re-fetched. |
| Errors | `ApiError.code` maps to friendly messages; `details[].field` maps to inline form errors. |
| Responsive/a11y | Mobile-first layout, keyboard-operable dialogs, labelled inputs, status shown by text and icon, not colour alone. |

---

## 12. Testing strategy

| Level | Tooling | Scope |
|---|---|---|
| Unit | Node test runner or Vitest | Decimal/money utilities (rounding table incl. `0.333 × 2.50`), schema validators, error mapping |
| Service | Same, with mock adapters | Role/ownership rules, preview blockers, listing and reading rules, effective status |
| API | Supertest | Envelope, status codes, headers, validation (422), unknown-field rejection, pagination |
| **Contract** | Same suite, parameterized by adapter | Behavioural equivalence of mock and MySQL adapters (same fixtures, same assertions) |
| **Atomicity** | Failure-injection (mock) / forced-error scenarios (MySQL) | AC-T4: failure at each step leaves state unchanged |
| **Concurrency** | `Promise.all` of competing trades | AC-T5, idempotent double-submit AC-T6 |
| **Invariants** | A reusable checker run after every write-heavy test | I1–I7 from DATA_MODEL.md §7 |
| Frontend | Vitest + React Testing Library | Forms validation display, filter behaviour, trade dialog states, ledger rendering |
| Manual | Demo script in PRODUCT_BRIEF.md §7 | End-to-end |

---

## 13. Configuration and constants

Environment variables (names only; values are local and never committed):

`PORT`, `NODE_ENV`, `CORS_ORIGIN`, `DATA_SOURCE` (`mock` | `mysql`), `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`; frontend: `VITE_API_BASE_URL`, `VITE_API_MODE`.

Domain constants live in one file (`backend/src/config/constants`) and are mirrored in SQL functions where needed:

| Constant | Value |
|---|---|
| `CO2_KG_PER_KWH` | 0.45 |
| Energy scale / credit scale / percent scale | 3 / 2 / 2 decimals |
| Min trade quantity | 0.001 kWh |
| Max listing quantity | 100000.000 kWh |
| Price range | 0.01 – 1000.00 SC per kWh |
| Listing TTL | min 5 minutes, max 30 days |
| Reading interval | 1 hour; must be complete; user-entered readings ≤ 90 days old |
| Max consumed per interval | 1000.000 kWh |
| Pagination | default 20, max 100 |
| Idempotency key | `^[A-Za-z0-9_-]{8,64}$` |
| Lock-conflict retries | 2 |
| Request body limit | 16 KB |
