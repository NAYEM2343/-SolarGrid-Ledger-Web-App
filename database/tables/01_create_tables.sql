-- =============================================================================
-- SolarGrid Ledger | 01_create_tables.sql | MySQL 8.4 (InnoDB, utf8mb4)
--
-- Creates the five core tables in foreign-key dependency order:
--   1. microgrid_zones   2. participants   3. meter_readings
--   4. energy_listings   5. energy_ledger
--
-- SAFE TO RE-RUN: every statement is a plain CREATE TABLE (no DROP, no
-- IF NOT EXISTS). If the tables already exist the very first statement fails
-- with error 1050 and the mysql client stops, so nothing existing is changed or
-- overwritten. To rebuild, drop the database yourself on purpose (see
-- docs/DATABASE_SCHEMA.md); this script never does it for you.
--
-- UNITS (used by every table)
--   Energy        kWh   DECIMAL(12,3)  (readings: DECIMAL(10,3))  exact, 3 dp
--   Power rating  kW    DECIMAL(10,2)  (zone capacity only; not energy)
--   Credits       demo "credits" (Solar Credit, SC), 2 dp, no real-money value
--   Unit price    credits per kWh      DECIMAL(10,2)
--   Time          UTC. DATETIME(3). Connections MUST run with
--                 time_zone = '+00:00' (see docs/DATABASE_SCHEMA.md).
--
-- STATUS VALUES are lower-case and identical to the values the backend API
-- already returns, so repositories need no translation layer.
--   (The one exception is energy_ledger.entry_type, whose API value
--    'P2P_TRADE' is upper-case in the backend today.)
--
-- DELETION POLICY: every foreign key is ON DELETE RESTRICT / ON UPDATE
-- RESTRICT. Nothing cascades. A zone, participant or listing that is
-- referenced by readings, listings or ledger rows cannot be deleted.
-- Participants are deactivated (is_active = 0), not deleted.
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- 1. microgrid_zones
-- -----------------------------------------------------------------------------
CREATE TABLE microgrid_zones (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name         VARCHAR(80)   NOT NULL,
  location     VARCHAR(160)  NULL DEFAULT NULL
                 COMMENT 'Free-text, fictional area description',
  capacity_kw  DECIMAL(10,2) NOT NULL
                 COMMENT 'Nominal zone capacity in kilowatts (kW): a power rating, not energy',
  grid_status  ENUM('online','degraded','offline') NOT NULL DEFAULT 'online',
  created_at   DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                 COMMENT 'UTC',
  CONSTRAINT pk_microgrid_zones          PRIMARY KEY (id),
  CONSTRAINT uq_microgrid_zones_name     UNIQUE (name),
  CONSTRAINT ck_microgrid_zones_capacity CHECK (capacity_kw > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Microgrid zones. Capacity in kW. All timestamps UTC.';

-- -----------------------------------------------------------------------------
-- 2. participants
-- -----------------------------------------------------------------------------
CREATE TABLE participants (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  zone_id          INT UNSIGNED  NOT NULL,
  full_name        VARCHAR(100)  NOT NULL COMMENT 'Fictional demo name (API field: name)',
  email            VARCHAR(120)  NOT NULL COMMENT 'Fictional, @example.test only',
  role             ENUM('prosumer','consumer','operator') NOT NULL,
  opening_balance  DECIMAL(14,2) NOT NULL DEFAULT 0.00
                     COMMENT 'Credits at seeding time; audit baseline, never updated',
  wallet_balance   DECIMAL(14,2) NOT NULL DEFAULT 0.00
                     COMMENT 'Credits. CACHED value changed only by trade/reversal operations; reconcile against energy_ledger',
  is_active        TINYINT       NOT NULL DEFAULT 1
                     COMMENT '1 = active, 0 = deactivated (participants are never deleted)',
  created_at       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                     COMMENT 'UTC',
  CONSTRAINT pk_participants       PRIMARY KEY (id),
  CONSTRAINT uq_participants_email UNIQUE (email),
  CONSTRAINT fk_participants_zone  FOREIGN KEY (zone_id)
    REFERENCES microgrid_zones (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_participants_balances_nonneg
    CHECK (opening_balance >= 0 AND wallet_balance >= 0),
  CONSTRAINT ck_participants_active_flag
    CHECK (is_active IN (0, 1)),
  CONSTRAINT ck_participants_operator_no_wallet
    CHECK (role <> 'operator' OR (opening_balance = 0 AND wallet_balance = 0)),
  INDEX idx_participants_zone_role (zone_id, role),
  INDEX idx_participants_full_name (full_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Prosumers, consumers and operators. Balances in credits. Operators do not trade (zero wallet).';

-- -----------------------------------------------------------------------------
-- 3. meter_readings
-- -----------------------------------------------------------------------------
CREATE TABLE meter_readings (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  participant_id      INT UNSIGNED    NOT NULL COMMENT 'Meter owner',
  recorded_at         DATETIME(3)     NOT NULL
                        COMMENT 'UTC instant identifying the reading (API field: recordedAt). The demo seed stores one daily total at 18:00:00 UTC',
  generated_kwh       DECIMAL(10,3)   NOT NULL DEFAULT 0.000
                        COMMENT 'Energy generated, kWh (>= 0)',
  consumed_kwh        DECIMAL(10,3)   NOT NULL DEFAULT 0.000
                        COMMENT 'Energy consumed, kWh (>= 0)',
  battery_soc_pct     DECIMAL(5,2)    NULL DEFAULT NULL
                        COMMENT 'Battery state of charge in percent, 0 to 100; NULL when no battery',
  verification_status ENUM('verified','unverified') NOT NULL DEFAULT 'unverified',
  verified_by         INT UNSIGNED    NULL DEFAULT NULL
                        COMMENT 'Operator who verified the reading (operator role enforced by the application)',
  verified_at         DATETIME(3)     NULL DEFAULT NULL COMMENT 'UTC',
  created_at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                        COMMENT 'UTC',
  CONSTRAINT pk_meter_readings PRIMARY KEY (id),
  CONSTRAINT uq_meter_readings_participant_time UNIQUE (participant_id, recorded_at),
  CONSTRAINT fk_meter_readings_participant FOREIGN KEY (participant_id)
    REFERENCES participants (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_meter_readings_verifier FOREIGN KEY (verified_by)
    REFERENCES participants (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_meter_readings_generated
    CHECK (generated_kwh >= 0 AND generated_kwh <= 10000),
  CONSTRAINT ck_meter_readings_consumed
    CHECK (consumed_kwh >= 0 AND consumed_kwh <= 10000),
  CONSTRAINT ck_meter_readings_battery
    CHECK (battery_soc_pct IS NULL OR (battery_soc_pct >= 0 AND battery_soc_pct <= 100)),
  CONSTRAINT ck_meter_readings_verification
    CHECK (
      (verification_status = 'unverified' AND verified_by IS NULL     AND verified_at IS NULL)
      OR
      (verification_status = 'verified'   AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    ),
  INDEX idx_meter_readings_recorded_at (recorded_at),
  INDEX idx_meter_readings_status_time (verification_status, recorded_at),
  INDEX idx_meter_readings_verified_by (verified_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Energy readings in kWh, UTC. Net energy (generated - consumed) is derived, never stored. Zone is derived via participants.';

-- -----------------------------------------------------------------------------
-- 4. energy_listings
-- -----------------------------------------------------------------------------
CREATE TABLE energy_listings (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  seller_id      INT UNSIGNED    NOT NULL
                   COMMENT 'Must be a prosumer (enforced by the application; MySQL cannot check another table)',
  quantity_kwh   DECIMAL(12,3)   NOT NULL COMMENT 'Total energy offered, kWh',
  remaining_kwh  DECIMAL(12,3)   NOT NULL
                   COMMENT 'Energy still unsold, kWh. Sold = quantity_kwh - remaining_kwh (derived)',
  price_per_kwh  DECIMAL(10,2)   NOT NULL COMMENT 'Credits per kWh',
  status         ENUM('open','filled','cancelled','expired') NOT NULL DEFAULT 'open'
                   COMMENT 'Stored status. "Partially sold" = open with remaining < quantity. Effective status is derived: open and expires_at <= now is expired',
  expires_at     DATETIME(3)     NOT NULL COMMENT 'UTC',
  cancelled_at   DATETIME(3)     NULL DEFAULT NULL
                   COMMENT 'UTC; set if and only if status = cancelled',
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'UTC',
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                   ON UPDATE CURRENT_TIMESTAMP(3) COMMENT 'UTC',
  CONSTRAINT pk_energy_listings PRIMARY KEY (id),
  CONSTRAINT fk_energy_listings_seller FOREIGN KEY (seller_id)
    REFERENCES participants (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_energy_listings_quantity
    CHECK (quantity_kwh >= 0.001 AND quantity_kwh <= 100000),
  CONSTRAINT ck_energy_listings_remaining
    CHECK (remaining_kwh >= 0 AND remaining_kwh <= quantity_kwh),
  CONSTRAINT ck_energy_listings_price
    CHECK (price_per_kwh >= 0.01 AND price_per_kwh <= 1000),
  CONSTRAINT ck_energy_listings_open_has_stock
    CHECK (status <> 'open' OR remaining_kwh > 0),
  CONSTRAINT ck_energy_listings_filled_is_empty
    CHECK (status <> 'filled' OR remaining_kwh = 0),
  CONSTRAINT ck_energy_listings_cancelled_at
    CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CONSTRAINT ck_energy_listings_expiry
    CHECK (expires_at > created_at),
  INDEX idx_energy_listings_status_expiry (status, expires_at),
  INDEX idx_energy_listings_seller_status (seller_id, status),
  INDEX idx_energy_listings_price (price_per_kwh),
  INDEX idx_energy_listings_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Energy offered for sale. Energy in kWh, price in credits per kWh, UTC. Zone derived via seller.';

-- -----------------------------------------------------------------------------
-- 5. energy_ledger  (append-only)
-- -----------------------------------------------------------------------------
CREATE TABLE energy_ledger (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_type         ENUM('P2P_TRADE','REVERSAL') NOT NULL,
  listing_id         BIGINT UNSIGNED NOT NULL,
  buyer_id           INT UNSIGNED    NOT NULL,
  seller_id          INT UNSIGNED    NOT NULL,
  zone_id            INT UNSIGNED    NOT NULL
                       COMMENT 'SNAPSHOT of the seller''s zone at trade time; never updated',
  quantity_kwh       DECIMAL(12,3)   NOT NULL COMMENT 'Energy traded, kWh',
  unit_price         DECIMAL(10,2)   NOT NULL
                       COMMENT 'SNAPSHOT of the listing price, credits per kWh',
  total_amount       DECIMAL(14,2)   NOT NULL
                       COMMENT 'Credits = ROUND(quantity_kwh * unit_price, 2), half away from zero',
  idempotency_key    VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL
                       COMMENT 'Client Idempotency-Key (8-128 chars of A-Z a-z 0-9 _ -), case-sensitive. Required for P2P_TRADE',
  reverses_ledger_id BIGINT UNSIGNED NULL DEFAULT NULL
                       COMMENT 'For REVERSAL rows: the P2P_TRADE row being reversed',
  reason             VARCHAR(255)    NULL DEFAULT NULL COMMENT 'Required for REVERSAL rows',
  created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'UTC',
  CONSTRAINT pk_energy_ledger PRIMARY KEY (id),
  CONSTRAINT uq_energy_ledger_buyer_idempotency UNIQUE (buyer_id, idempotency_key),
  CONSTRAINT uq_energy_ledger_reverses UNIQUE (reverses_ledger_id),
  CONSTRAINT fk_energy_ledger_listing FOREIGN KEY (listing_id)
    REFERENCES energy_listings (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_energy_ledger_buyer FOREIGN KEY (buyer_id)
    REFERENCES participants (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_energy_ledger_seller FOREIGN KEY (seller_id)
    REFERENCES participants (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_energy_ledger_zone FOREIGN KEY (zone_id)
    REFERENCES microgrid_zones (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_energy_ledger_reverses FOREIGN KEY (reverses_ledger_id)
    REFERENCES energy_ledger (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_energy_ledger_no_self_trade CHECK (buyer_id <> seller_id),
  CONSTRAINT ck_energy_ledger_quantity      CHECK (quantity_kwh > 0),
  CONSTRAINT ck_energy_ledger_price         CHECK (unit_price >= 0.01 AND unit_price <= 1000),
  CONSTRAINT ck_energy_ledger_total
    CHECK (total_amount > 0 AND total_amount = ROUND(quantity_kwh * unit_price, 2)),
  CONSTRAINT ck_energy_ledger_key_format
    CHECK (idempotency_key IS NULL OR REGEXP_LIKE(idempotency_key, '^[A-Za-z0-9_-]{8,128}$')),
  CONSTRAINT ck_energy_ledger_trade_has_key
    CHECK (entry_type = 'REVERSAL' OR idempotency_key IS NOT NULL),
  CONSTRAINT ck_energy_ledger_reversal_link
    CHECK ((entry_type = 'REVERSAL') = (reverses_ledger_id IS NOT NULL)),
  CONSTRAINT ck_energy_ledger_reversal_reason
    CHECK (entry_type = 'P2P_TRADE' OR reason IS NOT NULL),
  INDEX idx_energy_ledger_listing (listing_id),
  INDEX idx_energy_ledger_buyer_time (buyer_id, created_at),
  INDEX idx_energy_ledger_seller_time (seller_id, created_at),
  INDEX idx_energy_ledger_zone_time (zone_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Append-only trade ledger. kWh, credits, UTC. No stored status: effective status is derived (see docs/DATABASE_SCHEMA.md).';
