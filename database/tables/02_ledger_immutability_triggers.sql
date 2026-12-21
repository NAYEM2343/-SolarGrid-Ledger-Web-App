-- =============================================================================
-- SolarGrid Ledger | 02_ledger_immutability_triggers.sql | MySQL 8.4
--
-- Defence in depth for the append-only ledger: any UPDATE or DELETE on
-- energy_ledger is rejected with SQLSTATE 45000. New rows (INSERT) are the only
-- allowed write, so history cannot be rewritten by accident.
--
-- Run AFTER 01_create_tables.sql. Safe to re-run: CREATE TRIGGER fails with
-- error 1359 if a trigger already exists, and nothing is changed.
--
-- Each trigger body is a single statement, so no DELIMITER change is needed
-- (works unchanged in the mysql client and in MySQL Workbench).
--
-- LIMITS (also documented in docs/DATABASE_SCHEMA.md):
--   * TRUNCATE TABLE and DROP TABLE do not fire triggers. Protect them with
--     privileges (the application account must not hold DROP or TRUNCATE).
--   * Test suites that must empty the ledger should use a separate scratch
--     database created from scripts 01 only (skip this file there).
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;

CREATE TRIGGER trg_energy_ledger_block_update
  BEFORE UPDATE ON energy_ledger
  FOR EACH ROW
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'energy_ledger is append-only: UPDATE is not allowed';

CREATE TRIGGER trg_energy_ledger_block_delete
  BEFORE DELETE ON energy_ledger
  FOR EACH ROW
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'energy_ledger is append-only: DELETE is not allowed';
