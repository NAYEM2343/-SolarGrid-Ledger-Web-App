-- =============================================================================
-- SolarGrid Ledger | Member 5 Contribution: energy_ledger | MySQL 8.4
-- Safe to run repeatedly: INSERT is wrapped in START TRANSACTION ... ROLLBACK.
-- Because energy_ledger is APPEND-ONLY, UPDATE and DELETE are intentionally
-- blocked by triggers (trg_energy_ledger_block_update / _delete) and shown
-- commented out below as evidence of immutability enforcement.
--
-- Run:
--   mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger \
--     < database/member_contributions/member5_energy_ledger.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- (a) Table design summary, constraints & immutability triggers check
--     Owner table: energy_ledger (append-only trade & reversal history)
--     PK: id | FKs: listing_id, buyer_id, seller_id, zone_id, reverses_ledger_id
--     UKs: uq_energy_ledger_buyer_idempotency, uq_energy_ledger_reverses
-- -----------------------------------------------------------------------------
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'energy_ledger'
 ORDER BY CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT TRIGGER_NAME, EVENT_MANIPULATION, ACTION_TIMING
  FROM information_schema.TRIGGERS
 WHERE TRIGGER_SCHEMA = DATABASE()
   AND EVENT_OBJECT_TABLE = 'energy_ledger'
 ORDER BY TRIGGER_NAME;

-- -----------------------------------------------------------------------------
-- (b) Sample INSERT (rolled back cleanly) & immutability note for UPDATE/DELETE
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO energy_ledger
  (entry_type, listing_id, buyer_id, seller_id, zone_id,
   quantity_kwh, unit_price, total_amount, idempotency_key,
   reverses_ledger_id, reason, created_at)
VALUES
  ('P2P_TRADE', 1, 3, 1, 1, 2.000, 8.50, 17.00, 'm5-demo-tx-0001', NULL, NULL, '2026-12-21 15:00:00.000');

SELECT id, entry_type, listing_id, buyer_id, seller_id, quantity_kwh, total_amount, idempotency_key
  FROM energy_ledger
 WHERE idempotency_key = 'm5-demo-tx-0001';

-- UPDATE and DELETE are intentionally rejected with SQLSTATE '45000' by
-- trg_energy_ledger_block_update and trg_energy_ledger_block_delete.
-- Corrections are recorded by inserting a linked REVERSAL entry instead:
--   UPDATE energy_ledger SET total_amount = 1.00 WHERE id = 1;  -- ERROR 1644
--   DELETE FROM energy_ledger WHERE id = 1;                     -- ERROR 1644

ROLLBACK;

-- -----------------------------------------------------------------------------
-- (c) Basic SELECT / WHERE / ORDER BY
--     Completed P2P_TRADE entries ordered by settlement amount descending.
-- -----------------------------------------------------------------------------
SELECT id, entry_type, listing_id, buyer_id, seller_id, zone_id,
       quantity_kwh, unit_price, total_amount, created_at
  FROM energy_ledger
 WHERE entry_type = 'P2P_TRADE'
 ORDER BY total_amount DESC, id ASC;

-- -----------------------------------------------------------------------------
-- (d) Multi-table JOIN via vw_energy_ledger_enriched & self-join for reversals
-- -----------------------------------------------------------------------------
SELECT ledger_id, entry_type, buyer_name, seller_name, seller_zone_name,
       quantity_kwh, unit_price, total_amount, effective_status, created_at
  FROM vw_energy_ledger_enriched
 ORDER BY created_at DESC, ledger_id DESC;

SELECT orig.id AS trade_id,
       orig.listing_id,
       orig.total_amount,
       rev.id AS reversal_id,
       rev.reason AS reversal_reason
  FROM energy_ledger orig
  LEFT JOIN energy_ledger rev ON rev.reverses_ledger_id = orig.id
 WHERE orig.entry_type = 'P2P_TRADE'
 ORDER BY orig.id ASC;

-- -----------------------------------------------------------------------------
-- (e) Aggregate (GROUP BY / HAVING) & subquery (EXISTS)
--     1. Zone-wise completed trade volume and settlement totals.
--     2. Ledger trades that have NOT been reversed.
-- -----------------------------------------------------------------------------
SELECT z.id AS zone_id,
       z.name AS seller_zone_name,
       COUNT(*) AS trade_count,
       SUM(e.quantity_kwh) AS total_traded_kwh,
       SUM(e.total_amount) AS total_settlement_credits,
       ROUND(SUM(e.total_amount) / SUM(e.quantity_kwh), 2) AS weighted_avg_price
  FROM vw_energy_ledger_enriched e
  INNER JOIN microgrid_zones z ON z.id = e.zone_id
 WHERE e.effective_status = 'completed'
 GROUP BY z.id, z.name
HAVING COUNT(*) >= 1
 ORDER BY total_settlement_credits DESC;

SELECT e.id AS trade_id, e.listing_id, e.total_amount
  FROM energy_ledger e
 WHERE e.entry_type = 'P2P_TRADE'
   AND NOT EXISTS (
     SELECT 1
       FROM energy_ledger r
      WHERE r.reverses_ledger_id = e.id
   )
 ORDER BY e.id ASC;
