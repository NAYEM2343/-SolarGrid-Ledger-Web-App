# SolarGrid Ledger — MySQL 8.4 Team Handoff Guide

> **Audience:** Group members responsible for implementing, fixing, wiring, and verifying the **MySQL 8.4** database layer.
> **Baseline date:** `2026-12-26` | **Default app mode:** `DATA_SOURCE=mock` (preserved; runs with Node.js 18+ only)
> **Scope rule honored:** All existing files under `database/`, `docker-compose.yml`, `backend/src/config/db.js`, `backend/src/repositories/mysql/**`, and `backend/src/tests/mysqlRepositories.test.js` have been **preserved completely untouched** so the database team owns every MySQL/SQL change cleanly with zero merge conflicts.

---

## 1. Architecture & Ground Rules

- **Stack:** MySQL `8.4` (InnoDB, `utf8mb4`, `utf8mb4_0900_ai_ci`, session `time_zone = '+00:00'`, `DATETIME(3)` UTC) via `mysql2/promise` (**raw parameterized SQL only — NO ORM**).
- **Exact Table Count (1 + 10):**
  - **1 shared login/accounts table** *(not counted as a domain table)*: `participants`
  - **4 existing core domain tables** *(DDL ready in `database/tables/01_create_tables.sql`)*: `microgrid_zones`, `meter_readings`, `energy_listings`, `energy_ledger`
  - **6 pending expanded domain tables** *(implemented in `DATA_SOURCE=mock` today; blueprint ready in [`docs/DATABASE_10_TABLE_CONTRACT.md`](DATABASE_10_TABLE_CONTRACT.md))*: `smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, `carbon_certificates`
- **Units & Policy:**
  - Energy: `kWh` (`DECIMAL(10,3)` readings, `DECIMAL(12,3)` listings/ledger)
  - Power rating: `kW` (`DECIMAL(10,2)` zone capacity, `DECIMAL(6,2)` smart meter rated capacity)
  - Credits: demo Solar Credits (`SC`, `DECIMAL(14,2)` balances/totals, `DECIMAL(10,2)` price per kWh)
  - Foreign keys: **`ON DELETE RESTRICT ON UPDATE RESTRICT`** everywhere (no cascading deletes)
  - Never commit `.env` files, real passwords, or login credentials.
- **No silent fallback:** `backend/src/repositories/index.js` switches strictly on `DATA_SOURCE` (`mock` vs `mysql`). Do **not** add silent fallback to mock data or fake MySQL responses.

---

## 2. Current MySQL Implementation Status (Untouched Baseline)

| Area | Files Present Today | Status |
| :--- | :--- | :--- |
| Docker Compose MySQL 8.4 | `docker-compose.yml` | Present; **not run in this workspace** (port `3306` unavailable) |
| Init Script | `database/docker-init/00_init.sh` | Applies core-5 scripts + grants; **missing `UPDATE` on `microgrid_zones` & `INSERT` on `participants`** |
| Core 5 DDL | `database/tables/00_create_database.sql`, `01_create_tables.sql` | Ready (5 tables, 9 FKs, `CHECK`/`UNIQUE` constraints, indexes) |
| Immutability Triggers | `database/tables/02_ledger_immutability_triggers.sql` | Ready (`trg_energy_ledger_block_update`, `trg_energy_ledger_block_delete`) |
| Views (3) | `database/programmable/01_views.sql` | Ready (`vw_zone_verified_energy_summary`, `vw_marketplace_active_listings`, `vw_energy_ledger_enriched`) |
| UDFs (2) & Stored Procedure (1) | `database/programmable/02_functions_and_procedures.sql` | Ready, **2 fixes needed** (see §3.3 & §3.4 below) |
| Seed Data | `database/seed/01_seed_demo_data.sql` | Ready (3 zones, 10 participants, 252 readings, 8 listings, 4 trades); **fixed expiry dates need relative update** (see §3.5) |
| Academic & QA Scripts | `database/queries/01_verify_schema_and_seed.sql`, `02_constraint_negative_tests.sql`, `03_coursework_queries.sql`, `04_coursework_dml_and_transactions.sql`, `05_coursework_privileges.sql` | Ready; **`05_coursework_privileges.sql` needs 2 grant fixes + `REVOKE` order fix** (see §3.2) |
| Member Evidence | `database/member_contributions/` (`README.md` + `member1..5_*.sql`) | Preserved untouched |
| MySQL Repositories | `backend/src/repositories/mysql/{mysqlEnergyRepository,mysqlMarketplaceRepository,mysqlTradeRepository}.js` | Core-5 wired; **`mysqlTradeRepository.js` needs 3 parity/safety fixes** (see §3.6); **`mysqlOperationsRepository.js` does not exist yet** (`repositories/index.js:67` returns `operations: null`) |
| MySQL Reporting | `backend/src/modules/analytics/reporting/mysqlReportingSource.js` | Implemented (incl. live **self-join** on `energy_ledger` at lines 284–285) |
| Unit Tests (Mocked Pool) | `backend/src/tests/mysqlRepositories.test.js` | Existing tests pass; **live MySQL 8.4 contract tests `NOT RUN`** |

---

## 3. Exact Core-5 SQL & MySQL Repository Corrections Required

Every issue below was verified directly on disk. Apply these inside your database branch and verify on MySQL 8.4.

### 3.1 `database/docker-init/00_init.sh` (lines 32–33) — Missing App Grants
- **Problem:** `solargrid_app` has `SELECT` only on `microgrid_zones` (causes MySQL error `1142` on `PATCH /api/zones/:id/status`) and `SELECT, UPDATE` only on `participants` (causes MySQL error `1142` on `POST /api/participants` / Admin `Add user`).
- **Required change:**
```sql
GRANT SELECT, UPDATE ON \`${DB_NAME}\`.microgrid_zones TO '${MYSQL_USER}'@'%';
GRANT SELECT, INSERT, UPDATE ON \`${DB_NAME}\`.participants TO '${MYSQL_USER}'@'%';
```
- Also update the comment header above line 29 to mention `UPDATE` on `microgrid_zones` and `INSERT` on `participants`. Keep `energy_ledger` strictly **`SELECT, INSERT` ONLY** (never grant `UPDATE`, `DELETE`, `DROP`, or `TRUNCATE`).

