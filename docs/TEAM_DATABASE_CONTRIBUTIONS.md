# SolarGrid Ledger — Five-Member Database Contribution Allocation

> Prepared in **Phase 8** (`2026-12-26`). Placeholder labels **`Member 1` through `Member 5`** are used intentionally because real team member names are not stored in the repository. Replace placeholders before final CSE 384 submission.

## 1. Allocation Summary (1 Shared Login Table + 10 Counted Domain Tables)

Each of the five team members owns **two primary counted domain tables**, matching [`docs/DATABASE_10_TABLE_CONTRACT.md`](DATABASE_10_TABLE_CONTRACT.md). **`participants`** is identified separately as **shared login/accounts infrastructure** referenced via foreign keys across modules (and is **not** counted among the 10 domain tables).

| Member | Primary Counted Domain Tables (2 Each) | MySQL DDL Status | Existing Core-5 Evidence Preserved (`database/member_contributions/`) |
| :--- | :--- | :--- | :--- |
| **Member 1** | `microgrid_zones`, `tariff_plans` | `microgrid_zones`: DDL ready; `tariff_plans`: blueprint (Phase 6 B) | `member1_microgrid_zones.sql` |
| **Member 2** | `smart_meters`, `grid_maintenance_logs` | Both: blueprint (Phase 6 B) | `member2_participants.sql` *(historical core-5 login-table evidence preserved)* |
| **Member 3** | `meter_readings`, `carbon_certificates` | `meter_readings`: DDL ready; `carbon_certificates`: blueprint (Phase 6 B) | `member3_meter_readings.sql` |
| **Member 4** | `energy_listings`, `trade_disputes` | `energy_listings`: DDL ready; `trade_disputes`: blueprint (Phase 6 B) | `member4_energy_listings.sql` |
| **Member 5** | `energy_ledger`, `wallet_transactions` | `energy_ledger`: DDL ready; `wallet_transactions`: blueprint (Phase 6 B) | `member5_energy_ledger.sql` |

*(No files inside `database/member_contributions/` were modified or deleted.)*

---

## 2. Shared Infrastructure Table (Excluded from Domain Count)

- **Table:** `participants` (`database/tables/01_create_tables.sql:59-86`)
- **Role:** Shared authentication/accounts table (`prosumer`, `consumer`, `operator`), wallet balance cache, and zone assignment.
- **Attributes:** `id`, `zone_id`, `full_name`, `email`, `role`, `opening_balance`, `wallet_balance`, `is_active`, `created_at`
- **PK / UK / FK / CHECK:** PK `id`; UK `email`; FK `zone_id → microgrid_zones(id)` (`ON DELETE RESTRICT`); `opening_balance >= 0 AND wallet_balance >= 0`; `is_active IN (0,1)`; `role <> 'operator' OR (opening_balance = 0 AND wallet_balance = 0)`.
- **Related App Modules:** `backend/src/modules/auth/`, `backend/src/modules/participants/`, `backend/src/middleware/demoIdentity.js`.
- **Existing SQL Evidence:** `database/member_contributions/member2_participants.sql` (preserved).

---

## 3. Per-Member Table Ownership Breakdown

### Member 1 — Grid Topology & Pricing (`microgrid_zones`, `tariff_plans`)

