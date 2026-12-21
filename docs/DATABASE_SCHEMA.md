# SolarGrid Ledger: Database Schema (MySQL 8.4)

Status: **proposal for team confirmation**, executable and tested on MySQL 8.4.0 (see section 10).
Scripts: `database/tables/`, `database/seed/`, `database/queries/`.
Access from the application: raw SQL with `mysql2`. No ORM.

## 1. What was reviewed, and what was missing

| Source | Where | Finding |
| --- | --- | --- |
| `README.md` | `main` | Names the five tables and says the team must confirm the schema before the MySQL adapter. |
| `docs/DATA_MODEL.md`, `docs/DECISIONS.md` | branch `feat/task-02-specification` only | Detailed proposal (D-001..D-022). **Not on `main`.** |
| Backend domain (constants, seed data, services, trade store) | `feat/dashboard` then `feat/marketplace` (Tasks 04-08) | Implemented and tested. This is the shape the API really returns. |
| Divergent backend | `backend/task-05-mock-repositories` | An older, separate mock implementation. Not used as a source (the `feat/marketplace` line supersedes it). |
| Teammate SQL (`db/m*` branches, named in D-022) | none | **No such branch and no `.sql` file exists on any remote branch.** Nothing to reconcile against; if it exists locally, compare it with section 3 before merging. |

**Precedence rule used:** the database must store what the implemented API already emits, without lossy translation, while keeping the integrity design accepted in `DECISIONS.md`. Where the two conflict, the backend wins on *vocabulary and shape* and the decision log wins on *integrity rules*. Every conflict is listed below so the team can overrule it.

## 2. Units and conventions

