# SolarGrid Ledger — MySQL 8.4 Group Handoff Guide

This guide documents every database change required for the five-member CSE 384 database team to bring **MySQL 8.4** (`DATA_SOURCE=mysql`) into full parity with the redesigned **mock-mode microgrid simulation** (`DATA_SOURCE=mock`).

> **Group Ownership Rule:** `database/`, `docker-compose.yml`, `backend/src/config/db.js`, `backend/src/repositories/mysql/`, and `backend/src/modules/analytics/reporting/mysqlReportingSource.js` were **not modified** during the microgrid redesign. Live MySQL 8.4 / Docker was **not run or verified** in the redesign environment.

---

## 1. CSE 384 Table Count Constraint (1 + 10)

Keep the exact CSE 384 coursework count:
- **1 login/accounts table:** `participants`
- **10 counted domain tables:**
  1. `microgrid_zones`
  2. `meter_readings`
  3. `energy_listings`
  4. `energy_ledger`
  5. `smart_meters`
  6. `tariff_plans`
  7. `wallet_transactions`
  8. `grid_maintenance_logs`
  9. `trade_disputes`
  10. `carbon_certificates`

### Optional Future Table Proposal (Requires Explicit Team Approval)
Right now, microgrid interconnections live in config (`backend/src/config/bdAssumptions.js` → `DEFAULT_INTERCONNECTIONS`, all 3 corridors `enabled: false`). Do **not** add an 11th counted domain table without instructor/team approval. If later approved, the schema should be:

```sql
CREATE TABLE microgrid_interconnections (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  from_zone_id INT UNSIGNED NOT NULL,
  to_zone_id INT UNSIGNED NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  capacity_kw DECIMAL(10,3) NOT NULL,
  loss_rate DECIMAL(5,4) NOT NULL DEFAULT 0.0300,
  notes VARCHAR(255) NULL,
  CONSTRAINT chk_ic_distinct_zones CHECK (from_zone_id <> to_zone_id),
  CONSTRAINT chk_ic_capacity CHECK (capacity_kw > 0),
  CONSTRAINT chk_ic_loss CHECK (loss_rate >= 0 AND loss_rate < 1),
  UNIQUE KEY uq_ic_pair (from_zone_id, to_zone_id),
  FOREIGN KEY (from_zone_id) REFERENCES microgrid_zones(id),
  FOREIGN KEY (to_zone_id) REFERENCES microgrid_zones(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

---

## 2. Pending Schema DDL (6 Blueprint-Only Domain Tables)

Currently `database/tables/01_create_tables.sql` creates only the 5 core tables (`participants`, `microgrid_zones`, `meter_readings`, `energy_listings`, `energy_ledger`), and `operations` is `null` in MySQL mode (`404` on `/api/meters`, `/api/tariffs`, `/api/wallets`, `/api/maintenance`, `/api/disputes`, `/api/certificates`).

Implement DDL, foreign keys, check constraints, and indexes for:
1. **`smart_meters`** — `id`, `participant_id` (UNIQUE FK), `zone_id` (FK), `serial_number` (UNIQUE, BD prefixes `SM-MIR-*`, `SM-DHA-*`, `SM-AGR-*`), `inverter_model`, `rated_capacity_kw DECIMAL(8,3) > 0`, `meter_status ENUM('active','maintenance','faulty')`, `installed_at`.
2. **`tariff_plans`** — `id`, `zone_id` (FK), `plan_name`, `min_price_per_kwh DECIMAL(8,2)` (default `4.63`), `max_price_per_kwh DECIMAL(8,2)` (default `17.35`), `utility_feed_in_rate DECIMAL(8,2)`, `co2_factor_kg_per_kwh DECIMAL(6,3)` (default `0.620`), `is_active TINYINT(1)`. Enforce `CHECK (min_price_per_kwh >= 0.01 AND min_price_per_kwh < max_price_per_kwh AND max_price_per_kwh <= 1000)` and prevent deactivating a zone's last active plan.
3. **`wallet_transactions`** — Append-only (`BEFORE UPDATE`/`BEFORE DELETE` triggers raising `SQLSTATE '45000'`), `id`, `participant_id` (FK), `ledger_id` (nullable FK), `tx_type ENUM('OPENING_CREDIT','TRADE_DEBIT','TRADE_CREDIT','REVERSAL_REFUND','REVERSAL_CLAWBACK')`, `amount_bdt DECIMAL(12,2)`, `balance_after_bdt DECIMAL(12,2) >= 0`, `note`, `created_at DATETIME(3)`.
4. **`grid_maintenance_logs`** — `id`, `zone_id` (FK), `meter_id` (nullable FK), `event_type ENUM('OUTAGE','DEGRADATION','INSPECTION','METER_FAULT','RESTORED')`, `severity ENUM('low','medium','high')`, `notes VARCHAR(255)`, `started_at DATETIME(3)`, `resolved_at DATETIME(3) NULL`.
5. **`trade_disputes`** — `id`, `ledger_id` (FK), `raised_by` (FK), `status ENUM('open','under_review','resolved_reversed','dismissed')`, `reason VARCHAR(255)`, `resolved_by` (nullable FK), `resolution_note VARCHAR(255) NULL`, `reversal_ledger_id` (nullable FK), `created_at`, `resolved_at`. Enforce single open/under_review dispute per `ledger_id` via trigger or generated column unique index.
6. **`carbon_certificates`** — `id`, `certificate_code` (UNIQUE), `participant_id` (FK), `zone_id` (FK), `tariff_plan_id` (FK), `period_start DATETIME(3)`, `period_end DATETIME(3)`, `verified_generated_kwh DECIMAL(12,3)`, `co2_factor_kg_per_kwh DECIMAL(6,3)`, `co2_offset_kg DECIMAL(12,3)`, `issued_by` (FK), `issued_at DATETIME(3)`. Enforce non-overlapping periods per participant via trigger/transaction lock. Preserve historical `0.450` factor on pre-issued seed certificates.

Also add `zone_id` (or derive consistently via `energy_listings.zone_id`) and optional `meter_id` FK on `meter_readings` so reading queries & microgrid energy balances bind directly to physical meter capacity.

---

## 3. Confirmed Bugs in Existing SQL / Init / Privilege Scripts

1. **`database/docker-init/00_init.sh`**
   - Convert **CRLF (`\r\n`) → LF (`\n`)** so Linux container entrypoint executes cleanly.
   - Add missing grants for `solargrid_app`:
     - `GRANT UPDATE ON solargrid_ledger.microgrid_zones TO 'solargrid_app'@'%';`
     - `GRANT INSERT ON solargrid_ledger.participants TO 'solargrid_app'@'%';`
     - Least-privilege grants on the 6 new domain tables once created (`SELECT`/`INSERT` only on `wallet_transactions`, `SELECT`/`INSERT`/`UPDATE`/`DELETE` on `trade_disputes` only for open withdrawals, etc.).
2. **`database/queries/05_coursework_privileges.sql:41`**
   - Runs `REVOKE` before `GRANT`, which throws MySQL error `1147` on a fresh database. Move `GRANT` before `REVOKE` or guard cleanly.
3. **`database/programmable/02_functions_and_procedures.sql`**
   - **`fn_effective_listing_status`:** Remove `DETERMINISTIC` because it compares against `UTC_TIMESTAMP(3)` / `NOW()` (or pass `p_now DATETIME(3)` explicitly as a parameter).
   - **`sp_execute_trade`:**
     - Check `is_active = 1` on **both** buyer and seller inside the transaction (`SELECT ... FOR UPDATE`).
     - Reject `operator` accounts (`OPERATOR_CANNOT_TRADE`).
     - **Enforce microgrid boundary:** verify `buyer.zone_id = seller.zone_id` (and listing's seller zone matches) unless an explicitly enabled interconnection exists. Reject with `SQLSTATE '45000'` / error code `CROSS_ZONE_TRADE_NOT_ALLOWED`.
     - Check zone operating status (`grid_status <> 'offline'` for cross-zone transfers; mirror backend `canTransferEnergy`).
     - Replace any bare `SELECT` with `SELECT ... INTO` so `mysql2` does not receive stray result sets.
     - Use integer-paisa (`ROUND(qty * price * 100) / 100`) arithmetic matching `trade.service.js`.
     - Append `TRADE_DEBIT` / `TRADE_CREDIT` rows to `wallet_transactions` inside the same transaction.
4. **Seed Data Alignment (`database/seed/01_seed_demo_data.sql`)**
   - Update zone names/locations to Bangladesh sample microgrids:
     - Zone 1: `Mirpur` (`Dhaka — sample location`)
     - Zone 2: `Dhanmondi` (`Dhaka — sample location`)
     - Zone 3: `Agrabad` (`Chattogram — sample location`)
   - Update meter serials from `SM-RIV/HIL/LAK-*` → `SM-MIR/DHA/AGR-*`.
   - **Eliminate cross-zone seed trades** (match `seedOperations.js` & `seedData.js`):
     - Trade #1 buyer must be `#8 Rafiq Uddin` (Zone 3 Agrabad), not `#5 Farah Ahmed`.
     - Trade #4 buyer must be `#2 Tariq Hossain` (Zone 1 Mirpur), not `#6 Jahid Mondal`.
     - Dispute #2 `raised_by` must be `#8`.
     - Reconciled opening/current balances: `#1 538.75`, `#2 304.91`, `#3 106.34`, `#4 300.00`, `#5 220.00`, `#6 150.00`, `#7 424.00`, `#8 173.60`, `#9 2.40`, `#10 0.00`.
   - Update listing price bounds to **৳4.63–৳17.35/kWh** and active tariff CO₂ factor to **`0.620` kg/kWh** (leaving historical pre-issued cert #1 at `0.450`).
   - Recalibrate seed solar reading profiles to ~1,200 kWh/kWp/year average and Dhaka daytime hours (no nighttime solar generation).

---

## 4. Pending Repository Parity (`mysql*` & `mysqlReportingSource.js`)

1. **`backend/src/repositories/mysql/mysqlTradeRepository.js`**
   - Exclude reversed trades from `listLedger()` summary totals (lines ~391–401) and surface effective `'reversed'` status matching mock mode.
   - Add `buyerBalance`, `projectedBalance`, and `remainingAfterKwh` to `quote()`.
   - Replace floating-point comparisons with integer paisa / milli-kWh checks.
   - Enforce `canTransferEnergy` microgrid boundary inside `quote()` and `execute()` alongside `sp_execute_trade`.
   - Record `energyDisposition: 'delivered_not_restored'` metadata/audit note on reversals.
2. **`backend/src/repositories/mysql/mysqlMarketplaceRepository.js`**
   - Update `getListingCapacity()` so **ALL unexpired `open` listings** stay reserved in `reservedOpenKwh` / `committedKwh`, even if `created_at` falls outside the rolling 7-day Dhaka surplus window (fixes double-selling!).
   - Return `simulatedAvailableSurplusKwh`, `reservedOpenKwh`, `windowDays: 7`, `windowStartAt`, and `isSimulated: true`.
   - Validate listing prices against `tariff_plans` (`min_price_per_kwh` .. `max_price_per_kwh`).
3. **`backend/src/repositories/mysql/mysqlEnergyRepository.js`**
   - Add `getZoneSync(id)` or adjust `trade.service.js` to accept an async zone loader for MySQL mode.
   - Support reading `meterId` on readings and `zones/:id/energy-balance`.
4. **`backend/src/repositories/mysql/mysqlOperationsRepository.js` (to be implemented)**
   - Implement the same method contract as `mockOperationsRepository.js` for `smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, and `carbon_certificates`, returning a non-null `operations` repository from `backend/src/repositories/index.js` when `DATA_SOURCE=mysql`.
   - Wrap dispute resolution (`action = 'reverse'`) inside a single SQL transaction (`SELECT ... FOR UPDATE` on dispute + ledger + wallets).
5. **`backend/src/modules/analytics/reporting/mysqlReportingSource.js`**
   - **Critical UTC-vs-Dhaka bug:** SQL groups timestamps in UTC while JS generates `Asia/Dhaka` (`UTC+06:00`) bucket keys, silently dropping rows recorded between `18:00–23:59Z`. Convert SQL timestamps via `DATE_ADD(ts, INTERVAL 6 HOUR)` (or `CONVERT_TZ(ts, '+00:00', '+06:00')`) before `DATE_FORMAT` grouping!

---

## 5. Verification Steps for the Database Team

1. Start Docker MySQL 8.4:
   ```bash
   docker compose down -v
   docker compose up -d
   docker compose ps   # wait for healthy
   ```
2. Configure `backend/.env` with `DATA_SOURCE=mysql`, `SESSION_SECRET` (min 24 random chars), `ACCESS_CODE_SALT`, and `DB_*` credentials.
3. Run the shared repository contract test suite in **both** modes:
   ```powershell
   # Mock
   cd backend
   npm run test:contract

   # Live MySQL 8.4
   $env:RUN_MYSQL_CONTRACT_TESTS="true"; $env:DATA_SOURCE="mysql"; npx vitest run tests/repositoryContract.test.js
   ```
4. Verify append-only triggers reject `UPDATE`/`DELETE` on `energy_ledger` and `wallet_transactions` with `ERROR 1644 (45000)`.
5. Verify cross-zone trade rejection inside `sp_execute_trade` directly via `mysql` CLI (Mirpur buyer vs Dhanmondi seller → rejected).
6. Run `cd backend; npm test` and verify `analytics` reporting agrees across `18:00–23:59Z` boundaries in Dhaka time.