### 3.2 `database/queries/05_coursework_privileges.sql` (lines 23–24, 41) — Missing Grants & Error `1147`
- **Problem 1:** Lines 23–24 are missing `UPDATE` on `microgrid_zones` and `INSERT` on `participants`.
- **Problem 2:** Line 41 executes `REVOKE UPDATE, DELETE ON solargrid_ledger.energy_ledger FROM 'solargrid_app'@'localhost';` without ever granting `UPDATE` or `DELETE` first — on a fresh MySQL 8.4 run this fails with **ERROR 1147 (`no such grant defined`)**.
- **Required change:**
```sql
-- Lines 23-24
GRANT SELECT, UPDATE ON solargrid_ledger.microgrid_zones TO 'solargrid_app'@'localhost';
GRANT SELECT, INSERT, UPDATE ON solargrid_ledger.participants TO 'solargrid_app'@'localhost';

-- Line 41 (run during offline provisioning only; ends with SELECT, INSERT ONLY)
GRANT UPDATE, DELETE ON solargrid_ledger.energy_ledger TO 'solargrid_app'@'localhost';
REVOKE UPDATE, DELETE ON solargrid_ledger.energy_ledger FROM 'solargrid_app'@'localhost';
```
- Confirm with `SHOW GRANTS FOR 'solargrid_app'@'localhost';` that `energy_ledger` retains **`SELECT, INSERT` only**.

### 3.3 `database/programmable/02_functions_and_procedures.sql` (line 47) — UDF Determinism
- **Problem:** `fn_effective_listing_status(p_status, p_expires_at)` calls `UTC_TIMESTAMP(3)` on line 49, so declaring it `DETERMINISTIC` violates MySQL determinism semantics (and can cause unsafe optimizer caching or binary-logging issues).
- **Required change:** Replace `DETERMINISTIC` at line 47 with:
```sql
RETURNS VARCHAR(20)
NOT DETERMINISTIC
READS SQL DATA
```
*(Alternatively, pass `p_now DATETIME(3)` as a third argument and keep `DETERMINISTIC` — update callers in `mysqlMarketplaceRepository.js` and `mysqlReportingSource.js` if you take that route.)*

