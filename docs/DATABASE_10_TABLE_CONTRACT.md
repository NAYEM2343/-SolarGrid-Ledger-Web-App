# SolarGrid Ledger — 10-Table Domain Database Contract (11 Tables Total)

> **Handoff Blueprint for Group Members Implementing MySQL 8.4.**
> The backend mock layer (`DATA_SOURCE=mock`) and both React portals (**Resident Portal** `/user/*` and **Admin Console** `/admin/*`, keeping `/login` intact) are implemented against this contract.
>
> **Group-Ownership Status (`2026-12-26`):** All existing SQL files under `database/`, `docker-compose.yml`, `backend/src/config/db.js`, and `backend/src/repositories/mysql/**` are **preserved completely untouched**. Every required core-5 SQL correction and MySQL repository task is documented step-by-step in **[`docs/MYSQL_TEAM_HANDOFF.md`](MYSQL_TEAM_HANDOFF.md)**.
> - **Category A — Completed Here (Non-MySQL):** Mock-mode APIs & UI for all 1+10 tables, `ACCESS_CODE_SALT` & `AUTO_TELEMETRY_MAX_TICKS=40` defaults, `TradeError` import fix, session boot guard, login `.theme-switch` responsive fix, live browser QA, repository cleanup, and handoff/rubric/team documentation.
> - **Category B — Assigned to Group Members (NOT Modified Here):** Core-5 SQL/repo corrections (§3 of `MYSQL_TEAM_HANDOFF.md`), DDL scripts for the 6 new domain tables + nullable `meter_id` FK on `meter_readings` + `wallet_transactions` append-only triggers, `00_init.sh` & `05_coursework_privileges.sql` updates, `backend/src/repositories/mysql/mysqlOperationsRepository.js` + `repositories/index.js:67` wiring, `mysqlMarketplaceRepository.js` tariff check, `sp_execute_trade` / `reverse()` `wallet_transactions` inserts, and `admin.routes.js:74-77` KPI replacements.
> - **Category C — Requires Running MySQL 8.4 Instance (`NOT RUN` — port `3306` unavailable here):** `docker compose up -d`, `01_verify_schema_and_seed.sql`, `02_constraint_negative_tests.sql`, `RUN_MYSQL_CONTRACT_TESTS=true DATA_SOURCE=mysql npm run test:contract`, live trigger/grant checks, and live `DISTINCT`/`HAVING`/`UNION`/self-join execution.

---

## 1. Table Inventory & 5-Member Ownership Split

The instructor counts **10 microgrid domain tables**, excluding the login/accounts table (`participants`):

| Category | Count | Tables |
| :--- | :---: | :--- |
| **Login / Accounts (not counted)** | **1** | `participants` |
| **Existing Domain Tables** | **4** | `microgrid_zones`, `meter_readings`, `energy_listings`, `energy_ledger` |
| **New Domain Tables** | **6** | `smart_meters`, `tariff_plans`, `wallet_transactions`, `grid_maintenance_logs`, `trade_disputes`, `carbon_certificates` |
| **Total Database Tables** | **11** | — |

### Balanced 5-Member CSE 384 Ownership Split (2 Counted Domain Tables Each)
| Member | Owned Domain Tables (2 each) | Key DBMS Concepts Demonstrated |
| :--- | :--- | :--- |
| **Member 1** | `microgrid_zones`, `tariff_plans` | Parent FK anchors, `ENUM` grid state, tariff price-band `CHECK` (`min < max`), `UPDATE` grant |
| **Member 2** | `smart_meters`, `grid_maintenance_logs` | `UNIQUE` serial number, **`SELECT DISTINCT inverter_model`**, auto-logged maintenance audit trail |
| **Member 3** | `meter_readings`, `carbon_certificates` | Composite `UNIQUE(participant_id, recorded_at)`, **`GROUP BY ... HAVING SUM(co2_offset_kg) >= ?`** |
| **Member 4** | `energy_listings`, `trade_disputes` | Surplus capacity UDF, effective expiry view, **real user `DELETE` (open dispute withdraw)** vs immutable ledger |
| **Member 5** | `energy_ledger`, `wallet_transactions` | **Append-only immutability triggers (`BEFORE UPDATE`/`BEFORE DELETE`)**, atomic tx, **`UNION` activity feed** |

*(Shared login/accounts table `participants` remains referenced by foreign keys across all modules with `ON DELETE RESTRICT ON UPDATE RESTRICT`.)*

