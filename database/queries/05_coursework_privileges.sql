-- =============================================================================
-- SolarGrid Ledger | 05_coursework_privileges.sql | MySQL 8.4
-- Coursework demonstration of least-privilege database accounts using
-- CREATE USER, GRANT, and REVOKE.
--
-- SAFETY:
--   * Replace <STRONG_PASSWORD_PLACEHOLDER> locally at execution time.
--   * NEVER commit real passwords or credentials into Git.
--   * Run only as an administrative account on a local/scratch MySQL 8.4 server.
-- =============================================================================

-- 1. Create a least-privilege application account (no DROP, ALTER, or TRUNCATE)
CREATE USER 'solargrid_app'@'localhost'
  IDENTIFIED BY '<STRONG_PASSWORD_PLACEHOLDER>';

-- 2. Grant minimum required privileges per table, view, and programmable object:
--    - Read-only reference tables: SELECT
--    - Operational tables: SELECT, INSERT, UPDATE (plus DELETE on meter_readings
--      for unverified readings only; no DELETE on participants/listings)
--    - Append-only ledger: SELECT, INSERT ONLY (no UPDATE, DELETE, TRUNCATE, DROP)
--    - Views: SELECT on the three reporting/read views
--    - Routines/UDFs: EXECUTE for sp_execute_trade and helper UDFs
GRANT SELECT ON solargrid_ledger.microgrid_zones TO 'solargrid_app'@'localhost';
GRANT SELECT, UPDATE ON solargrid_ledger.participants TO 'solargrid_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE ON solargrid_ledger.meter_readings TO 'solargrid_app'@'localhost';
GRANT SELECT, INSERT, UPDATE ON solargrid_ledger.energy_listings TO 'solargrid_app'@'localhost';
GRANT SELECT, INSERT ON solargrid_ledger.energy_ledger TO 'solargrid_app'@'localhost';
GRANT SELECT ON solargrid_ledger.vw_zone_verified_energy_summary TO 'solargrid_app'@'localhost';
GRANT SELECT ON solargrid_ledger.vw_marketplace_active_listings TO 'solargrid_app'@'localhost';
GRANT SELECT ON solargrid_ledger.vw_energy_ledger_enriched TO 'solargrid_app'@'localhost';
GRANT EXECUTE ON solargrid_ledger.* TO 'solargrid_app'@'localhost';

-- 3. Create a read-only analytics/reporting account
CREATE USER 'solargrid_reader'@'localhost'
  IDENTIFIED BY '<STRONG_READER_PASSWORD_PLACEHOLDER>';

GRANT SELECT ON solargrid_ledger.* TO 'solargrid_reader'@'localhost';

-- 4. Example REVOKE: remove accidental write privileges from an account
--    (demonstrates revoking INSERT/UPDATE on the append-only ledger if ever granted)
REVOKE UPDATE, DELETE ON solargrid_ledger.energy_ledger FROM 'solargrid_app'@'localhost';

-- 5. Verify granted privileges
SHOW GRANTS FOR 'solargrid_app'@'localhost';
SHOW GRANTS FOR 'solargrid_reader'@'localhost';