### 3.4 `database/programmable/02_functions_and_procedures.sql` (lines 77–130) — `sp_execute_trade` Active-Account Checks
- **Problem:** `sp_execute_trade` checks `v_buyer_role` and `v_buyer_balance`, but does **not** verify `is_active = 1` for **buyer** or **seller** under the wallet `FOR UPDATE` lock. (HTTP `demoIdentity` blocks inactive buyers at the API layer, but direct SQL callers or concurrent operator suspensions during checkout must also be blocked inside the procedure.)
- **Required change (preserve all existing locks, rounding, balance checks, `EXIT HANDLER` rollback, and ledger insert):**
  1. Declare `v_buyer_active TINYINT;` and `v_seller_active TINYINT;`.
  2. After the sorted-order `FOR UPDATE` lock on `participants`, read `role, wallet_balance, is_active` for `p_buyer_id` and `is_active` for `v_seller_id`:
```sql
  SELECT role, wallet_balance, is_active
    INTO v_buyer_role, v_buyer_balance, v_buyer_active
    FROM participants
   WHERE id = p_buyer_id;

  SELECT is_active
    INTO v_seller_active
    FROM participants
   WHERE id = v_seller_id;

  IF v_buyer_role IS NULL OR v_buyer_role = 'operator' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Buyer cannot execute trades.';
  END IF;
  IF v_buyer_active IS NULL OR v_buyer_active <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Buyer account is inactive.';
  END IF;
  IF v_seller_active IS NULL OR v_seller_active <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seller account is inactive.';
  END IF;
```

