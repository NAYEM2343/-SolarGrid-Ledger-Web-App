# SolarGrid Ledger — Entity-Relationship Diagram & Normalization

Exact schema diagram matching [`database/tables/01_create_tables.sql`](../database/tables/01_create_tables.sql) (MySQL 8.4, InnoDB, `utf8mb4_0900_ai_ci`, all timestamps UTC `DATETIME(3)`). Every foreign key uses `ON DELETE RESTRICT ON UPDATE RESTRICT`.

## Mermaid E-R Diagram

```mermaid
erDiagram
    microgrid_zones {
        INT_UNSIGNED id PK "AUTO_INCREMENT"
        VARCHAR_80 name UK "NOT NULL"
        VARCHAR_160 location "NULL"
        DECIMAL_10_2 capacity_kw "NOT NULL, CHECK > 0"
        ENUM grid_status "NOT NULL, online|degraded|offline, DEFAULT online"
        DATETIME_3 created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP(3)"
    }

    participants {
        INT_UNSIGNED id PK "AUTO_INCREMENT"
        INT_UNSIGNED zone_id FK "NOT NULL -> microgrid_zones.id"
        VARCHAR_100 full_name "NOT NULL"
        VARCHAR_120 email UK "NOT NULL"
        ENUM role "NOT NULL, prosumer|consumer|operator"
        DECIMAL_14_2 opening_balance "NOT NULL, DEFAULT 0.00, CHECK >= 0"
        DECIMAL_14_2 wallet_balance "NOT NULL, DEFAULT 0.00, CHECK >= 0"
        TINYINT is_active "NOT NULL, DEFAULT 1, CHECK IN (0,1)"
        DATETIME_3 created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP(3)"
    }

    meter_readings {
        BIGINT_UNSIGNED id PK "AUTO_INCREMENT"
        INT_UNSIGNED participant_id FK "NOT NULL, UK(participant_id, recorded_at)"
        DATETIME_3 recorded_at "NOT NULL, UK(participant_id, recorded_at)"
        DECIMAL_10_3 generated_kwh "NOT NULL, DEFAULT 0.000, CHECK 0..10000"
        DECIMAL_10_3 consumed_kwh "NOT NULL, DEFAULT 0.000, CHECK 0..10000"
        DECIMAL_5_2 battery_soc_pct "NULL, CHECK 0..100"
        ENUM verification_status "NOT NULL, verified|unverified, DEFAULT unverified"
        INT_UNSIGNED verified_by FK "NULL -> participants.id (operator)"
        DATETIME_3 verified_at "NULL"
        DATETIME_3 created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP(3)"
    }

    energy_listings {
        BIGINT_UNSIGNED id PK "AUTO_INCREMENT"
        INT_UNSIGNED seller_id FK "NOT NULL -> participants.id (prosumer)"
        DECIMAL_12_3 quantity_kwh "NOT NULL, CHECK 0.001..100000"
        DECIMAL_12_3 remaining_kwh "NOT NULL, CHECK 0..quantity_kwh"
        DECIMAL_10_2 price_per_kwh "NOT NULL, CHECK 0.01..1000"
        ENUM status "NOT NULL, open|filled|cancelled|expired, DEFAULT open"
        DATETIME_3 expires_at "NOT NULL, CHECK > created_at"
        DATETIME_3 cancelled_at "NULL"
        DATETIME_3 created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP(3)"
        DATETIME_3 updated_at "NOT NULL, ON UPDATE CURRENT_TIMESTAMP(3)"
    }

    energy_ledger {
        BIGINT_UNSIGNED id PK "AUTO_INCREMENT"
        ENUM entry_type "NOT NULL, P2P_TRADE|REVERSAL"
        BIGINT_UNSIGNED listing_id FK "NOT NULL -> energy_listings.id"
        INT_UNSIGNED buyer_id FK "NOT NULL -> participants.id"
        INT_UNSIGNED seller_id FK "NOT NULL -> participants.id"
        INT_UNSIGNED zone_id FK "NOT NULL -> microgrid_zones.id (snapshot)"
        DECIMAL_12_3 quantity_kwh "NOT NULL, CHECK > 0"
        DECIMAL_10_2 unit_price "NOT NULL, CHECK 0.01..1000 (snapshot)"
        DECIMAL_14_2 total_amount "NOT NULL, CHECK = ROUND(qty * price, 2)"
        VARCHAR_128 idempotency_key UK "NULL, UK(buyer_id, idempotency_key)"
        BIGINT_UNSIGNED reverses_ledger_id FK,UK "NULL -> energy_ledger.id (max 1 reversal)"
        VARCHAR_255 reason "NULL (required for REVERSAL)"
        DATETIME_3 created_at "NOT NULL, DEFAULT CURRENT_TIMESTAMP(3)"
    }

    microgrid_zones ||--o{ participants : "hosts (zone_id)"
    microgrid_zones ||--o{ energy_ledger : "zone snapshot (zone_id)"
    participants ||--o{ meter_readings : "owns meter (participant_id)"
    participants |o--o{ meter_readings : "verifies (verified_by)"
    participants ||--o{ energy_listings : "lists surplus (seller_id)"
    participants ||--o{ energy_ledger : "buys (buyer_id)"
    participants ||--o{ energy_ledger : "sells (seller_id)"
    energy_listings ||--o{ energy_ledger : "settles (listing_id)"
    energy_ledger |o--o| energy_ledger : "reversed by (reverses_ledger_id)"
```