#### Table 1A: `microgrid_zones` *(Core DDL Complete)*
- **Purpose:** Defines neighborhood solar microgrid clusters and their live operational status.
- **Attributes:** `id`, `name`, `location`, `capacity_kw`, `grid_status`, `created_at`
- **PK / UK / FK:** PK `id` (`INT UNSIGNED AI`); UK `uq_microgrid_zones_name (name)`; parent table (zero outbound FKs).
- **CHECK:** `ck_microgrid_zones_capacity (capacity_kw > 0)`; `ENUM('online','degraded','offline') DEFAULT 'online'`.
- **Relationships:** 1:N to `participants`, `energy_ledger` (snapshot), planned `tariff_plans`, `grid_maintenance_logs`, `carbon_certificates`.
- **Related SQL Queries:** `vw_zone_verified_energy_summary`, `Q10`, `Q12`, `UPDATE microgrid_zones SET grid_status = ?` (**pending group grant:** `UPDATE` in `MYSQL_TEAM_HANDOFF.md` §3.1–3.2).
- **Application Module:** `backend/src/modules/zones/`, `AdminDirectoryPage.jsx`, `Street.jsx`.
- **Evidence Files:** `database/tables/01_create_tables.sql:40-54`, `database/member_contributions/member1_microgrid_zones.sql`.

#### Table 1B: `tariff_plans` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Stores per-zone P2P price floor/ceiling (`SC/kWh`), utility feed-in rate, and CO₂ emission factor (`kg/kWh`).
- **Attributes:** `id`, `zone_id`, `plan_name`, `min_price_per_kwh`, `max_price_per_kwh`, `utility_feed_in_rate`, `co2_factor_kg_per_kwh`, `effective_from`, `effective_to`, `is_active`
- **PK / UK / FK:** PK `id`; FK `zone_id → microgrid_zones(id)` (`ON DELETE RESTRICT`).
- **CHECK:** `min_price_per_kwh >= 0.01`; `max_price_per_kwh > min_price_per_kwh AND max_price_per_kwh <= 1000`; `utility_feed_in_rate BETWEEN 0 AND 1000`; `co2_factor_kg_per_kwh BETWEEN 0.001 AND 5.000`; `effective_to IS NULL OR effective_to > effective_from`; `is_active IN (0,1)`.
- **Relationships:** N:1 to `microgrid_zones`; 1:N to `carbon_certificates`; enforces listing price bands on `POST/PATCH /api/listings`.
- **Related SQL Queries:** Active zone tariff lookup; listing band check (`TARIFF_PRICE_OUT_OF_RANGE`).
- **Application Module:** `backend/src/modules/tariffs/`, `AdminOperationsPage.jsx` (`Tariffs`), `Market.jsx`, `UserDashboardPage.jsx`.
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/tests/domainTables10.test.js`, `docs/DATABASE_10_TABLE_CONTRACT.md#23-tariff_plans`.

---

### Member 2 — Hardware Registry & Maintenance (`smart_meters`, `grid_maintenance_logs`)

#### Table 2A: `smart_meters` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Tracks each resident's physical smart meter serial, inverter model, rated kW capacity, and health status.
- **Attributes:** `id`, `participant_id`, `serial_number`, `inverter_model`, `rated_capacity_kw`, `meter_status`, `installed_at`
- **PK / UK / FK:** PK `id`; UK `participant_id`, UK `serial_number`; FK `participant_id → participants(id)` (`ON DELETE RESTRICT`).
- **CHECK:** `rated_capacity_kw BETWEEN 0 AND 500`; `meter_status ENUM('active','maintenance','faulty') DEFAULT 'active'`.
- **Relationships:** 1:1 with resident `participants`; 1:N to `meter_readings` (planned nullable `meter_id` FK) and `grid_maintenance_logs`.
- **Related SQL Queries:** **`SELECT DISTINCT inverter_model FROM smart_meters ORDER BY inverter_model ASC;`** (CSE 384 `DISTINCT` demo), filtered meter inventory, status update.
- **Application Module:** `backend/src/modules/meters/`, `backend/src/simulator/telemetryModel.js`, `AdminOperationsPage.jsx`, `UserDashboardPage.jsx`.
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/src/repositories/mock/seedOperations.js`, `backend/tests/domainTables10.test.js`.

#### Table 2B: `grid_maintenance_logs` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Audit trail of zone outages, degradations, inspections, meter faults, and restoration events.
- **Attributes:** `id`, `zone_id`, `meter_id`, `logged_by`, `event_type`, `severity`, `notes`, `started_at`, `resolved_at`
- **PK / UK / FK:** PK `id`; FK `zone_id → microgrid_zones(id)`, nullable FK `meter_id → smart_meters(id)`, FK `logged_by → participants(id)`.
- **CHECK:** `event_type ENUM('OUTAGE','DEGRADATION','INSPECTION','METER_FAULT','RESTORED')`; `severity ENUM('low','medium','high')`; `resolved_at IS NULL OR resolved_at >= started_at`.
- **Relationships:** N:1 to `microgrid_zones`, optional `smart_meters`, operator `participants`.
- **Related SQL Queries:** Open maintenance filtering, auto-insert on `PATCH /api/zones/:id/status` and `PATCH /api/meters/:id/status`, resolve `UPDATE`.
- **Application Module:** `backend/src/modules/maintenance/`, `AdminOperationsPage.jsx` (`Maintenance`).
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/tests/domainTables10.test.js`.

