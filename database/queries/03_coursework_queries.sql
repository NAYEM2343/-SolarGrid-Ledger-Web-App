-- =============================================================================
-- SolarGrid Ledger | 03_coursework_queries.sql | MySQL 8.4
-- READ-ONLY coursework demonstration queries (SELECT only; safe to re-run).
-- Uses the exact schema in database/tables/01_create_tables.sql:
--   microgrid_zones, participants, meter_readings, energy_listings, energy_ledger
--
-- Run:
--   mysql --login-path=solargrid_admin --table < database/queries/03_coursework_queries.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- Q01. SELECT, WHERE, ORDER BY (open listings ordered by lowest unit price)
-- -----------------------------------------------------------------------------
SELECT id, seller_id, quantity_kwh, remaining_kwh, price_per_kwh, expires_at
FROM energy_listings
WHERE status = 'open'
  AND remaining_kwh > 0
ORDER BY price_per_kwh ASC, id ASC;

-- -----------------------------------------------------------------------------
-- Q02. DISTINCT (unique roles represented in each zone)
-- -----------------------------------------------------------------------------
SELECT DISTINCT zone_id, role
FROM participants
ORDER BY zone_id ASC, role ASC;

-- -----------------------------------------------------------------------------
-- Q03. LIKE (search participants with fictional district/name pattern)
-- -----------------------------------------------------------------------------
SELECT id, full_name, email, role
FROM participants
WHERE full_name LIKE '%Rahman%'
   OR email LIKE '%@example.test'
ORDER BY full_name ASC;

-- -----------------------------------------------------------------------------
-- Q04. IN (listings belonging to Riverside/Lakeside zones via participant ids)
-- -----------------------------------------------------------------------------
SELECT id, seller_id, remaining_kwh, price_per_kwh, status
FROM energy_listings
WHERE status IN ('open', 'filled')
  AND seller_id IN (1, 7, 8)
ORDER BY id ASC;

-- -----------------------------------------------------------------------------
-- Q05. Aggregate functions: COUNT, SUM, AVG, MIN, MAX (verified readings)
-- -----------------------------------------------------------------------------
SELECT COUNT(*)             AS verified_reading_count,
       SUM(generated_kwh)   AS total_generated_kwh,
       SUM(consumed_kwh)    AS total_consumed_kwh,
       ROUND(AVG(generated_kwh), 3) AS avg_generated_kwh,
       MIN(consumed_kwh)    AS min_daily_consumed_kwh,
       MAX(generated_kwh)   AS max_daily_generated_kwh
FROM meter_readings
WHERE verification_status = 'verified';

-- -----------------------------------------------------------------------------
-- Q06. GROUP BY + HAVING (prosumers with positive verified net surplus)
-- -----------------------------------------------------------------------------
SELECT p.id AS participant_id,
       p.full_name,
       ROUND(SUM(m.generated_kwh - m.consumed_kwh), 3) AS verified_net_kwh
FROM participants p
INNER JOIN meter_readings m ON m.participant_id = p.id
WHERE m.verification_status = 'verified'
GROUP BY p.id, p.full_name
HAVING SUM(m.generated_kwh - m.consumed_kwh) > 0
ORDER BY verified_net_kwh DESC;

-- -----------------------------------------------------------------------------
-- Q07. UNION (combined activity feed of active listings and settled trades)
-- -----------------------------------------------------------------------------
SELECT 'LISTING' AS activity_type,
       l.id      AS record_id,
       l.seller_id AS actor_id,
       l.quantity_kwh AS energy_kwh,
       l.created_at AS event_time
FROM energy_listings l
WHERE l.status = 'open'
UNION
SELECT 'TRADE' AS activity_type,
       e.id    AS record_id,
       e.buyer_id AS actor_id,
       e.quantity_kwh AS energy_kwh,
       e.created_at AS event_time
FROM energy_ledger e
WHERE e.entry_type = 'P2P_TRADE'
ORDER BY event_time DESC, record_id DESC;