### 3.5 `database/seed/01_seed_demo_data.sql` (lines 133–140) — Relative Listing Expiry Dates
- **Problem:** Listings `1–5` have hardcoded `expires_at` values (`2027-01-12..17`). After `2027-01-12`, a fresh database seed will have **zero** open listings!
- **Required change:** Replace the fixed `expires_at` strings on **listings `1–5` only** with `GREATEST(DATE_ADD(<created_at>, INTERVAL 1 DAY), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL N DAY))` (e.g. `25, 27, 26, 29, 24` days), preserving `ck_energy_listings_expiry (expires_at > created_at)` even if a clock skews earlier than Dec 2026. Keep listing `6` (`filled`), listing `7` (`cancelled`), and listing `8` (stored `'open'`, past `expires_at` → derived `'expired'`) unchanged.
- **Note on analytics window:** Seeded `meter_readings` (`2026-11-21..2026-12-18`) and `energy_ledger` (`2026-12-11..18`) will age out of the default 30-day `/api/analytics/*` window unless users select that date range or the team adds relative offsets during fresh seeding (note: `meter_readings` triggers aren't involved, so relative `DATE_SUB` is safe if you also update `energy_ledger` dates coherently).

### 3.6 `backend/src/repositories/mysql/mysqlTradeRepository.js` — Parity & Safety Fixes
Fix all four items in `mysqlTradeRepository.js` and add unit tests in `backend/src/tests/mysqlRepositories.test.js`:

1. **Import `toCents`:** `import { toCents } from '../../shared/money.js';`
2. **Map new `sp_execute_trade` signals in `mapProcedureSignalError` (lines 76–96):**
   - `'Buyer account is inactive.'` → `new TradeError('ACCOUNT_INACTIVE', 403, 'This account has been deactivated by an operator.')`
   - `'Seller account is inactive.'` → `E.listingUnavailable('seller account suspended')` *(exact mock parity with `trade.service.js:60-61`)*
3. **Check `actor.isActive` in `requireActor` (lines 105–107):**
   - Reject `actor.isActive === false || actor.isActive === 0` with `new TradeError('ACCOUNT_INACTIVE', 403, 'This account has been deactivated by an operator.')`.
4. **Add balance & remaining projections to `quote()` (lines 164–210):**
   - Select `s.is_active AS seller_is_active` in the listing query; throw `E.listingUnavailable('seller account suspended')` if `0`/`false`.
   - Query `SELECT wallet_balance, is_active FROM participants WHERE id = ? LIMIT 1` for `actor.id`; throw `403 ACCOUNT_INACTIVE` if `0`/`false`.
   - Return:
     - `remainingAfterKwh: fromMilliKwh(remainingMilli - milli)`
     - `buyerBalance: buyerRow ? Number(buyerRow.wallet_balance) : undefined`
     - `projectedBalance: buyerBalance !== undefined ? (toCents(buyerBalance) - toCents(totalCredits)) / 100 : undefined`
5. **Exclude reversed trades from `listLedger()` summary (lines 391–401):**
   - Add **`AND effective_status = 'completed'`** to the `WHERE` clause on `vw_energy_ledger_enriched` so reversed `P2P_TRADE` rows do **not** inflate `bought_kwh`, `sold_kwh`, `spent_credits`, or `earned_credits` (exact parity with mock `trade.service.js:380`).
6. **Add unit tests** in `backend/src/tests/mysqlRepositories.test.js` verifying the 2 new signal mappings, `quote()` returning all 3 projection fields + rejecting inactive seller, and `listLedger()` summary SQL containing `effective_status = 'completed'`.

### 3.7 `backend/src/repositories/mysql/mysqlMarketplaceRepository.js` — Known Parity Notes
- **Tariff validation (depends on §4 `tariff_plans`):** Currently `energy_listings` uses the static `[0.01, 1000]` SC/kWh band in MySQL mode. Once `tariff_plans` is implemented (§4), enforce the seller's active zone tariff `[min_price_per_kwh, max_price_per_kwh]` on `POST /api/listings` and `PATCH /api/listings/:id`, returning `400 TARIFF_PRICE_OUT_OF_RANGE` (matching mock mode).
- **Multi-instance concurrency note:** `runExclusive` serializes capacity checks inside one Node process only. For multi-instance deployments, lock the seller row (`SELECT id FROM participants WHERE id = ? FOR UPDATE`) inside a transaction when creating or increasing a listing.
- **Listing ID type note:** Mock `trade.service.js` expects string `listingId`; MySQL accepts numeric or string — keep `listingId` parsing consistent when testing both modes.

---

## 4. Six Missing MySQL Operations Tables (Full Implementation Scope)

All six tables below already work end-to-end in `DATA_SOURCE=mock` via `backend/src/repositories/mock/mockOperationsRepository.js` and are wired in the Resident Portal (`/user/*`) and Admin Console (`/admin/*`).

**Complete column types, `CHECK` constraints, `UNIQUE` indexes, seed row counts, and repository method signatures live in [`docs/DATABASE_10_TABLE_CONTRACT.md`](DATABASE_10_TABLE_CONTRACT.md).**

### Required Deliverables from the Database Team
1. **New DDL Script** (e.g. `database/tables/03_create_operations_tables.sql` — run after `01_create_tables.sql`, **no `DROP` / no `IF NOT EXISTS`**):
   1. `smart_meters` (9 seeded rows, 1 per non-operator resident, `UNIQUE(participant_id)`, `UNIQUE(serial_number)`)
   2. `tariff_plans` (3 seeded active rows, 1 per zone, `min_price_per_kwh < max_price_per_kwh`)
   3. `wallet_transactions` (17 seeded rows: 9 `OPENING_CREDIT` + 8 trade debit/credit rows reconciling exactly to `participants.wallet_balance`)
   4. `grid_maintenance_logs` (4 seeded rows across zones, including open degradation log matching the seeded degraded zone)
   5. `trade_disputes` (2 seeded rows: 1 `open` on unreversed trade, 1 `dismissed`)
      - **MySQL 8.4 gotcha:** Partial unique indexes (`WHERE status IN (...)`) are not supported. Enforce at most one `open`/`under_review` dispute per `ledger_id` via either a `FOR UPDATE` transaction lock or a generated nullable column `open_ledger_id = IF(status IN ('open','under_review'), ledger_id, NULL)` with a `UNIQUE` constraint.
   6. `carbon_certificates` (3 seeded rows for top prosumers, `UNIQUE(certificate_code)`, `UNIQUE(participant_id, period_start, period_end)`)
   7. **Additive FK on `meter_readings`:** Add nullable `meter_id INT UNSIGNED NULL`, `FOREIGN KEY (meter_id) REFERENCES smart_meters(id) ON DELETE RESTRICT ON UPDATE RESTRICT` (preserve existing readings if backfilled via `participant_id`).
2. **Append-Only Triggers** (e.g. `database/tables/04_wallet_immutability_triggers.sql`):
   - `trg_wallet_transactions_block_update` (`BEFORE UPDATE ON wallet_transactions` → `SIGNAL SQLSTATE '45000'`)
   - `trg_wallet_transactions_block_delete` (`BEFORE DELETE ON wallet_transactions` → `SIGNAL SQLSTATE '45000'`)
3. **Update `database/docker-init/00_init.sh` & `database/queries/05_coursework_privileges.sql`:**
   - Apply the new DDL, trigger, and seed files in strict FK order.
   - Least-privilege grants for `solargrid_app`:
     - `smart_meters`: `SELECT, UPDATE` (plus `INSERT` if adding meters later)
     - `tariff_plans`: `SELECT, UPDATE`
     - `wallet_transactions`: **`SELECT, INSERT` ONLY** (append-only!)
     - `grid_maintenance_logs`: `SELECT, INSERT, UPDATE`
     - `trade_disputes`: `SELECT, INSERT, UPDATE, DELETE` (allows raiser to withdraw `open` disputes)
     - `carbon_certificates`: `SELECT, INSERT`
4. **Seed Script** (e.g. `database/seed/02_seed_operations_data.sql`) mirroring `backend/src/repositories/mock/seedOperations.js` so `balance_after_sc` reconciles with `participants.wallet_balance`.
5. **Create `backend/src/repositories/mysql/mysqlOperationsRepository.js`:**
   - Implement the exact async method interface listed in [`docs/DATABASE_10_TABLE_CONTRACT.md` §4](DATABASE_10_TABLE_CONTRACT.md) (matching `mockOperationsRepository.js`).
   - Use **raw parameterized SQL** only (`?` placeholders, zero string interpolation of user input).
6. **Wire into Backend:**
   - `backend/src/repositories/index.js:67`: replace `operations: null` with `operations: createMysqlOperationsRepository(pool)`.
   - `backend/src/app.js:193`: once `operationsRepository` is non-null, all 6 Express routers mount automatically (`/api/meters`, `/api/tariffs`, `/api/wallets`, `/api/maintenance`, `/api/disputes`, `/api/certificates`).
   - `backend/src/modules/admin/admin.routes.js:74-77`: replace the 4 `0` placeholders (`activeSmartMeters`, `openMaintenanceLogs`, `openDisputes`, `issuedCertificates`) with real `COUNT(*)` SQL queries.
   - **Atomic wallet statement writes:** Extend `sp_execute_trade` (and `mysqlTradeRepository.js:reverse`) to append matching `wallet_transactions` rows (`TRADE_DEBIT`/`TRADE_CREDIT` or `REVERSAL_REFUND`/`REVERSAL_CLAWBACK`) inside the **same MySQL transaction**.
   - **Automatic maintenance logging:** Ensure `PATCH /api/zones/:id/status` and `PATCH /api/meters/:id/status` log matching rows in `grid_maintenance_logs` (matching mock route behavior).
   - **Tariff bounds enforcement:** Enforce seller's active zone `tariff_plans` `[min_price_per_kwh, max_price_per_kwh]` inside `mysqlMarketplaceRepository.js` / listings service.
   - **No fake fallbacks:** Keep `operations: null` until the real MySQL tables and repository exist and pass live tests.

---

## 5. API Integration Checklist (Must Work Identically in `DATA_SOURCE=mysql`)

- **Core-5 + Auth:**
  - `POST /api/participants` (requires `INSERT` grant on `participants`, returns `409 EMAIL_ALREADY_EXISTS` on `ER_DUP_ENTRY`, computes `SG-XXXXXX` code deterministically with no schema change)
  - `PATCH /api/zones/:id/status` (requires `UPDATE` grant on `microgrid_zones`)
  - `POST /api/trades/quote` (returns `buyerBalance`, `projectedBalance`, `remainingAfterKwh`, enforces active buyer & seller)
  - `POST /api/trades` (via `sp_execute_trade` with active buyer/seller checks + `wallet_transactions` writes)
  - `GET /api/ledger` (excludes reversed `P2P_TRADE` rows from `summary`)
  - `POST /api/ledger/:entryId/reverse` (append-only `REVERSAL` + `wallet_transactions` refund/clawback)
  - Automatic background telemetry (`backend/src/simulator/`): calls `readingsService.createReading` (`unverified`, UTC `<= now`, consumers `0.000 kWh`, respects zone `gridStatus` and `smart_meters.meterStatus` once wired)
- **Expanded 6 Operations Routers (auto-mounted once `operationsRepository` is provided):**
  - `/api/meters` (`GET /`, `GET /models` [`DISTINCT`], `PATCH /:id/status`)
  - `/api/tariffs` (`GET /`, `PATCH /:id`)
  - `/api/wallets` (`GET /transactions`, `GET /activity` [`UNION ALL`])
  - `/api/maintenance` (`GET /`, `POST /`, `PATCH /:id/resolve`)
  - `/api/disputes` (`GET /`, `POST /`, `DELETE /:id` [real user `DELETE`], `PATCH /:id/resolve`)
  - `/api/certificates` (`GET /`, `POST /issue`, `GET /summary?minOffsetKg=N` [`GROUP BY ... HAVING`])
  - `GET /api/admin/overview` (returns real counts instead of `0` placeholders for the 4 new KPIs)

*(Preserve the `{ success: true, data, meta }` / `{ success: false, error: { code, message, details } }` envelopes across every endpoint.)*

---

## 6. CSE 384 SQL Requirements & 5-Member Ownership

- Complete rubric mapping: [`docs/CSE384_SQL_REQUIREMENTS_MATRIX.md`](CSE384_SQL_REQUIREMENTS_MATRIX.md)
  - **Self-join:** Already live in `backend/src/modules/analytics/reporting/mysqlReportingSource.js:284-285` (`GET /api/analytics/activity`).
  - **`DISTINCT`:** Live in mock (`GET /api/meters/models`); wire in MySQL with `SELECT DISTINCT inverter_model FROM smart_meters ORDER BY inverter_model ASC;`.
  - **`HAVING`:** Live in mock (`GET /api/certificates/summary?minOffsetKg=N`); wire in MySQL with `GROUP BY zone_id HAVING SUM(co2_offset_kg) >= ?`.
  - **`UNION` / `UNION ALL`:** Live in mock (`GET /api/wallets/activity`); wire in MySQL combining `energy_ledger` + `wallet_transactions` ordered by `created_at DESC`.
  - **Preserve `database/queries/03_coursework_queries.sql` (`Q01–Q14`)** as standalone academic evidence.
- Balanced 5-member table allocation (2 counted domain tables each + `participants` as shared login infrastructure): [`docs/TEAM_DATABASE_CONTRIBUTIONS.md`](TEAM_DATABASE_CONTRIBUTIONS.md).
  - Existing files in `database/member_contributions/` (`member1..5_*.sql`) remain preserved.

---

## 7. Live MySQL 8.4 Setup & Testing Instructions

### Step 1 — Start Docker MySQL 8.4
```powershell
docker compose up -d
docker compose ps   # wait until solargrid-mysql reports "healthy"
```
*(To rebuild from scratch after modifying init scripts: `docker compose down -v; docker compose up -d` — **never** run `down -v` against data you need to keep.)*

### Step 2 — Configure `backend/.env` Locally (Never Commit `.env`)
```env
DATA_SOURCE=mysql
DB_HOST=localhost
DB_PORT=3306
DB_USER=solargrid_app
DB_PASSWORD=<your_local_password>
DB_NAME=solargrid_ledger
DB_POOL_SIZE=10
REPORTING_ALIAS_SALT=change-me-demo-salt
ACCESS_CODE_SALT=change-me-demo-salt
AUTO_TELEMETRY_ENABLED=true
AUTO_TELEMETRY_INTERVAL_SEC=30
AUTO_TELEMETRY_MAX_TICKS=40
```

### Step 3 — Run Verification Commands
```powershell
# 1. Start backend & check startup log shows UTC +00:00
cd backend
npm run dev
# Expect: [startup] Connected to MySQL (solargrid_ledger, session time_zone=+00:00)

# 2. All unit/contract/analytics tests
npm test
npm run test:contract
npm run test:analytics

# 3. Live MySQL 8.4 repository contract tests
$env:RUN_MYSQL_CONTRACT_TESTS="true"; $env:DATA_SOURCE="mysql"; npm run test:contract

# 4. Schema, invariant (I1-I7, DQ1-DQ7), and reconciliation script
Get-Content ..\database\queries\01_verify_schema_and_seed.sql -Raw | docker exec -i solargrid-mysql mysql -u root -p solargrid_ledger

# 5. Privilege check (confirm solargrid_app has SELECT/INSERT only on energy_ledger & wallet_transactions)
docker exec -it solargrid-mysql mysql -u root -p -e "SHOW GRANTS FOR 'solargrid_app'@'%';"

# 6. Trigger immutability smoke test (BOTH must fail with ERROR 1644 / SQLSTATE 45000)
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "UPDATE energy_ledger SET reason = 'tamper' WHERE id = 1;"
docker exec -it solargrid-mysql mysql -u root -p solargrid_ledger -e "DELETE FROM energy_ledger WHERE id = 1;"

# 7. Negative constraint tests (RUN ON A SEPARATE SCRATCH DB: solargrid_ledger_test!)
# Load 01_create_tables.sql (+ 02 triggers) into solargrid_ledger_test, then execute:
#   database/queries/02_constraint_negative_tests.sql
```

### Step 4 — Verify Full Dual-Portal End-to-End Against Live MySQL
- Open `http://localhost:5173` (not `127.0.0.1`).
- Confirm readiness pill switches to **`MySQL Live`**.
- Verify Resident Portal (`/user/dashboard`, `/user/marketplace` create/edit/quote/trade, `/user/ledger` + Wallet Statement + Unified Activity, `/user/disputes` raise/withdraw, `/user/impact` certificates).
- Verify Admin Console (`/admin/overview` real KPIs, `/admin/verifications`, `/admin/operations` meters/tariffs/maintenance/certificates, `/admin/disputes` reverse, `/admin/ledger`, `/admin/directory` `Add user` + zone status + suspend/restore, `/admin/analytics`).
- Confirm **mock mode still passes** after switching `DATA_SOURCE=mock` back as the default in `backend/.env.example`.

---

## 8. Suggested Git Branching & PR Order for Group Members
1. `db/core5-fixes` — apply §3.1–§3.6 + add `mysqlRepositories.test.js` coverage; verify `01_verify_schema_and_seed.sql` & live contract tests.
2. `db/ops-ddl-and-seed` — add 6 new tables DDL + `meter_readings.meter_id` FK + `wallet_transactions` triggers + seed + grants (§4.1–§4.4).
3. `db/mysql-ops-repo` — implement `mysqlOperationsRepository.js`, wire `repositories/index.js`, `admin.routes.js`, `mysqlMarketplaceRepository.js` tariff check, and transactional `wallet_transactions` inserts (§4.5–§4.6).
4. `docs/team-sql-evidence` — add member-owned second `.sql` files in `database/member_contributions/`, replace `Member 1..5` placeholders in `docs/TEAM_DATABASE_CONTRIBUTIONS.md`, and attach live MySQL 8.4 output screenshots.