| Topic | Rule |
| --- | --- |
| Energy | **kWh**, `DECIMAL(12,3)` (readings `DECIMAL(10,3)`). Exact; at most 3 decimals. |
| Zone capacity | **kW** (a power rating, not energy), `DECIMAL(10,2)`. |
| Money | demo **credits** (Solar Credit, SC; no real value), `DECIMAL(14,2)`. |
| Unit price | **credits per kWh**, `DECIMAL(10,2)`. Trade total = `ROUND(quantity_kwh * unit_price, 2)`, half away from zero (identical to the backend's `valueOf`). |
| Time | **UTC**, `DATETIME(3)`. Connections must set `time_zone = '+00:00'`. `DATETIME`, not `TIMESTAMP`, to avoid session conversion and the 2038 limit. |
| Status/role values | lower-case ENUMs, equal to the API values. Exception: `energy_ledger.entry_type` is `'P2P_TRADE'` / `'REVERSAL'` because the backend emits `P2P_TRADE` today. |
| Names | `snake_case`, plural tables. Engine InnoDB, `utf8mb4`, `utf8mb4_0900_ai_ci`. |
| Deletion | every FK is `ON DELETE RESTRICT ON UPDATE RESTRICT`. Nothing cascades. |

## 3. Mismatches and how each was resolved

| # | Topic | `DATA_MODEL.md` / decision log | Backend (implemented) | Decision in this schema | Follow-up |
| --- | --- | --- | --- | --- | --- |
| M01 | Enum casing | UPPER (`OPEN`) | lower (`open`) | **lower**, matching the API | none |
| M02 | Reading time | hourly, `interval_start`, hour-aligned (D-005) | `recordedAt`, any ISO instant (ms allowed); seed = one daily total at 18:00 UTC | **`recorded_at DATETIME(3)`**, `UNIQUE(participant_id, recorded_at)`, **no alignment check** | Team: amend D-005, or tighten the API and add the check later |
| M03 | Verification states | `PENDING / VERIFIED / REJECTED`, final decisions (D-006) | `verified / unverified`; no verify endpoint exists | **`verified / unverified`**, plus `verified_by` / `verified_at` with a coupling CHECK | `ALTER` the ENUM if reject is built |
| M04 | Listing statuses | adds `PARTIALLY_FILLED` (D-007) | `open / filled / cancelled / expired`; a part-sold listing stays `open` | **backend set**. "Partly sold" = `open` and `remaining < quantity` | none |
| M05 | Listing immutability | quantity and price immutable (D-007) | `PATCH` edits quantity, price, expiry while open | **mutable while open**; ledger snapshots price, so history is safe | Team: decide which rule is right |
| M06 | Wallet | `wallet_balance`, `opening_balance`, insufficient-balance rule (D-003, D-019) | Task 08 explicitly **defers** balance checks | **columns included** (README requires wallet balance) | Task 13 must enforce it |
| M07 | Ledger shape | one append-only `energy_ledger`, `TRADE`/`REVERSAL` | separate `trades` and `ledger` collections; `entryType 'P2P_TRADE'`; ids like `trd_<uuid>` | **one table**; types `P2P_TRADE`/`REVERSAL`; numeric `id` | API ids become numeric (or `SGL-000123`) when the SQL adapter lands |
| M08 | Ledger status | derived, no column (D-009); `DISPUTED` deferred | `status: 'completed'` always | **derived** (`completed`/`reversed`/`reversal`) | README's `DISPUTED` needs a team decision |
| M09 | Ledger zone | seller zone snapshot (D-010) | no zone on ledger entries | **`zone_id` snapshot kept** (the README wants zone in history) | add `zone` to the API ledger view |
| M10 | Idempotency | key on ledger row, `VARCHAR(64)` | separate in-memory map; keys are 8-128 chars | **on ledger row, `VARCHAR(128)`, ascii, case-sensitive**, format CHECK | same-key/different-payload is detected by comparing the row's `listing_id` and `quantity_kwh` |
| M11 | Bounds | listing quantity <= 100000; consumed <= 1000 | listing <= 10000; reading <= 10000 | DB uses the **wider** bound (100000 / 10000): it is the last line of defence, not the policy | app keeps its stricter limits |
| M12 | Zone `code`; participant `installed_capacity_kw`; `is_active` | present | absent | **dropped `code`** (name is UNIQUE); **dropped `installed_capacity_kw`** (daily readings conflict with the hourly cap); **kept `is_active`** | none |
| M13 | Participants | `email` UNIQUE | name, role, zoneId only | **kept `email`** (fictional `@example.test`) | not exposed by the API |
| M14 | Operator in seed | 1-2 operators | none in mock | **added participant 10** (also the verifier) | add to the mock seed, or exclude operators from `participantCount` |
| M15 | Sold-but-no-trades | invariant I2 | mock listings 2 and 6 are partly/fully sold with no trades | **added ledger rows 1-4** that explain them | add equivalent trades to the mock seed |
| M16 | Currency name | Solar Credit (SC) | `PRICE_UNIT = 'credits'` | documented as **credits (SC)** | none |
| M17 | Task numbering | master plan: schema = Task 15 | repo: MySQL trades = Task 13 | follow the request: handoff goes to Task 12 | none |

## 4. Tables

### `microgrid_zones`
`id` PK, `name` UNIQUE, `location`, `capacity_kw` (CHECK > 0), `grid_status` ENUM(`online`,`degraded`,`offline`) default `online`, `created_at`.

### `participants`
`id` PK, `zone_id` FK, `full_name`, `email` UNIQUE, `role` ENUM(`prosumer`,`consumer`,`operator`), `opening_balance`, `wallet_balance` (both CHECK >= 0), `is_active` (0/1), `created_at`.
Operators hold no credits (CHECK). `wallet_balance` is a **cached** value; the ledger reconciles it (invariant I1).

### `meter_readings`
`id` PK, `participant_id` FK, `recorded_at`, `generated_kwh`, `consumed_kwh` (0..10000), `battery_soc_pct` (NULL or 0..100), `verification_status`, `verified_by` FK, `verified_at`, `created_at`.
`UNIQUE(participant_id, recorded_at)` blocks duplicate readings. CHECK: *verified* needs verifier and time; *unverified* has neither. Net energy and zone are **derived**.

### `energy_listings`
`id` PK, `seller_id` FK, `quantity_kwh` (0.001..100000), `remaining_kwh` (0..quantity), `price_per_kwh` (0.01..1000), `status`, `expires_at`, `cancelled_at`, `created_at`, `updated_at` (auto).
CHECKs: open needs stock; filled has zero; `cancelled_at` set exactly when cancelled; `expires_at > created_at`.
**Effective status** is derived: `open` and `expires_at <= UTC_TIMESTAMP(3)` means *expired*. A stored `expired` is only a later materialisation.

### `energy_ledger` (append-only)
`id` PK, `entry_type`, `listing_id` FK, `buyer_id` FK, `seller_id` FK, `zone_id` FK (seller's zone at trade time), `quantity_kwh`, `unit_price`, `total_amount`, `idempotency_key`, `reverses_ledger_id` self-FK, `reason`, `created_at`.
Keys: `UNIQUE(buyer_id, idempotency_key)`, `UNIQUE(reverses_ledger_id)`. CHECKs: buyer != seller; total = `ROUND(quantity * price, 2)`; trade needs a key; reversal needs a link and reason; key format.
Optional triggers (`02_ledger_immutability_triggers.sql`) reject `UPDATE` and `DELETE`.

## 5. Relationship summary

```mermaid
erDiagram
  microgrid_zones ||--o{ participants : "has members"
  microgrid_zones ||--o{ energy_ledger : "zone snapshot"
  participants ||--o{ meter_readings : "owns"
  participants |o--o{ meter_readings : "verifies"
  participants ||--o{ energy_listings : "sells"
  energy_listings ||--o{ energy_ledger : "settled by"
  participants ||--o{ energy_ledger : "buyer"
  participants ||--o{ energy_ledger : "seller"
  energy_ledger |o--o| energy_ledger : "reversed by"
```

| Relationship | Cardinality | Delete behaviour |
| --- | --- | --- |
| zone to participants | 1 : 0..N | RESTRICT. A zone with members cannot be deleted. |
| participant to readings (owner / verifier) | 1 : 0..N / 0..1 : 0..N | RESTRICT. |
| participant (prosumer) to listings | 1 : 0..N | RESTRICT. |
| listing to ledger rows | 1 : 0..N | RESTRICT. A traded listing cannot be deleted. |
| participant to ledger (buyer, seller) | 1 : 0..N each | RESTRICT. Participants are deactivated, never deleted. |
| zone to ledger | 1 : 0..N | RESTRICT. |
| trade to reversal | 1 : 0..1 | RESTRICT; `UNIQUE` allows one reversal. |

Rules MySQL cannot express across tables (so the application must uphold them and `01_verify_schema_and_seed.sql` checks them): sellers are prosumers; buyers are not operators; verifiers are operators.

## 6. Seed data

Deterministic and fictional: 3 zones, 10 participants, 252 readings (28 days x 9 meters; 225 verified, 27 unverified), 8 listings, 4 ledger trades.
Zones, participants 1-9, readings and listings 1-8 equal the backend mock repository's data (readings were emitted from its generator, seed 20261219). SQL-only additions are participant 10, emails, balances, and ledger rows 1-4 (M14, M15).

Edge cases covered: a part-sold listing (2), a filled one (6), a cancelled one (7), a stored-`open` listing past expiry (8, effective *expired*), a prosumer with negative surplus (5), a nearly empty wallet (9 has 2.40), a cross-zone trade (row 1), rounding (rows 3 and 4).

Live listings expire between 2027-01-12 and 2027-01-17 UTC. To keep demoing later (tested):

```sql
UPDATE energy_listings SET expires_at = expires_at + INTERVAL 60 DAY WHERE id IN (1,2,3,4,5);
```

## 7. Column to API field mapping (for the SQL repository)

| Table.column | API field | Note |
| --- | --- | --- |
| `microgrid_zones.capacity_kw` | `capacityKw` | `grid_status` is `gridStatus` |
| `participants.full_name` | `name` | `zone_id` is `zoneId` |
| `meter_readings.recorded_at` | `recordedAt` | ISO string |
| `meter_readings.battery_soc_pct` | `batteryStateOfChargePct` | |
| `meter_readings.verification_status` | `verificationStatus` | |
| `energy_listings.quantity_kwh`, `remaining_kwh`, `price_per_kwh` | `quantityKwh`, `remainingKwh`, `pricePerKwh` | `soldKwh` = quantity - remaining |
| `energy_ledger.id` | `entryId` / `tradeId` | see M07 |
| `energy_ledger.total_amount` | `totalCredits` | |

`mysql2` returns `DECIMAL` as exact **strings**. Keep them as strings (or scaled integers) for money; do not enable `decimalNumbers`.

## 8. Setup

Prerequisites: MySQL 8.4 server, the `mysql` command-line client or MySQL Workbench, and an administrative account. **No password is stored anywhere in the repository.**

### 8.1 Command line (recommended)

Store the connection once, with the password typed at a hidden prompt (kept outside the repository in `~/.mylogin.cnf`):

```bash
mysql_config_editor set --login-path=solargrid_admin --host=localhost --port=3306 --user=<admin_user> --password
```

Run from the repository root, **in this order**:

```bash
mysql --login-path=solargrid_admin < database/tables/00_create_database.sql
mysql --login-path=solargrid_admin < database/tables/01_create_tables.sql
mysql --login-path=solargrid_admin < database/tables/02_ledger_immutability_triggers.sql
mysql --login-path=solargrid_admin < database/seed/01_seed_demo_data.sql
mysql --login-path=solargrid_admin --table < database/queries/01_verify_schema_and_seed.sql
```

Without a login path, use `mysql -u <admin_user> -p < file.sql` (it prompts for the password). In Windows PowerShell `<` is not supported; either use `cmd.exe` or, inside the client, `SOURCE database/tables/01_create_tables.sql;` (forward slashes).

### 8.2 MySQL Workbench

1. Open a connection (Workbench asks for the password and stores it in the OS keychain if you choose).
2. For each file in the order above: **File > Open SQL Script**, then press the lightning-bolt **Execute** button (runs the whole file).
3. Read the Output panel; every script must finish with no error. The scripts contain no `DELIMITER` lines, so Workbench needs no special setup.
4. Run `01_verify_schema_and_seed.sql` and check the result tabs against the "EXPECT" comments. (Workbench itself was not available for testing here; the command-line path in 8.1 is the tested one. For the negative tests use the command line, because they need `--force` to continue after each expected error.)

### 8.3 Re-running and rebuilding

- Re-running `01_create_tables.sql` fails at once with error 1050 and changes nothing.
- Re-running the seed fails with error 1062 and loads nothing (it is one transaction).
- No script drops, truncates or deletes. To rebuild a **development** database you must do it yourself on purpose, for example `DROP DATABASE solargrid_ledger;`, and then repeat 8.1. Never do this on data you need.

### 8.4 Scratch database for the negative tests (and for backend tests)

Create the empty scratch database first, then build it with the same scripts under a different name:

```bash
mysql --login-path=solargrid_admin -e "CREATE DATABASE solargrid_ledger_test DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_0900_ai_ci"
for f in database/tables/01_create_tables.sql \
         database/tables/02_ledger_immutability_triggers.sql \
         database/seed/01_seed_demo_data.sql; do
  sed 's/solargrid_ledger/solargrid_ledger_test/g' "$f" | mysql --login-path=solargrid_admin
done
mysql --login-path=solargrid_admin --force -n < database/queries/02_constraint_negative_tests.sql
```

Expected: 34 errors with the numbers named in each test header, two tests that succeed (N29 and N31), and a final `ledger_rows = 4`. (A test database for the backend that needs to empty the ledger should skip script 02.)

### 8.5 Connecting from the backend (`mysql2`, tested)

```js
import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, // from .env (git-ignored)
  database: process.env.DB_NAME,
  timezone: 'Z',            // read/write DATETIME as UTC
  namedPlaceholders: true,
  decimalNumbers: false,    // keep DECIMAL as exact strings
});
pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
```

The application account named in `backend/.env.example` (`solargrid_app`) does not exist yet. Creating it, with least-privilege `GRANT`s (for example `INSERT, SELECT` only on `energy_ledger`), belongs to the database-security task. Never commit its password.

## 9. Known MySQL-version caveats

- **Tested on:** MySQL **8.4.0** (Linux, default `sql_mode`). **Not tested on:** 8.0.x, 9.x, MariaDB, Windows, or Workbench itself.
- `CHECK` constraints are enforced from 8.0.16 (8.4 enforces them; MariaDB and 5.7 behave differently). Verification query V03 asserts zero un-enforced checks.
- `utf8mb4_0900_ai_ci` exists only in MySQL 8.0+ (not MariaDB).
- The seed uses `VALUES ROW(...) AS v(col, ...)`, which needs 8.0.19+.
- A `CHECK` cannot use a column in a foreign key with `CASCADE`/`SET NULL`. This schema uses `RESTRICT` everywhere, which works and was tested.
- MySQL 8.4 disables `mysql_native_password` by default; use `caching_sha2_password` accounts and a current `mysql2`.
- `CURRENT_TIMESTAMP(3)` and `ON UPDATE` follow the **session** time zone, so every connection must run `time_zone = '+00:00'`.
- `AUTO_INCREMENT` values are not rolled back; ids can have gaps after failed inserts.
- `TRUNCATE` and `DROP TABLE` do not fire the ledger triggers. Withhold `DROP`/`TRUNCATE` from the application account.
- Changing an ENUM later needs `ALTER TABLE` (appending values is cheap).
- **Time-dependent output:** effective listing status uses the current UTC time. After 2027-01-12 the seeded live listings start to show as expired unless refreshed (section 6).

## 10. Verification performed

Run against a real MySQL 8.4.0 server: scripts 00, 01, 02 and the seed in order (all exit 0, no warnings); seed re-run rejected atomically; table re-run rejected; 14 of 14 invariant and data-quality checks PASS; all 36 negative tests produced the expected outcome; zone totals and per-participant surplus equal an independent computation from the backend generator; a real `mysql2` client read `DECIMAL` as strings and `DATETIME(3)` as UTC.

## 11. Proposed decision-log entries

| ID | Proposal |
| --- | --- |
| D-023 | Database enum values are lower-case and equal the API (except `entry_type`). |
| D-024 | Readings are identified by `recorded_at` (any UTC instant); hourly alignment is not enforced (amends D-005). |
| D-025 | Reading verification is `verified / unverified` with operator audit columns (amends D-006). |
| D-026 | Listing statuses are `open / filled / cancelled / expired`; partial fill is derived (amends D-007). |
| D-027 | Listings are editable while open; the ledger snapshot protects history (amends D-007). |

## 12. Open questions for the team

1. Is `DISPUTED` required by the course brief (README) or illustrative? (M08)
2. Hourly readings (D-005) or arbitrary instants (current API)? (M02)
3. Should listing price and quantity be immutable (spec) or editable (current API)? (M05)
4. Should the mock seed gain the operator and ledger rows so both adapters match? (M14, M15)
5. Does any teammate already have SQL? If so, diff it against sections 3 and 4.