---

## 2. MySQL 8.4 Table Schemas, Constraints & Triggers

All tables use `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`, UTC `DATETIME(3)`, and **`ON DELETE RESTRICT ON UPDATE RESTRICT`** on every foreign key.

### 2.1 Existing Tables (Retained + 1 Additive Nullable FK on `meter_readings`)
- `participants` *(unchanged — login/accounts, 10 seeded rows)*
- `microgrid_zones` *(unchanged — 3 seeded rows; **remember to grant `UPDATE` to `solargrid_app`**)*
- `meter_readings` *(add nullable `meter_id INT UNSIGNED NULL`, FK `meter_id -> smart_meters(id)`)*
- `energy_listings` *(unchanged — 8 seeded rows)*
- `energy_ledger` *(unchanged — 4 seeded `P2P_TRADE` rows; keep existing `trg_energy_ledger_block_update` & `trg_energy_ledger_block_delete` triggers)*

### 2.2 `smart_meters` (9 seeded rows — 1 per non-operator resident)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `participant_id` | `INT UNSIGNED NOT NULL` | `UNIQUE`, `FK -> participants(id)` |
| `serial_number` | `VARCHAR(40) NOT NULL` | `UNIQUE` (e.g., `SM-RIV-001`) |
| `inverter_model` | `VARCHAR(80) NOT NULL` | Indexed for `DISTINCT` / filter |
| `rated_capacity_kw` | `DECIMAL(6,2) NOT NULL` | `CHECK (rated_capacity_kw >= 0 AND rated_capacity_kw <= 500)` |
| `meter_status` | `ENUM('active','maintenance','faulty') NOT NULL` | `DEFAULT 'active'` |
| `installed_at` | `DATETIME(3) NOT NULL` | UTC |

### 2.3 `tariff_plans` (3 seeded active rows — 1 per zone)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `zone_id` | `INT UNSIGNED NOT NULL` | `FK -> microgrid_zones(id)` |
| `plan_name` | `VARCHAR(100) NOT NULL` | Non-empty |
| `min_price_per_kwh` | `DECIMAL(10,2) NOT NULL` | `CHECK (min_price_per_kwh >= 0.01)` |
| `max_price_per_kwh` | `DECIMAL(10,2) NOT NULL` | `CHECK (max_price_per_kwh > min_price_per_kwh AND max_price_per_kwh <= 1000)` |
| `utility_feed_in_rate` | `DECIMAL(10,2) NOT NULL` | `CHECK (utility_feed_in_rate >= 0 AND utility_feed_in_rate <= 1000)` |
| `co2_factor_kg_per_kwh` | `DECIMAL(6,3) NOT NULL` | `DEFAULT 0.450`, `CHECK (co2_factor_kg_per_kwh BETWEEN 0.001 AND 5.000)` |
| `effective_from` | `DATETIME(3) NOT NULL` | UTC |
| `effective_to` | `DATETIME(3) NULL` | `CHECK (effective_to IS NULL OR effective_to > effective_from)` |
| `is_active` | `TINYINT(1) NOT NULL` | `DEFAULT 1`, `CHECK (is_active IN (0,1))` |

*(Seed bounds in mock: `1.00` to `100.00 SC/kWh`, `co2_factor_kg_per_kwh = 0.450`.)*

### 2.4 `wallet_transactions` (17 seeded rows — append-only!)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `participant_id` | `INT UNSIGNED NOT NULL` | `FK -> participants(id)`, idx `(participant_id, created_at)` |
| `ledger_id` | `BIGINT UNSIGNED NULL` | `FK -> energy_ledger(id)` |
| `tx_type` | `ENUM('OPENING_CREDIT','TRADE_DEBIT','TRADE_CREDIT','REVERSAL_REFUND','REVERSAL_CLAWBACK') NOT NULL` | — |
| `amount_sc` | `DECIMAL(14,2) NOT NULL` | `CHECK (amount_sc > 0)` |
| `direction` | `ENUM('credit','debit') NOT NULL` | — |
| `balance_after_sc` | `DECIMAL(14,2) NOT NULL` | `CHECK (balance_after_sc >= 0)` |
| `description` | `VARCHAR(255) NOT NULL` | — |
| `created_at` | `DATETIME(3) NOT NULL` | UTC |