---

### Member 3 — Telemetry & Environmental Accounting (`meter_readings`, `carbon_certificates`)

#### Table 3A: `meter_readings` *(Core DDL Complete)*
- **Purpose:** Stores UTC electricity generation/consumption telemetry and battery SoC with operator verification status.
- **Attributes:** `id`, `participant_id`, *(planned `meter_id`)*, `recorded_at`, `generated_kwh`, `consumed_kwh`, `battery_soc_pct`, `verification_status`, `verified_by`, `verified_at`, `created_at`
- **PK / UK / FK:** PK `id` (`BIGINT UNSIGNED AI`); UK `uq_meter_readings_participant_time (participant_id, recorded_at)`; FK `participant_id → participants(id)`, nullable FK `verified_by → participants(id)`.
- **CHECK:** `generated_kwh 0..10000`; `consumed_kwh 0..10000`; `battery_soc_pct IS NULL OR 0..100`; verified ⇔ (`verified_by` & `verified_at` NOT NULL).
- **Relationships:** N:1 to `participants` (owner and verifier); planned N:1 to `smart_meters`.
- **Related SQL Queries:** `fn_participant_verified_surplus_kwh`, `vw_zone_verified_energy_summary`, `DELETE FROM meter_readings WHERE id = ? AND verification_status = 'unverified'`, `MIN`/`MAX`/`SUM`/`COUNT`/`GROUP BY`, `Q05`, `Q06`, `Q12`.
- **Application Module:** `backend/src/modules/readings/`, `backend/src/simulator/`, `UserDashboardPage.jsx`, `AdminVerificationsPage.jsx`.
- **Evidence Files:** `database/tables/01_create_tables.sql:91-130`, `database/member_contributions/member3_meter_readings.sql`.

