-- =============================================================================
-- SolarGrid Ledger | Member 4 Contribution: energy_listings | MySQL 8.4
-- Safe to run repeatedly: DML operations are wrapped in START TRANSACTION ...
-- ROLLBACK so the demonstration seed data is never modified.
--
-- Run:
--   mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger \
--     < database/member_contributions/member4_energy_listings.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- (a) Table design summary & constraints check
--     Owner table: energy_listings (P2P surplus offers & lifecycle states)
--     PK: id | FK: seller_id -> participants.id
--     CHECK: qty 0.001..100000, remaining 0..qty, price 0.01..1000, status rules
-- -----------------------------------------------------------------------------
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'energy_listings'
 ORDER BY CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'energy_listings'
 ORDER BY ORDINAL_POSITION;

-- -----------------------------------------------------------------------------
-- (b) Sample INSERT / UPDATE / DELETE (rolled back cleanly)
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO energy_listings
  (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status, expires_at, created_at, updated_at)
VALUES
  (1, 15.000, 15.000, 8.75, 'open', '2027-02-01 12:00:00.000', '2026-12-21 12:00:00.000', '2026-12-21 12:00:00.000');

SET @tmp_listing_id = LAST_INSERT_ID();

-- Simulate partial price adjustment then cancellation (mirrors PATCH /cancel)
UPDATE energy_listings
   SET price_per_kwh = 8.25,
       status = 'cancelled',
       cancelled_at = '2026-12-21 13:00:00.000'
 WHERE id = @tmp_listing_id;

SELECT id, seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status, cancelled_at
  FROM energy_listings
 WHERE id = @tmp_listing_id;

DELETE FROM energy_listings
 WHERE id = @tmp_listing_id;

ROLLBACK;

-- -----------------------------------------------------------------------------
-- (c) Basic SELECT / WHERE / ORDER BY
--     Live open listings ordered by lowest unit price per kWh.
-- -----------------------------------------------------------------------------
SELECT id, seller_id, quantity_kwh, remaining_kwh, price_per_kwh,
       fn_effective_listing_status(status, expires_at) AS effective_status,
       expires_at
  FROM energy_listings
 WHERE fn_effective_listing_status(status, expires_at) = 'open'
 ORDER BY price_per_kwh ASC, id ASC;

-- -----------------------------------------------------------------------------
-- (d) Multi-table JOIN via vw_marketplace_active_listings
-- -----------------------------------------------------------------------------
SELECT listing_id, seller_name, zone_name, quantity_kwh, sold_kwh,
       remaining_kwh, price_per_kwh, remaining_value_credits,
       stored_status, effective_status, expires_at
  FROM vw_marketplace_active_listings
 ORDER BY listing_id ASC;

-- -----------------------------------------------------------------------------
-- (e) Aggregate (GROUP BY / HAVING) & subquery (NOT EXISTS)
--     1. Total energy offered & remaining grouped by effective status.
--     2. Active prosumers with verified surplus who have NO live open listing.
-- -----------------------------------------------------------------------------
SELECT fn_effective_listing_status(status, expires_at) AS effective_status,
       COUNT(*) AS listing_count,
       SUM(quantity_kwh) AS total_offered_kwh,
       SUM(remaining_kwh) AS total_remaining_kwh,
       ROUND(AVG(price_per_kwh), 2) AS avg_price_per_kwh
  FROM energy_listings
 GROUP BY effective_status
HAVING COUNT(*) >= 1
 ORDER BY listing_count DESC;

SELECT p.id, p.full_name,
       fn_participant_verified_surplus_kwh(p.id) AS verified_surplus_kwh
  FROM participants p
 WHERE p.role = 'prosumer'
   AND fn_participant_verified_surplus_kwh(p.id) > 0
   AND NOT EXISTS (
     SELECT 1
       FROM energy_listings l
      WHERE l.seller_id = p.id
        AND fn_effective_listing_status(l.status, l.expires_at) = 'open'
   )
 ORDER BY verified_surplus_kwh DESC;