**Append-Only Triggers (MUST add alongside `energy_ledger` triggers):**
- `trg_wallet_transactions_block_update` (`BEFORE UPDATE ON wallet_transactions` → `SIGNAL SQLSTATE '45000'`)
- `trg_wallet_transactions_block_delete` (`BEFORE DELETE ON wallet_transactions` → `SIGNAL SQLSTATE '45000'`)

*(Note: Insert `OPENING_CREDIT` rows for residents `1–9` plus `TRADE_DEBIT`/`TRADE_CREDIT` for seeded ledger trades `1–4` so every resident's latest `balance_after_sc` equals `participants.wallet_balance`. Inside `sp_execute_trade` and `reverse()`, append the matching pair inside the SAME transaction.)*

### 2.5 `grid_maintenance_logs` (4 seeded rows)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `zone_id` | `INT UNSIGNED NOT NULL` | `FK -> microgrid_zones(id)`, idx `(zone_id, started_at)` |
| `meter_id` | `INT UNSIGNED NULL` | `FK -> smart_meters(id)` |
| `logged_by` | `INT UNSIGNED NOT NULL` | `FK -> participants(id)` (operator) |
| `event_type` | `ENUM('OUTAGE','DEGRADATION','INSPECTION','METER_FAULT','RESTORED') NOT NULL` | — |
| `severity` | `ENUM('low','medium','high') NOT NULL` | — |
| `notes` | `VARCHAR(255) NOT NULL` | Non-empty |
| `started_at` | `DATETIME(3) NOT NULL` | UTC |
| `resolved_at` | `DATETIME(3) NULL` | `CHECK (resolved_at IS NULL OR resolved_at >= started_at)` |

### 2.6 `trade_disputes` (2 seeded rows)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `ledger_id` | `BIGINT UNSIGNED NOT NULL` | `FK -> energy_ledger(id)` |
| `raised_by` | `INT UNSIGNED NOT NULL` | `FK -> participants(id)` |
| `status` | `ENUM('open','under_review','resolved_reversed','dismissed') NOT NULL` | `DEFAULT 'open'` |
| `reason` | `VARCHAR(255) NOT NULL` | Non-empty |
| `resolved_by` | `INT UNSIGNED NULL` | `FK -> participants(id)` |
| `resolution_note` | `VARCHAR(255) NULL` | — |
| `reversal_ledger_id` | `BIGINT UNSIGNED NULL` | `FK -> energy_ledger(id)` |
| `created_at` | `DATETIME(3) NOT NULL` | UTC |
| `resolved_at` | `DATETIME(3) NULL` | — |

*(MySQL 8.4 note: partial unique indexes like `WHERE status IN ('open','under_review')` are not supported in MySQL 8.4. Enforce at most one open/under-review dispute per `ledger_id` either inside a `FOR UPDATE` transaction lock or via a stored/virtual generated nullable column `open_ledger_id = IF(status IN ('open','under_review'), ledger_id, NULL)` with a `UNIQUE` index. Only `raised_by` may `DELETE` while `status = 'open'`.)*

### 2.7 `carbon_certificates` (3 seeded rows)
| Column | MySQL 8.4 Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED AUTO_INCREMENT` | `PRIMARY KEY` |
| `participant_id` | `INT UNSIGNED NOT NULL` | `FK -> participants(id)` |
| `zone_id` | `INT UNSIGNED NOT NULL` | `FK -> microgrid_zones(id)` |
| `tariff_plan_id` | `INT UNSIGNED NOT NULL` | `FK -> tariff_plans(id)` |
| `certificate_code` | `VARCHAR(40) NOT NULL` | `UNIQUE` (e.g., `SG-CO2-202612-001`) |
| `period_start` | `DATETIME(3) NOT NULL` | UTC |
| `period_end` | `DATETIME(3) NOT NULL` | `CHECK (period_end >= period_start)` |
| `verified_generated_kwh` | `DECIMAL(12,3) NOT NULL` | `CHECK (verified_generated_kwh > 0)` |
| `co2_factor_kg_per_kwh` | `DECIMAL(6,3) NOT NULL` | `CHECK (co2_factor_kg_per_kwh > 0)` |
| `co2_offset_kg` | `DECIMAL(12,3) NOT NULL` | `CHECK (co2_offset_kg = ROUND(verified_generated_kwh * co2_factor_kg_per_kwh, 3))` |
| `issued_by` | `INT UNSIGNED NOT NULL` | `FK -> participants(id)` (operator) |
| `issued_at` | `DATETIME(3) NOT NULL` | UTC |
| Unique Period | — | `UNIQUE (participant_id, period_start, period_end)` |

---

## 3. Live CSE 384 SQL Feature Mapping

| SQL Concept | Live Endpoint | Target MySQL 8.4 Query Pattern |
| :--- | :--- | :--- |
| **`DISTINCT`** | `GET /api/meters/models` | `SELECT DISTINCT inverter_model FROM smart_meters ORDER BY inverter_model ASC;` |
| **`GROUP BY ... HAVING`** | `GET /api/certificates/summary?minOffsetKg=N` | `SELECT zone_id, COUNT(*), SUM(verified_generated_kwh), SUM(co2_offset_kg) FROM carbon_certificates GROUP BY zone_id HAVING SUM(co2_offset_kg) >= ?;` |
| **`UNION ALL`** | `GET /api/wallets/activity` | Combine `energy_ledger` (`P2P_TRADE`/`REVERSAL`) and `wallet_transactions` rows ordered by `created_at DESC` with `LIMIT`/`OFFSET`. |
| **Real `DELETE` vs Append-Only** | `DELETE /api/disputes/:id` vs `energy_ledger` / `wallet_transactions` | Open disputes may be deleted by raiser; ledger & wallet rows trigger `SQLSTATE '45000'` on `UPDATE`/`DELETE`. |
| **Triggers + Atomic TX** | `POST /api/trades`, `POST /api/ledger/:id/reverse` | Extend `sp_execute_trade` and `reverse()` to append matching `wallet_transactions` rows atomically inside the same transaction. |

---

## 4. Repository Interface to Implement in `backend/src/repositories/mysql/`

Create `mysqlOperationsRepository.js` matching the exact async interface of [mockOperationsRepository.js](../backend/src/repositories/mock/mockOperationsRepository.js) and wire it in [backend/src/repositories/index.js](../backend/src/repositories/index.js):

- **Meters:** `listMeters({ zoneId, participantId, status, inverterModel })`, `listDistinctInverterModels()`, `getMeterById(id)`, `getMeterByParticipantId(participantId)`, `updateMeterStatus(id, meterStatus)`, `countActiveMeters()`
- **Tariffs:** `listTariffs({ zoneId, activeOnly })`, `getTariffById(id)`, `getActiveTariffByZone(zoneId)`, `updateTariff(id, patch)`
- **Wallet Transactions:** `listWalletTransactions({ participantId, txType, limit, offset })`, `appendWalletTransactionsSync(entries)` *(in MySQL mode, write inside the SQL transaction in `sp_execute_trade` / `mysqlTradeRepository.reverse`)*
- **Maintenance Logs:** `listMaintenanceLogs({ zoneId, meterId, eventType, openOnly })`, `getMaintenanceLogById(id)`, `createMaintenanceLog(input)`, `resolveMaintenanceLog(id, resolvedAt)`, `countOpenMaintenanceLogs()`
- **Disputes:** `listDisputes({ status })`, `getDisputeById(id)`, `hasOpenDisputeForLedger(ledgerId)`, `createDispute(input)`, `deleteOpenDispute(id)`, `updateDispute(id, patch)`, `countOpenDisputes()`
- **Carbon Certificates:** `listCertificates({ zoneId, participantId })`, `hasCertificateForPeriod(participantId, periodStart, periodEnd)`, `insertCertificate(input)`, `summarizeCertificatesByZone({ minOffsetKg })`, `countIssuedCertificates()`

Also update `backend/src/modules/admin/admin.routes.js:74-77` MySQL SQL queries to replace the current `0` placeholders for `activeSmartMeters`, `openMaintenanceLogs`, `openDisputes`, and `issuedCertificates`, and wire `tariff_plans` `[min_price_per_kwh, max_price_per_kwh]` validation into `mysqlMarketplaceRepository.js` once the `tariff_plans` table exists (Phase 6 B).

> **Zero fake MySQL responses:** `backend/src/repositories/index.js:67` intentionally returns `operations: null` in `DATA_SOURCE=mysql`, and `backend/src/app.js:193` mounts `/api/meters`, `/api/tariffs`, `/api/wallets`, `/api/maintenance`, `/api/disputes`, and `/api/certificates` only when `operationsRepository` is implemented. See also [docs/TEAM_DATABASE_CONTRIBUTIONS.md](TEAM_DATABASE_CONTRIBUTIONS.md) and [docs/CSE384_SQL_REQUIREMENTS_MATRIX.md](CSE384_SQL_REQUIREMENTS_MATRIX.md).