#### Table 3B: `carbon_certificates` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Issues verifiable CO₂ offset certificates calculated from verified solar generation and zone tariff CO₂ factors.
- **Attributes:** `id`, `participant_id`, `zone_id`, `tariff_plan_id`, `certificate_code`, `period_start`, `period_end`, `verified_generated_kwh`, `co2_factor_kg_per_kwh`, `co2_offset_kg`, `issued_by`, `issued_at`
- **PK / UK / FK:** PK `id`; UK `certificate_code`, UK `(participant_id, period_start, period_end)`; FK `participant_id`, `zone_id`, `tariff_plan_id`, `issued_by`.
- **CHECK:** `period_end >= period_start`; `verified_generated_kwh > 0`; `co2_factor_kg_per_kwh > 0`; `co2_offset_kg = ROUND(verified_generated_kwh * co2_factor_kg_per_kwh, 3)`.
- **Relationships:** N:1 to `participants` (recipient & operator issuer), `microgrid_zones`, `tariff_plans`.
- **Related SQL Queries:** **`SELECT zone_id, COUNT(*), SUM(verified_generated_kwh), SUM(co2_offset_kg) FROM carbon_certificates GROUP BY zone_id HAVING SUM(co2_offset_kg) >= ?;`** (CSE 384 `HAVING` demo).
- **Application Module:** `backend/src/modules/certificates/`, `UserImpactPage.jsx`, `AdminOperationsPage.jsx`.
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/tests/domainTables10.test.js`.

---

### Member 4 — Marketplace & Dispute Resolution (`energy_listings`, `trade_disputes`)

#### Table 4A: `energy_listings` *(Core DDL Complete)*
- **Purpose:** Publishes verified surplus energy offers with remaining stock, unit price (`SC/kWh`), and derived expiration.
- **Attributes:** `id`, `seller_id`, `quantity_kwh`, `remaining_kwh`, `price_per_kwh`, `status`, `expires_at`, `cancelled_at`, `created_at`, `updated_at`
- **PK / UK / FK:** PK `id` (`BIGINT UNSIGNED AI`); FK `seller_id → participants(id)`.
- **CHECK:** `quantity_kwh 0.001..100000`; `remaining_kwh 0..quantity_kwh`; `price_per_kwh 0.01..1000`; `status <> 'open' OR remaining_kwh > 0`; `status <> 'filled' OR remaining_kwh = 0`; `(status='cancelled') = (cancelled_at IS NOT NULL)`; `expires_at > created_at`.
- **Relationships:** N:1 to `participants` (prosumer); 1:N to `energy_ledger`.
- **Related SQL Queries:** `vw_marketplace_active_listings`, `fn_effective_listing_status` (**pending group fix:** `NOT DETERMINISTIC` in `MYSQL_TEAM_HANDOFF.md` §3.3), `LOWER(v.seller_name) LIKE ?`, `Q01`, `Q04`, `Q09`, `Q10`.
- **Application Module:** `backend/src/modules/listings/`, `Market.jsx`.
- **Evidence Files:** `database/tables/01_create_tables.sql:135-173`, `database/member_contributions/member4_energy_listings.sql`.

#### Table 4B: `trade_disputes` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Enables buyers or sellers to dispute unreversed `P2P_TRADE` rows, withdraw `open` disputes, or escalate to operator reversal.
- **Attributes:** `id`, `ledger_id`, `raised_by`, `status`, `reason`, `resolved_by`, `resolution_note`, `reversal_ledger_id`, `created_at`, `resolved_at`
- **PK / UK / FK:** PK `id`; FK `ledger_id → energy_ledger(id)`, `raised_by → participants(id)`, nullable FK `resolved_by → participants(id)`, nullable FK `reversal_ledger_id → energy_ledger(id)`.
- **CHECK:** `status ENUM('open','under_review','resolved_reversed','dismissed') DEFAULT 'open'`; max 1 open dispute per `ledger_id` (enforced via transaction lock or generated column UK — see `DATABASE_10_TABLE_CONTRACT.md`).
- **Relationships:** N:1 to `energy_ledger` (original + optional reversal) and `participants` (raiser + operator).
- **Related SQL Queries:** **Real user `DELETE`** (`DELETE /api/disputes/:id` while `status = 'open'`) contrasted against append-only `energy_ledger`; atomic resolve-with-reversal.
- **Application Module:** `backend/src/modules/disputes/`, `UserDisputesPage.jsx`, `AdminDisputesPage.jsx`, `Ledger.jsx`.
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/tests/domainTables10.test.js`.

---

### Member 5 — Immutable Settlement & Wallet Accounting (`energy_ledger`, `wallet_transactions`)

