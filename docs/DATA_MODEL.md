# SolarGrid Ledger — Data Model

Repository: https://github.com/NAYEM2343/-SolarGrid-Ledger-Web-App
Companion documents: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md), [ARCHITECTURE.md](ARCHITECTURE.md), [API_CONTRACT.md](API_CONTRACT.md), [DECISIONS.md](DECISIONS.md).

> **Status: proposal.** The README says the team must confirm the final schema before the MySQL adapter is written, and teammates may already have SQL on `db/m*` branches. This document is the reference the team reconciles against. Differences found during reconciliation are recorded in DECISIONS.md and this file is updated, not silently diverged from. This is a specification, not DDL; the SQL is written in the database task.

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Engine / charset | MySQL 8.4, InnoDB, `utf8mb4`, collation `utf8mb4_0900_ai_ci`. |
| Names | `snake_case`, plural table names, singular column names. |
| Primary keys | Surrogate unsigned integer, auto-increment. `INT UNSIGNED` for zones and participants; `BIGINT UNSIGNED` for readings, listings, ledger. |
| Energy | `DECIMAL(12,3)` kWh (reading columns `DECIMAL(10,3)`). |
| Credits (SC) | `DECIMAL(14,2)` for balances and totals, `DECIMAL(10,2)` for unit price. |
| Time | UTC only. `DATETIME(3)` for instants (`created_at`, `expires_at`, …); `DATETIME` (second precision) for `interval_start`. Connection time zone is set to `+00:00`. |
| Enumerations | MySQL `ENUM` for small closed sets. |
| Foreign keys | `ON DELETE RESTRICT ON UPDATE RESTRICT` everywhere. Nothing cascades. Participants are deactivated (`is_active = 0`), not deleted. |
| Nullability | Columns are `NOT NULL` unless listed as nullable below. |
| Checks | MySQL 8.4 enforces `CHECK` constraints; they are used as the last line of defence behind application validation. |
| Deletion | Only `meter_readings` rows in status PENDING/REJECTED are ever deleted (this is the application's `DELETE` demonstration). Ledger rows are never deleted. |

---

## 2. Entity-relationship overview

```mermaid
erDiagram
  microgrid_zones ||--o{ participants : "has members"
  participants ||--o{ meter_readings : "owns readings"
  participants |o--o{ meter_readings : "verifies"
  participants ||--o{ energy_listings : "sells via"
  energy_listings ||--o{ energy_ledger : "is settled by"
  participants ||--o{ energy_ledger : "buys (buyer_id)"
  participants ||--o{ energy_ledger : "sells (seller_id)"
  microgrid_zones ||--o{ energy_ledger : "zone of trade"
  energy_ledger |o--o| energy_ledger : "reversed by"
```

### 2.1 Cardinalities

| Relationship | Cardinality | Notes |
|---|---|---|
| zone → participants | 1 : 0..N | Every participant (including OPERATOR) belongs to exactly one zone. |
| participant → meter_readings (owner) | 1 : 0..N | One meter per participant; at most one reading per hour. |
| participant → meter_readings (verifier) | 0..1 : 0..N | Set only when VERIFIED/REJECTED; must be an OPERATOR. |
| participant (PROSUMER) → listings | 1 : 0..N | Only PROSUMERs sell. |
| listing → ledger entries | 1 : 0..N | A listing may be bought in several partial trades. |
| participant → ledger (as buyer) | 1 : 0..N | |
| participant → ledger (as seller) | 1 : 0..N | |
| zone → ledger | 1 : 0..N | Seller's zone at the time of the trade. |
| ledger TRADE → ledger REVERSAL | 1 : 0..1 | A trade can be reversed at most once. |

---

## 3. Tables

### 3.1 `microgrid_zones`

| Column | Type | Null | Default | Constraints / notes |
|---|---|---|---|---|
| `id` | INT UNSIGNED AI | no | | PK |
| `code` | VARCHAR(16) | no | | UNIQUE; short code such as `Z-NORTH` |
| `name` | VARCHAR(80) | no | | |
| `location_text` | VARCHAR(160) | yes | NULL | Free-text description of the area (fictional) |
| `capacity_kw` | DECIMAL(10,2) | no | | CHECK `capacity_kw > 0`; nominal zone capacity |
| `grid_status` | ENUM('ONLINE','DEGRADED','OFFLINE') | no | 'ONLINE' | |
| `created_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` | |

Indexes: PK(`id`); UNIQUE(`code`).

### 3.2 `participants`

| Column | Type | Null | Default | Constraints / notes |
|---|---|---|---|---|
| `id` | INT UNSIGNED AI | no | | PK |
| `zone_id` | INT UNSIGNED | no | | FK → `microgrid_zones.id` |
| `full_name` | VARCHAR(100) | no | | Fictional demo name |
| `email` | VARCHAR(120) | no | | UNIQUE; fictional, e.g. `demo.prosumer1@example.test` |
| `role` | ENUM('PROSUMER','CONSUMER','OPERATOR') | no | | |
| `installed_capacity_kw` | DECIMAL(8,2) | yes | NULL | CHECK: `(role = 'PROSUMER' AND installed_capacity_kw > 0) OR (role <> 'PROSUMER' AND installed_capacity_kw IS NULL)` |
| `opening_balance` | DECIMAL(14,2) | no | 0.00 | CHECK `>= 0`; immutable after seeding (audit baseline) |
| `wallet_balance` | DECIMAL(14,2) | no | 0.00 | CHECK `>= 0`; **cached derived value** — see §5 |
| `is_active` | TINYINT(1) | no | 1 | CHECK in (0,1) |
| `created_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` | |

Indexes: PK(`id`); UNIQUE(`email`); INDEX(`zone_id`, `role`); INDEX(`full_name`) (supports `LIKE 'prefix%'` search).

### 3.3 `meter_readings`

| Column | Type | Null | Default | Constraints / notes |
|---|---|---|---|---|
| `id` | BIGINT UNSIGNED AI | no | | PK |
| `participant_id` | INT UNSIGNED | no | | FK → `participants.id` (the meter owner) |
| `interval_start` | DATETIME | no | | UTC, hour-aligned; CHECK `MINUTE(interval_start) = 0 AND SECOND(interval_start) = 0` |
| `generated_kwh` | DECIMAL(10,3) | no | 0.000 | CHECK `>= 0` |
| `consumed_kwh` | DECIMAL(10,3) | no | 0.000 | CHECK `>= 0` |
| `battery_soc_pct` | DECIMAL(5,2) | yes | NULL | CHECK NULL or between 0 and 100 |
| `verification_status` | ENUM('PENDING','VERIFIED','REJECTED') | no | 'PENDING' | |
| `verified_by` | INT UNSIGNED | yes | NULL | FK → `participants.id` (an OPERATOR) |
| `verified_at` | DATETIME(3) | yes | NULL | CHECK: `(verification_status = 'PENDING' AND verified_by IS NULL AND verified_at IS NULL) OR (verification_status <> 'PENDING' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)` |
| `created_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` | |

Indexes: PK(`id`); **UNIQUE(`participant_id`, `interval_start`)** (duplicate-reading guard); INDEX(`interval_start`); INDEX(`verification_status`, `interval_start`); INDEX(`verified_by`).

Net energy per reading (`generated − consumed`) is **derived**, not stored. The zone of a reading is derived through the participant.

Application-level rules not expressible as a column check (generation ≤ `installed_capacity_kw × 1 h`, interval complete and not older than 90 days, consumption ≤ 1000.000) are enforced in the service and, in MySQL, repeated in the insert path.

### 3.4 `energy_listings`

| Column | Type | Null | Default | Constraints / notes |
|---|---|---|---|---|
| `id` | BIGINT UNSIGNED AI | no | | PK |
| `seller_id` | INT UNSIGNED | no | | FK → `participants.id` (must be a PROSUMER; enforced by the create operation) |
| `quantity_kwh` | DECIMAL(12,3) | no | | CHECK `> 0`; **immutable** after insert |
| `remaining_kwh` | DECIMAL(12,3) | no | | CHECK `>= 0 AND <= quantity_kwh` |
| `price_per_kwh` | DECIMAL(10,2) | no | | CHECK `> 0`; **immutable** after insert |
| `status` | ENUM('OPEN','PARTIALLY_FILLED','FILLED','CANCELLED','EXPIRED') | no | 'OPEN' | see consistency checks |
| `expires_at` | DATETIME(3) | no | | CHECK `expires_at > created_at` |
| `cancelled_at` | DATETIME(3) | yes | NULL | set only when status = CANCELLED |
| `created_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` | |
| `updated_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` ON UPDATE | |

Consistency checks (`CHECK`):
- `status <> 'OPEN' OR remaining_kwh = quantity_kwh`
- `status <> 'PARTIALLY_FILLED' OR (remaining_kwh > 0 AND remaining_kwh < quantity_kwh)`
- `status <> 'FILLED' OR remaining_kwh = 0`
- `(status = 'CANCELLED') = (cancelled_at IS NOT NULL)`

Indexes: PK(`id`); INDEX(`status`, `expires_at`); INDEX(`seller_id`, `status`); INDEX(`price_per_kwh`); INDEX(`created_at`).

The listing's zone is **derived** via `seller_id → participants.zone_id`. It is not stored here.

### 3.5 `energy_ledger`

Append-only. Rows are inserted by the trade operation (and, as a stretch, by the reversal operation) and never modified.

| Column | Type | Null | Default | Constraints / notes |
|---|---|---|---|---|
| `id` | BIGINT UNSIGNED AI | no | | PK; display reference derives from it (`SGL-000123`) |
| `entry_type` | ENUM('TRADE','REVERSAL') | no | | |
| `listing_id` | BIGINT UNSIGNED | no | | FK → `energy_listings.id` |
| `buyer_id` | INT UNSIGNED | no | | FK → `participants.id` |
| `seller_id` | INT UNSIGNED | no | | FK → `participants.id`; CHECK `buyer_id <> seller_id` |
| `zone_id` | INT UNSIGNED | no | | FK → `microgrid_zones.id`; seller's zone **at trade time** (snapshot, see §5) |
| `quantity_kwh` | DECIMAL(12,3) | no | | CHECK `> 0` |
| `unit_price` | DECIMAL(10,2) | no | | CHECK `> 0`; snapshot of the listing price (see §5) |
| `total_amount` | DECIMAL(14,2) | no | | CHECK `total_amount = ROUND(quantity_kwh * unit_price, 2)` |
| `idempotency_key` | VARCHAR(64) | yes | NULL | Required for TRADE, NULL for REVERSAL: CHECK `(entry_type = 'REVERSAL') OR (idempotency_key IS NOT NULL)` |
| `reverses_ledger_id` | BIGINT UNSIGNED | yes | NULL | FK → `energy_ledger.id`; required for REVERSAL, NULL for TRADE |
| `reason` | VARCHAR(255) | yes | NULL | Required for REVERSAL |
| `created_at` | DATETIME(3) | no | `CURRENT_TIMESTAMP(3)` | |

Additional checks: `(entry_type = 'REVERSAL') = (reverses_ledger_id IS NOT NULL)`; `entry_type = 'TRADE' OR reason IS NOT NULL`.

Indexes: PK(`id`); **UNIQUE(`buyer_id`, `idempotency_key`)** (duplicate-trade guard; multiple NULLs are allowed by MySQL for reversals); **UNIQUE(`reverses_ledger_id`)** (one reversal per trade); INDEX(`listing_id`); INDEX(`buyer_id`, `created_at`); INDEX(`seller_id`, `created_at`); INDEX(`zone_id`, `created_at`).

**Effective status** shown by the API is derived: a TRADE with no reversal → `COMPLETED`; a TRADE with a reversal → `REVERSED`; a REVERSAL row → `REVERSAL`. There is no stored status column, because a stored status would require updating a ledger row. `DISPUTED` is deferred (DECISIONS D-009).

---

## 4. Derived values (never stored)

| Value | Definition |
|---|---|
| Net surplus of a participant | `Σ(generated_kwh − consumed_kwh)` over `VERIFIED` readings (optionally within a date range). |
| Zone totals | Aggregate `meter_readings` (VERIFIED) per participant or per zone **first**, then join to zones/participants. Never join readings to another one-to-many table before aggregating. |
| CO₂ offset (kg) | `Σ generated_kwh (VERIFIED) × 0.45`, rounded to 2 decimals; always labelled as an estimate. |
| Sold quantity of a listing | `quantity_kwh − remaining_kwh`. |
| Listing zone | `participants.zone_id` of the seller. |
| Effective listing status | `EXPIRED` if status ∈ {OPEN, PARTIALLY_FILLED} and `expires_at <= now`; otherwise the stored status. |
| Listable surplus | `max(0, net_surplus − Σ ledger TRADE quantity where seller_id = participant − Σ remaining_kwh of the seller's active listings)`. A listing is *active* if its stored status is OPEN/PARTIALLY_FILLED and `expires_at > now`. |
| Ledger effective status | See §3.5. |

---

## 5. Justified denormalisation

| Stored value | Why it is stored | How consistency is protected |
|---|---|---|
| `participants.wallet_balance` | A cheap, lockable single row is required for the guarded debit/credit that makes trades atomic and prevents overspending. | Changes only inside the trade/reversal operation. `opening_balance` + ledger reconstruct it; view `v_wallet_reconciliation` must show zero difference (invariant I1). `CHECK >= 0`. |
| `energy_listings.remaining_kwh` | The lockable counter that prevents overselling. | `quantity − remaining` must equal the ledger quantity for the listing (I2). `CHECK` bounds it. |
| `energy_ledger.unit_price`, `total_amount` | A ledger must stay correct even if reference data changes; it is the auditable record. | `CHECK total_amount = ROUND(quantity × unit_price, 2)`; rows are immutable. |
| `energy_ledger.zone_id` | Historical truth: zone membership could change later; revenue-by-zone analytics must not change retroactively. | Set from the seller's zone inside the trade operation; immutable. |

No other totals (zone totals, participant totals, CO₂, sold quantity, listing zone) are stored.

---

## 6. Business rules

### 6.1 Reading rules

1. `interval_start` is hour-aligned UTC; the whole hour must have ended (`interval_start + 1 h ≤ now`) and be within 90 days of now for user-entered readings (seed data may be older).
2. At most one reading per `(participant_id, interval_start)` → violation maps to `DUPLICATE_READING` (409).
3. A PROSUMER's `generated_kwh ≤ installed_capacity_kw × 1`. A CONSUMER or OPERATOR must have `generated_kwh = 0`.
4. `consumed_kwh ≤ 1000.000`.
5. Status transitions: `PENDING → VERIFIED` or `PENDING → REJECTED`, by an OPERATOR, once. VERIFIED and REJECTED are final.
6. Only PENDING or REJECTED readings may be deleted (VERIFIED readings underpin surplus and cannot disappear).

### 6.2 Listing quantity and availability

- Bounds: `0.001 ≤ quantity_kwh ≤ 100000.000`; `0.01 ≤ price_per_kwh ≤ 1000.00`; expiry between `now + 5 min` and `now + 30 days`.
- Creation requires `quantity_kwh ≤ listable surplus` (§4), evaluated while holding a lock on the seller's participant row so two concurrent creations cannot both pass.
- **Available quantity** = `remaining_kwh` when the effective status is OPEN or PARTIALLY_FILLED.
- The price and quantity of an existing listing never change. To change price, cancel and relist.

### 6.3 Listing lifecycle

```mermaid
stateDiagram-v2
  [*] --> OPEN
  OPEN --> PARTIALLY_FILLED : partial buy
  OPEN --> FILLED : buy all remaining
  PARTIALLY_FILLED --> PARTIALLY_FILLED : partial buy
  PARTIALLY_FILLED --> FILLED : buy all remaining
  OPEN --> CANCELLED : owner/operator cancels
  PARTIALLY_FILLED --> CANCELLED : owner/operator cancels
  OPEN --> EXPIRED : expires_at reached
  PARTIALLY_FILLED --> EXPIRED : expires_at reached
  FILLED --> [*]
  CANCELLED --> [*]
  EXPIRED --> [*]
```

Expiry: the API reports the **effective** status, so an expired listing is immediately unavailable. The stored status is brought up to date by an idempotent maintenance operation (`expireDue`) and, in MySQL, optionally a scheduled event. A trade attempt against a listing past `expires_at` fails with `LISTING_EXPIRED` and does not need the stored status to be current.

### 6.4 Trade validation (single ordered list)

Used for preview blockers and execute errors; the first failing rule determines the error code.

| # | Rule | Code | HTTP |
|---|---|---|---|
| 1 | Body shape valid, `quantityKwh` has ≤ 3 decimals, in range | `VALIDATION_ERROR` | 422 |
| 2 | Actor is an active PROSUMER or CONSUMER | `FORBIDDEN` | 403 |
| 3 | Listing exists | `NOT_FOUND` | 404 |
| 4 | Listing stored status is OPEN/PARTIALLY_FILLED | `LISTING_NOT_AVAILABLE` | 409 |
| 5 | `expires_at > now` | `LISTING_EXPIRED` | 409 |
| 6 | Buyer ≠ seller | `SELF_TRADE_NOT_ALLOWED` | 409 |
| 7 | Seller is active and seller's zone is not OFFLINE | `ZONE_OFFLINE` / `LISTING_NOT_AVAILABLE` | 409 |
| 8 | `quantity ≤ remaining_kwh` | `INSUFFICIENT_QUANTITY` | 409 |
| 9 | `buyer.wallet_balance ≥ total` (total computed server-side) | `INSUFFICIENT_BALANCE` | 409 |

### 6.5 Ledger immutability

- The only write operations on `energy_ledger` are `INSERT`.
- Corrections use a REVERSAL row referencing the original. Reversal effects: the buyer is credited `total_amount`, the seller is debited `total_amount` (the operation fails with `INSUFFICIENT_BALANCE` if the seller cannot cover it), and the listing's `remaining_kwh` is **not** restored (the energy delivery is not undone).
- The application database user has no `UPDATE` or `DELETE` privilege on the table; optional `BEFORE UPDATE`/`BEFORE DELETE` triggers raise an error as defence in depth.

### 6.6 Cancelled and failed trades

- **Cancelled listing:** only the listing row changes (`status = CANCELLED`, `cancelled_at` set). The unsold `remaining_kwh` stays on the row for audit but no longer counts toward active offers. The ledger is untouched; already-sold trades remain valid.
- **Failed trade:** the transaction rolls back completely. No ledger row is written for a failed attempt; the application log records the request id, actor, listing and error code.

---

## 7. Invariants (audit checks)

Each invariant is verified by an automated test in the mock phase and a SQL query/view in the MySQL phase.

| ID | Invariant |
|---|---|
| I1 | For every participant: `wallet_balance = opening_balance + Σ(TRADE total where seller) − Σ(TRADE total where buyer) + Σ(REVERSAL total where buyer) − Σ(REVERSAL total where seller)`. |
| I2 | For every listing: `quantity_kwh − remaining_kwh = Σ(TRADE quantity_kwh where listing_id = id)`. |
| I3 | `Σ wallet_balance` over all participants is constant over time (credits are only transferred). |
| I4 | No wallet balance is negative; no listing has `remaining_kwh < 0` or `> quantity_kwh`. |
| I5 | Every TRADE has `total_amount = ROUND(quantity_kwh × unit_price, 2)`. |
| I6 | Every TRADE has at most one REVERSAL and every REVERSAL references a TRADE. |
| I7 | `(buyer_id, idempotency_key)` is unique across TRADE rows. |

---

## 8. Programmable database objects (planned, for the database phase)

| Object | Name | Purpose | Used by |
|---|---|---|---|
| Stored procedure | `sp_execute_trade(p_buyer_id, p_listing_id, p_quantity_kwh, p_idempotency_key, OUT p_ledger_id, OUT p_replayed)` | The atomic trade (`START TRANSACTION … COMMIT / ROLLBACK`, `SIGNAL SQLSTATE '45000'` for business errors with the canonical code as message). | `POST /api/trades/execute` |
| User-defined function | `fn_trade_total(p_quantity_kwh, p_unit_price)` | Single source of the rounding rule. | Procedure, preview query, ledger check parity tests |
| User-defined function | `fn_listable_surplus_kwh(p_participant_id)` | Implements the listable-surplus formula. | Listing creation, profile |
| User-defined function | `fn_co2_offset_kg(p_generated_kwh)` | `ROUND(p_generated_kwh × 0.45, 2)`. | Summaries, profile |
| View | `v_zone_energy_summary` | Per-zone verified totals (aggregate-then-join). | `GET /api/zones/summary` |
| View | `v_wallet_reconciliation` | Participant balance vs. ledger-derived balance; difference must be 0. | Verification, admin check |
| View | `v_ledger_detail` | Ledger joined to buyer, seller, zone with derived effective status. | `GET /api/trades/ledger` |
| View | `v_listing_effective` | Listings joined to seller/zone with effective status and sold quantity. | `GET /api/listings` |

(At least two views, one procedure and one function are required by the brief; more are optional.)

### 8.1 Where required SQL features appear in the application

| SQL feature | Application use |
|---|---|
| INSERT | Create reading, listing, ledger entry |
| UPDATE | Verify reading, cancel listing, trade wallet/listing updates |
| DELETE | Delete a PENDING/REJECTED reading |
| SELECT / WHERE / ORDER BY | Reading, listing and ledger lists and filters |
| DISTINCT | Distinct sellers/zones in filter dropdowns and analytics |
| COUNT, SUM, AVG, MIN, MAX + GROUP BY + HAVING | Zone summary and zone-revenue (HAVING: zones with ≥ 1 completed trade; prosumers with positive surplus) |
| JOIN (multi-table) | Ledger detail, listings with seller and zone |
| `LIKE`, string functions | Seller-name search, display-name formatting (`CONCAT`, `UPPER`) |
| IN / EXISTS / NOT EXISTS | Unlisted surplus (`NOT EXISTS` active listing), role/zone filters (`IN`) |
| UNION | Ledger "my activity" combining buyer-side and seller-side entries |
| Window function (`RANK`) | Surplus leaders per zone |
| Transactions COMMIT / ROLLBACK | `sp_execute_trade` |
| CREATE USER / GRANT / REVOKE | Security demonstration (see ARCHITECTURE.md §10) |

---

## 9. Seed data guidelines

- Entirely fictional names, `@example.test` emails, no real addresses.
- At least 3 zones (one DEGRADED, one OFFLINE for edge-case demos), ≥ 3 prosumers per ONLINE zone, ≥ 3 consumers, 1–2 operators.
- Readings: several days of hourly readings with a mix of VERIFIED, PENDING, REJECTED; include one participant with negative net surplus.
- Listings: at least one in each of OPEN, PARTIALLY_FILLED, FILLED, CANCELLED and EXPIRED (past `expires_at`), consistent with the ledger (invariant I2).
- Ledger: seeded rows must satisfy I1–I7 together with `opening_balance` values; seed scripts verify this at the end.
- Wallet balances: varied, including one nearly empty wallet to demonstrate `INSUFFICIENT_BALANCE`.
- The mock seed and the SQL seed describe the same data set so both adapters pass the same tests.