-- -----------------------------------------------------------------------------
-- Q08. EXISTS (participants who have at least one completed purchase)
-- -----------------------------------------------------------------------------
SELECT p.id, p.full_name, p.role
FROM participants p
WHERE EXISTS (
  SELECT 1
  FROM energy_ledger e
  WHERE e.buyer_id = p.id
    AND e.entry_type = 'P2P_TRADE'
)
ORDER BY p.id ASC;

-- -----------------------------------------------------------------------------
-- Q09. NOT EXISTS (prosumers who have never posted a listing)
-- -----------------------------------------------------------------------------
SELECT p.id, p.full_name, p.zone_id
FROM participants p
WHERE p.role = 'prosumer'
  AND NOT EXISTS (
    SELECT 1
    FROM energy_listings l
    WHERE l.seller_id = p.id
  )
ORDER BY p.id ASC;

-- -----------------------------------------------------------------------------
-- Q10. IN with subquery (zones that currently have at least one open listing)
-- -----------------------------------------------------------------------------
SELECT z.id, z.name, z.grid_status
FROM microgrid_zones z
WHERE z.id IN (
  SELECT p.zone_id
  FROM energy_listings l
  INNER JOIN participants p ON p.id = l.seller_id
  WHERE l.status = 'open'
    AND l.expires_at > UTC_TIMESTAMP(3)
)
ORDER BY z.id ASC;

-- -----------------------------------------------------------------------------
-- Q11. INNER JOIN (enriched trade history with buyer, seller and zone snapshot)
-- -----------------------------------------------------------------------------
SELECT e.id AS ledger_id,
       e.entry_type,
       b.full_name AS buyer_name,
       s.full_name AS seller_name,
       z.name      AS seller_zone_at_trade,
       e.quantity_kwh,
       e.unit_price,
       e.total_amount,
       e.created_at
FROM energy_ledger e
INNER JOIN participants b    ON b.id = e.buyer_id
INNER JOIN participants s    ON s.id = e.seller_id
INNER JOIN microgrid_zones z ON z.id = e.zone_id
ORDER BY e.id ASC;

-- -----------------------------------------------------------------------------
-- Q12. LEFT JOIN (all zones including verified energy aggregated subquery-first)
-- -----------------------------------------------------------------------------
SELECT z.id AS zone_id,
       z.name AS zone_name,
       COALESCE(r.reading_count, 0) AS verified_readings,
       COALESCE(r.generated_kwh, 0) AS generated_kwh,
       COALESCE(r.consumed_kwh, 0)  AS consumed_kwh,
       COALESCE(r.generated_kwh, 0) - COALESCE(r.consumed_kwh, 0) AS net_kwh
FROM microgrid_zones z
LEFT JOIN (
  SELECT p.zone_id,
         COUNT(*) AS reading_count,
         SUM(m.generated_kwh) AS generated_kwh,
         SUM(m.consumed_kwh)  AS consumed_kwh
  FROM meter_readings m
  INNER JOIN participants p ON p.id = m.participant_id
  WHERE m.verification_status = 'verified'
  GROUP BY p.zone_id
) r ON r.zone_id = z.id
ORDER BY z.id ASC;

-- -----------------------------------------------------------------------------
-- Q13. Self-join (ledger trade rows paired with any reversing entry)
-- -----------------------------------------------------------------------------
SELECT orig.id AS trade_id,
       orig.listing_id,
       orig.total_amount,
       rev.id AS reversal_id,
       rev.reason AS reversal_reason
FROM energy_ledger orig
LEFT JOIN energy_ledger rev
  ON rev.reverses_ledger_id = orig.id
WHERE orig.entry_type = 'P2P_TRADE'
ORDER BY orig.id ASC;

-- -----------------------------------------------------------------------------
-- Q14. String functions: CONCAT, UPPER, LOWER, CHAR_LENGTH, LENGTH
-- -----------------------------------------------------------------------------
SELECT p.id,
       CONCAT(UPPER(p.full_name), ' [', LOWER(p.role), '] - ', z.name) AS display_label,
       CHAR_LENGTH(p.full_name) AS name_char_length,
       LENGTH(p.email)          AS email_byte_length
FROM participants p
INNER JOIN microgrid_zones z ON z.id = p.zone_id
ORDER BY p.id ASC;
