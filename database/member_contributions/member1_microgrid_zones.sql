-- =============================================================================
-- SolarGrid Ledger | Member 1 Contribution: microgrid_zones | MySQL 8.4
-- Safe to run repeatedly: DML operations are wrapped in START TRANSACTION ...
-- ROLLBACK so the demonstration seed data is never modified.
--
-- Run:
--   mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger \
--     < database/member_contributions/member1_microgrid_zones.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- (a) Table design summary & constraints check
--     Owner table: microgrid_zones (parent lookup for participants & ledger)
--     PK: id | UK: uq_microgrid_zones_name (name) | CHECK: capacity_kw > 0
-- -----------------------------------------------------------------------------
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'microgrid_zones'
 ORDER BY CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'microgrid_zones'
 ORDER BY ORDINAL_POSITION;

-- -----------------------------------------------------------------------------
-- (b) Sample INSERT / UPDATE / DELETE (rolled back cleanly)
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO microgrid_zones (name, location, capacity_kw, grid_status)
VALUES ('Harborview Demo Cluster', 'Harborview District (temp test)', 140.50, 'online');

SET @tmp_zone_id = LAST_INSERT_ID();

SELECT id, name, capacity_kw, grid_status
  FROM microgrid_zones
 WHERE id = @tmp_zone_id;

UPDATE microgrid_zones
   SET grid_status = 'degraded',
       capacity_kw = 155.00
 WHERE id = @tmp_zone_id;

SELECT id, name, capacity_kw, grid_status
  FROM microgrid_zones
 WHERE id = @tmp_zone_id;

DELETE FROM microgrid_zones
 WHERE id = @tmp_zone_id;

ROLLBACK;

-- -----------------------------------------------------------------------------
-- (c) Basic SELECT / WHERE / ORDER BY
--     Lists active online/degraded zones ordered by nominal capacity descending.
-- -----------------------------------------------------------------------------
SELECT id, name, location, capacity_kw, grid_status, created_at
  FROM microgrid_zones
 WHERE grid_status IN ('online', 'degraded')
 ORDER BY capacity_kw DESC, id ASC;

-- -----------------------------------------------------------------------------
-- (d) Multi-table JOIN with related tables (vw_zone_verified_energy_summary +
--     pre-aggregated participant counts to avoid multiplying totals)
-- -----------------------------------------------------------------------------
SELECT z.id AS zone_id,
       z.name AS zone_name,
       z.grid_status,
       z.capacity_kw,
       COALESCE(pc.participant_count, 0) AS participant_count,
       v.verified_reading_count,
       v.total_generated_kwh,
       v.total_consumed_kwh,
       v.net_kwh,
       v.co2_offset_kg_estimate
  FROM microgrid_zones z
  INNER JOIN vw_zone_verified_energy_summary v ON v.zone_id = z.id
  LEFT JOIN (
    SELECT zone_id, COUNT(*) AS participant_count
      FROM participants
     GROUP BY zone_id
  ) pc ON pc.zone_id = z.id
 ORDER BY v.net_kwh DESC, z.id ASC;

-- -----------------------------------------------------------------------------
-- (e) Aggregate (GROUP BY / HAVING) & subquery (IN)
--     1. Total capacity per grid_status having capacity >= 180 kW.
--     2. Zones that currently contain at least one live open listing.
-- -----------------------------------------------------------------------------
SELECT grid_status,
       COUNT(*) AS zone_count,
       SUM(capacity_kw) AS total_capacity_kw,
       ROUND(AVG(capacity_kw), 2) AS avg_capacity_kw
  FROM microgrid_zones
 GROUP BY grid_status
HAVING SUM(capacity_kw) >= 180.00
 ORDER BY total_capacity_kw DESC;

SELECT id, name, grid_status
  FROM microgrid_zones
 WHERE id IN (
   SELECT p.zone_id
     FROM energy_listings l
     INNER JOIN participants p ON p.id = l.seller_id
    WHERE fn_effective_listing_status(l.status, l.expires_at) = 'open'
 )
 ORDER BY id ASC;