> **Note on Mermaid attribute syntax:** Column type identifiers use underscores (e.g. `INT_UNSIGNED`, `DECIMAL_12_3`) to comply with Mermaid `erDiagram` parser rules. Exact MySQL 8.4 DDL definitions are in [`01_create_tables.sql`](../database/tables/01_create_tables.sql).

## Relationship & Integrity Highlights

- **No cascading deletes:** Every FK is `ON DELETE RESTRICT ON UPDATE RESTRICT`. Referenced zones, participants, listings, and ledger entries cannot be removed.
- **Unique constraints (`UK`):**
  - `uq_microgrid_zones_name (name)`
  - `uq_participants_email (email)`
  - `uq_meter_readings_participant_time (participant_id, recorded_at)`
  - `uq_energy_ledger_buyer_idempotency (buyer_id, idempotency_key)` (case-sensitive `ascii_bin`)
  - `uq_energy_ledger_reverses (reverses_ledger_id)` (ensures each trade can be reversed at most once)
- **Self-referencing relations:**
  - `meter_readings.verified_by` → `participants.id` (operator role enforced by backend service)
  - `energy_ledger.reverses_ledger_id` → `energy_ledger.id` (links each `REVERSAL` row to the exact `P2P_TRADE` row it reverses)
- **Append-only ledger immutability:** Enforced in depth by `trg_energy_ledger_block_update` and `trg_energy_ledger_block_delete` (`02_ledger_immutability_triggers.sql`) plus least-privilege grants (`05_coursework_privileges.sql`).

## Normalization Summary (1NF → 2NF → 3NF)

### First Normal Form (1NF)
- Every table has a single-column surrogate primary key (`id`).
- Every attribute stores an atomic scalar value (`DECIMAL`, `INT`, `VARCHAR`, `ENUM`, `DATETIME(3)`)—no comma-separated lists, repeating groups, or nested JSON columns.
- Duplicate daily/instant readings per meter are blocked by `uq_meter_readings_participant_time`.

### Second Normal Form (2NF)
- Because every table has a single-column primary key (`id`), there are **no composite primary keys**, eliminating partial functional dependencies on any subset of a PK.
- Non-key attributes in all 5 tables depend on the entire primary key of their table.

### Third Normal Form (3NF)
- Static entity details are separated into their owning tables (`zone` details live only in `microgrid_zones`; `participant` details live only in `participants`), preventing transitive dependencies like `meter_readings.id → participant_id → zone_name`.
- Derived values are **not stored** when they can be computed cleanly from normalized facts:
  - `meter_readings` stores `generated_kwh` and `consumed_kwh`, never `net_kwh` (derived in SQL/API).
  - `energy_listings` does not store `zone_id` (derived via `seller_id → participants.zone_id`) or `sold_kwh` (derived as `quantity_kwh - remaining_kwh`).
  - `energy_ledger` does not store `effective_status` (derived in `vw_energy_ledger_enriched` via `EXISTS` on `reverses_ledger_id`).
- **Intentional historical snapshots / caches (documented denormalization for audit correctness):**
  - `energy_ledger.zone_id` and `energy_ledger.unit_price` capture the **seller's zone and listing price at trade execution time**, so later participant moves or listing edits never rewrite immutable financial history.
  - `energy_ledger.total_amount` is guarded by `CHECK (total_amount = ROUND(quantity_kwh * unit_price, 2))`.
  - `participants.wallet_balance` is a cached operational balance updated atomically inside `sp_execute_trade` and reconciled against `opening_balance + ledger delta` by invariant `I1` in `01_verify_schema_and_seed.sql`.

---

## Planned 6 Expanded Domain Tables Blueprint (Pending MySQL 8.4 Group Integration)

> **Status:** Active in **`DATA_SOURCE=mock`** today (`backend/src/repositories/mock/mockOperationsRepository.js`). **NOT yet created in `database/tables/01_create_tables.sql`** — see [`docs/DATABASE_10_TABLE_CONTRACT.md`](DATABASE_10_TABLE_CONTRACT.md) (Phase 6 B) for full MySQL 8.4 column types, `CHECK` constraints, append-only triggers, and repository interfaces. Together with the 4 core domain tables above (excluding the shared login table `participants`), these complete the **1 + 10 table architecture**.

```mermaid
erDiagram
    participants ||--o| smart_meters : "assigned (participant_id UK)"
    smart_meters |o--o{ meter_readings : "planned meter_id FK"
    microgrid_zones ||--o{ tariff_plans : "prices (zone_id)"
    microgrid_zones ||--o{ grid_maintenance_logs : "logs (zone_id)"
    smart_meters |o--o{ grid_maintenance_logs : "fault ref (meter_id)"
    participants ||--o{ grid_maintenance_logs : "logged_by (operator)"
    participants ||--o{ wallet_transactions : "statement (participant_id)"
    energy_ledger |o--o{ wallet_transactions : "settles (ledger_id)"
    energy_ledger ||--o{ trade_disputes : "disputes (ledger_id)"
    energy_ledger |o--o{ trade_disputes : "reversal ref (reversal_ledger_id)"
    participants ||--o{ trade_disputes : "raised_by / resolved_by"
    participants ||--o{ carbon_certificates : "issued to / issued_by"
    microgrid_zones ||--o{ carbon_certificates : "zone (zone_id)"
    tariff_plans ||--o{ carbon_certificates : "co2 factor (tariff_plan_id)"
```