#### Table 5A: `energy_ledger` *(Core DDL Complete)*
- **Purpose:** Append-only financial and energy settlement record for every `P2P_TRADE` and linked `REVERSAL`.
- **Attributes:** `id`, `entry_type`, `listing_id`, `buyer_id`, `seller_id`, `zone_id`, `quantity_kwh`, `unit_price`, `total_amount`, `idempotency_key`, `reverses_ledger_id`, `reason`, `created_at`
- **PK / UK / FK:** PK `id` (`BIGINT UNSIGNED AI`); UK `(buyer_id, idempotency_key)` (`ascii_bin`), UK `(reverses_ledger_id)`; FKs to `energy_listings`, `participants` (buyer & seller), `microgrid_zones` (snapshot), self-ref `energy_ledger(id)`.
- **CHECK:** `buyer_id <> seller_id`; `quantity_kwh > 0`; `unit_price 0.01..1000`; `total_amount > 0 AND total_amount = ROUND(quantity_kwh * unit_price, 2)`; regex `idempotency_key`; reversal pairing & reason checks.
- **Triggers:** `trg_energy_ledger_block_update` & `trg_energy_ledger_block_delete` (`SIGNAL SQLSTATE '45000'`).
- **Relationships:** N:1 to `energy_listings`, `participants`, `microgrid_zones`; 1:0..1 self-ref reversal; 1:N to `wallet_transactions` & `trade_disputes`.
- **Related SQL Queries:** `sp_execute_trade` (**pending group fix:** active buyer/seller check in `MYSQL_TEAM_HANDOFF.md` §3.4), `vw_energy_ledger_enriched` (`EXISTS`), self-join in `mysqlReportingSource.js:284-285` & `Q13`, `COMMIT`/`ROLLBACK`, `Q07`, `Q08`, `Q11`, `Q13`.
- **Application Module:** `backend/src/modules/trades/`, `Ledger.jsx`, `AdminLedgerPage.jsx`.
- **Evidence Files:** `database/tables/01_create_tables.sql:178-228`, `database/tables/02_ledger_immutability_triggers.sql`, `database/member_contributions/member5_energy_ledger.sql`.

#### Table 5B: `wallet_transactions` *(Blueprint — Pending MySQL 8.4 Group Integration)*
- **Purpose:** Append-only double-entry Solar Credit (`SC`) cashflow ledger reconciling `participants.wallet_balance` at every instant.
- **Attributes:** `id`, `participant_id`, `ledger_id`, `tx_type`, `amount_sc`, `direction`, `balance_after_sc`, `description`, `created_at`
- **PK / UK / FK:** PK `id` (`BIGINT UNSIGNED AI`); FK `participant_id → participants(id)`, nullable FK `ledger_id → energy_ledger(id)`.
- **CHECK:** `tx_type ENUM('OPENING_CREDIT','TRADE_DEBIT','TRADE_CREDIT','REVERSAL_REFUND','REVERSAL_CLAWBACK')`; `amount_sc > 0`; `direction ENUM('credit','debit')`; `balance_after_sc >= 0`.
- **Triggers (planned Phase 6 B):** `trg_wallet_transactions_block_update` & `trg_wallet_transactions_block_delete` (`SIGNAL SQLSTATE '45000'`).
- **Relationships:** N:1 to `participants` and optional `energy_ledger`.
- **Related SQL Queries:** **`UNION ALL` combined activity feed** (`energy_ledger` + `wallet_transactions`, CSE 384 `UNION` demo) + transactional debit/credit/refund/clawback inserts.
- **Application Module:** `backend/src/modules/wallets/`, `Ledger.jsx` (`Wallet Statement` & `Unified Activity`).
- **Evidence Files (mock implemented):** `backend/src/repositories/mock/mockOperationsRepository.js`, `backend/tests/domainTables10.test.js`.

---

## 4. Next Steps for Team SQL Evidence
1. Replace `Member 1`–`Member 5` with actual names and student IDs before report submission.
2. Once the 6 expanded tables are added to `database/tables/` (Phase 6 B), add each member's second standalone `.sql` evidence script inside `database/member_contributions/` without deleting the existing 5 core scripts.
3. Run all scripts against a live MySQL 8.4 instance and attach query output screenshots.
