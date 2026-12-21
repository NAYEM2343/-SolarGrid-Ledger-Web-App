-- =============================================================================
-- SolarGrid Ledger | 04_coursework_dml_and_transactions.sql | MySQL 8.4
-- Coursework demonstration of CREATE, INSERT, UPDATE, DELETE, START TRANSACTION,
-- COMMIT, and ROLLBACK.
--
-- SAFETY:
--   * Demonstrates DDL (CREATE TABLE) using a TEMPORARY scratch table so no
--     existing application table is modified or dropped.
--   * Demonstrates ROLLBACK cleanly without leaving test data behind.
--   * Demonstrates COMMIT only inside the TEMPORARY scratch table.
--   * Never touches production or real user data.
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- 1. CREATE (temporary scratch table for isolated DML practice)
-- -----------------------------------------------------------------------------
CREATE TEMPORARY TABLE tmp_energy_audit_note (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  zone_id    INT UNSIGNED NOT NULL,
  note_text  VARCHAR(200) NOT NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

-- -----------------------------------------------------------------------------
-- 2. INSERT + START TRANSACTION + COMMIT (persists in temporary table only)
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO tmp_energy_audit_note (zone_id, note_text)
VALUES
  (1, 'Initial Riverside solar irradiance check'),
  (2, 'Hillcrest evening demand spike noted');

COMMIT;

SELECT * FROM tmp_energy_audit_note ORDER BY id;

-- -----------------------------------------------------------------------------
-- 3. UPDATE + DELETE inside a temporary table
-- -----------------------------------------------------------------------------
START TRANSACTION;

UPDATE tmp_energy_audit_note
SET note_text = 'Updated Riverside inverter telemetry check'
WHERE zone_id = 1;

DELETE FROM tmp_energy_audit_note
WHERE zone_id = 2;

COMMIT;

SELECT * FROM tmp_energy_audit_note ORDER BY id;

-- -----------------------------------------------------------------------------
-- 4. ROLLBACK demonstration on a real table (leaves demo seed untouched)
--    Tries to update listing 1's price, verifies the staged change inside the
--    transaction, then rolls back so the original value (8.50) is restored.
-- -----------------------------------------------------------------------------
SELECT id, price_per_kwh AS price_before
FROM energy_listings
WHERE id = 1;

START TRANSACTION;

UPDATE energy_listings
SET price_per_kwh = 9.99
WHERE id = 1;

SELECT id, price_per_kwh AS price_inside_tx
FROM energy_listings
WHERE id = 1;

ROLLBACK;

SELECT id, price_per_kwh AS price_after_rollback
FROM energy_listings
WHERE id = 1;
