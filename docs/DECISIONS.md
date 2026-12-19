# SolarGrid Ledger — Decision Log

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App
Companion documents: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md), [ARCHITECTURE.md](ARCHITECTURE.md), [API_CONTRACT.md](API_CONTRACT.md), [DATA_MODEL.md](DATA_MODEL.md).

How to use this file: every decision that shapes the contract, the schema or a business rule has an id. Changing one means editing its entry (status `Superseded by D-0xx`) and adding a new entry. Do not silently diverge in code.

Status values: **Accepted** (default adopted for the project), **Proposed** (needs team confirmation before the database phase), **Deferred** (intentionally not built in v1).

---

## 1. Decisions

| ID | Decision | Status |
|---|---|---|
| D-001 | **Roles** are `PROSUMER`, `CONSUMER`, `OPERATOR` stored on `participants.role`. "Administrator" = OPERATOR. Identity is a demo "acting as" selector sending `X-Participant-Id`; it is not authentication. | Accepted |
| D-002 | **Buyer is the actor.** `POST /api/trades/execute` and `/preview` take only `listingId` and `quantityKwh`; the buyer comes from the actor header. A body containing `buyerId`, `sellerId`, price or total is rejected (422 `UNKNOWN_FIELD`). | Accepted |
| D-003 | **Credit model.** Currency is the demo **Solar Credit (SC)**, 2 decimals, no real value. A listing price is **per kWh** (`price_per_kwh`, 0.01–1000.00). Trade total = `ROUND(qty × price, 2)`, half away from zero. No fees, no top-ups; balances are seeded and move only via trades/reversals. | Accepted |
| D-004 | **Decimals are strings on the wire.** kWh with 3 decimals, credits and prices with 2. JSON numbers for decimal fields are rejected. Arithmetic uses scaled integers (BigInt) in JS and `DECIMAL` in SQL; one shared rounding rule (`fn_trade_total` in SQL). | Accepted |
| D-005 | **One meter per participant.** There is no `meters` table; readings belong to a participant. Readings are hourly, hour-aligned, complete, UTC, unique per `(participant_id, interval_start)`. | Accepted |
| D-006 | **Verified-only accounting.** Summaries, CO₂ and surplus use `VERIFIED` readings. New readings are `PENDING`. An OPERATOR verifies or rejects once; the decision is final. Only PENDING/REJECTED readings can be deleted (this is the application's real `DELETE`). | Accepted |
| D-007 | **Listing model.** Immutable `quantity_kwh` and `price_per_kwh`; mutable `remaining_kwh`; partial fills allowed. Stored statuses: OPEN, PARTIALLY_FILLED, FILLED, CANCELLED, EXPIRED. The API reports an **effective** status (past-expiry listings are EXPIRED immediately); stored EXPIRED is materialised by an idempotent `expire-due` operation (and optionally a MySQL event). Sold quantity is derived. | Accepted |
| D-008 | **Listing quantity rule.** Quantity may not exceed the seller's **listable surplus** = verified net surplus − quantity already sold − remaining quantity of active listings, floored at 0. Creation locks the seller row to prevent a race. Surplus is cumulative with no time decay in v1. | Accepted |
| D-009 | **Ledger is append-only.** Corrections are `REVERSAL` rows referencing the original (one reversal per trade). There is no stored status column; the API derives `COMPLETED / REVERSED / REVERSAL`. **`DISPUTED` (named in the README) is deferred**: it would require updating a ledger row or another table. Failed trades write nothing to the database. Reversal does not restore listing quantity. Reversal endpoint is a *stretch* item. | Accepted (reversal: Deferred until core flows verified) |
| D-010 | **Ledger snapshots** `unit_price`, `total_amount` and the seller's `zone_id`. Justified because the ledger is an audit record that must not change when reference data does; `CHECK total = ROUND(qty × price, 2)` protects consistency. | Accepted |
| D-011 | **Atomic ports instead of exposed transactions.** Services call repository methods that are atomic by contract (`trades.execute`, `listings.create`, …). MySQL implements `trades.execute` as `sp_execute_trade` (required stored procedure with COMMIT/ROLLBACK, used by a real page); the mock serializes with a mutex and rolls back drafts. A shared contract test suite proves the two adapters behave identically. | Accepted |
| D-012 | **Idempotency.** `Idempotency-Key` header is required on execute; keys are stored on the TRADE ledger row with `UNIQUE(buyer_id, idempotency_key)`. Same key + same body → 200 replay; same key + different body → 409 `IDEMPOTENCY_CONFLICT`. Failed attempts are not stored, so they may be retried with the same key. | Accepted |
| D-013 | **Locking and retries.** Global lock order: listing → participants (ascending id) → ledger insert. Guarded updates plus `CHECK` constraints back up row locks. Deadlock/lock-timeout errors are retried twice, then 503 `CONCURRENCY_CONFLICT`. | Accepted |
| D-014 | **Cross-zone trading is allowed.** The seller's zone is recorded on the ledger. A seller whose zone is `OFFLINE` cannot list or be bought from (`ZONE_OFFLINE`). `DEGRADED` zones may trade. | Accepted |
| D-015 | **API conventions.** No version prefix in v1; 400 malformed, 422 field validation, 409 business conflict, 401 missing actor, 403 forbidden, 503 retryable concurrency failure; page-based pagination (default 20, max 100); responses use the `{success,data,meta}` / `{success:false,error}` envelope; unknown body fields rejected. | Accepted |
| D-016 | **Analytics is OPERATOR-only.** It exposes cross-participant data. | Accepted |
| D-017 | **Preview never fails on business rules.** It returns 200 with `canExecute` and `blockers` so the UI can explain why. Execute re-checks everything atomically. | Accepted |
| D-018 | **Time.** All instants are UTC; persisted decisions use the database clock (mock: injectable clock). | Accepted |
| D-019 | **Wallet balance is a justified cached value.** `participants.wallet_balance` is lockable and cheap; `opening_balance` + ledger let `v_wallet_reconciliation` prove it (invariant I1). | Accepted |
| D-020 | **Operators do not trade** and cannot hold listings, which keeps administration and trading separate. | Accepted |
| D-021 | **Documentation layout.** Specification lives in `docs/PRODUCT_BRIEF.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATA_MODEL.md`, `DECISIONS.md` (names chosen for this task). They replace the earlier plan of `docs/api-contract.md`, `docs/domain-rules.md` and `docs/decisions/ADR-*.md`; those files are not created. `docs/architecture/00-master-plan.md` stays as the historical plan. | Accepted |
| D-022 | **Reconciliation with teammates' SQL.** DATA_MODEL.md is the reference proposal. Where teammates' `db/m*` branches differ, the team resolves each difference in this log before the MySQL adapter is written. | Proposed |

---

## 2. Amendments to existing documents (identify, do not blindly replace)

These edits are **recommended, not applied** by Task 02. Apply them in a later documentation pass.

| Document | Section | Change |
|---|---|---|
| `docs/conventions.md` | §5 API conventions — trade security | Replace "The client sends only buyer, listing and requested kWh" with "The client sends only `listingId` and `quantityKwh`; the buyer is the actor (D-002)". |
| `docs/conventions.md` | §5 error codes | Add `MALFORMED_REQUEST`, `ACTOR_REQUIRED`, `FORBIDDEN`, `NOT_FOUND`, `READING_FINALIZED`, `INSUFFICIENT_SURPLUS`, `ZONE_OFFLINE`, `ALREADY_REVERSED`, `CONCURRENCY_CONFLICT`; add 401, 403 and 503 to the status list. |
| `docs/conventions.md` | §6 units | Name the currency "Solar Credit (SC)"; state that JSON numbers for decimal fields are rejected. |
| `docs/architecture/00-master-plan.md` | §F API routes | Additional routes now in API_CONTRACT.md: readings verification/delete, listing detail, ledger detail, reversals (stretch), `admin/listings/expire-due`. |
| `docs/architecture/00-master-plan.md` | Task list (§H) | Superseded wording for Tasks 02–03 by D-021; numbering otherwise unchanged. |
| `README.md` | Planned API table | Add the endpoints listed above; state the demo-identity limitation; mention Solar Credits. |
| `README.md` | Database design | Note `DISPUTED` deferral (D-009) and the extra columns (`opening_balance`, `installed_capacity_kw`, `idempotency_key`, `reverses_ledger_id`, `verified_by`, `verified_at`, `entry_type`). |
| `backend/.env.example` | — | No change required by this specification. |

---

## 3. Open questions (defaults apply unless answered)

| # | Question | Default adopted | Needed before |
|---|---|---|---|
| Q1 | Do teammates' `db/m*` branches already define columns/types that differ from DATA_MODEL.md? | Use DATA_MODEL.md as the reference | Task 15 (schema) |
| Q2 | Is the README's `DISPUTED` status required by the course brief or just illustrative? | Deferred (D-009) | Task 15 |
| Q3 | Should the reversal endpoint be built, or is it a bonus? | Stretch, after core flows | Task 07 |
| Q4 | Must trades stay within one zone? | Cross-zone allowed (D-014) | Task 07 |
| Q5 | Is analytics expected to be visible to ordinary participants during the demo? | OPERATOR-only (D-016) | Task 08 |
| Q6 | Is a MySQL `EVENT` for expiry acceptable on the chosen cloud MySQL? | Use `expire-due` endpoint; event optional | Task 15 |
| Q7 | Any course requirement on row counts for seed data? | Seed per DATA_MODEL.md §9 | Task 04 |
| Q8 | Should surplus ever expire (e.g., only last 30 days count)? | No decay in v1 (D-008) | Task 06 |

---

## 4. Rejected alternatives (for the report)

| Topic | Rejected | Why |
|---|---|---|
| Money as JSON numbers | Float drift; mismatch with `DECIMAL`/`mysql2` strings | D-004 |
| Mutable ledger status | Violates immutability and the "no UPDATE" privilege demo | D-009 |
| Exposing transactions to services | Leaks adapter details; makes the stored procedure unused | D-011 |
| Storing zone/participant totals | Duplicated truth; stale risk | DATA_MODEL.md §4–5 |
| Optimistic version column for listings | Guarded updates plus row locks are simpler and sufficient | D-013 |
| Real authentication | Out of scope for the course; risks scope creep | D-001 |
