-- =============================================================================
-- SolarGrid Ledger | Member 3 Contribution: meter_readings | MySQL 8.4
-- Safe to run repeatedly: DML operations are wrapped in START TRANSACTION ...
-- ROLLBACK so the demonstration seed data is never modified.
--
-- Run:
--   mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger \
--     < database/member_contributions/member3_meter_readings.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- (a) Table design summary & constraints check
--     Owner table: meter_readings (time-series generation/consumption facts)
--     PK: id | FK: participant_id, verified_by -> participants.id
--     UK: uq_meter_readings_participant_time (participant_id, recorded_at)
--     CHECK: kWh 0..10000, battery 0..100, verification consistency
-- -----------------------------------------------------------------------------
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'meter_readings'
 ORDER BY CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'meter_readings'
 ORDER BY ORDINAL_POSITION;

-- -----------------------------------------------------------------------------
-- (b) Sample INSERT / UPDATE / DELETE (rolled back cleanly)
--     Demonstrates creating an unverified reading, operator verification, and
--     deleting an unverified reading (matching DELETE /api/readings/:id).
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO meter_readings
  (participant_id, recorded_at, generated_kwh, consumed_kwh, battery_soc_pct, verification_status)
VALUES
  (1, '2026-12-21 18:00:00.000', 18.500, 9.250, 72.00, 'unverified');

SET @tmp_reading_id = LAST_INSERT_ID();

SELECT id, participant_id, recorded_at, generated_kwh, consumed_kwh, verification_status
  FROM meter_readings
 WHERE id = @tmp_reading_id;

-- Operator verifies the reading (sets verifier & timestamp consistently)
UPDATE meter_readings
   SET verification_status = 'verified',
       verified_by = 10,
       verified_at = '2026-12-22 08:00:00.000'
 WHERE id = @tmp_reading_id
   AND verification_status = 'unverified';

-- Insert a second unverified reading and delete it (mirrors DELETE /api/readings/:id)
INSERT INTO meter_readings
  (participant_id, recorded_at, generated_kwh, consumed_kwh, battery_soc_pct, verification_status)
VALUES
  (2, '2026-12-21 19:00:00.000', 5.000, 3.000, NULL, 'unverified');

SET @tmp_unverified_id = LAST_INSERT_ID();

DELETE FROM meter_readings
 WHERE id = @tmp_unverified_id
   AND verification_status = 'unverified';

ROLLBACK;

-- -----------------------------------------------------------------------------
-- (c) Basic SELECT / WHERE / ORDER BY
--     Latest 10 unverified readings awaiting operator review.
-- -----------------------------------------------------------------------------
SELECT id, participant_id, recorded_at, generated_kwh, consumed_kwh,
       generated_kwh - consumed_kwh AS net_kwh, battery_soc_pct, verification_status
  FROM meter_readings
 WHERE verification_status = 'unverified'
 ORDER BY recorded_at DESC, id DESC
 LIMIT 10;

-- -----------------------------------------------------------------------------
-- (d) Multi-table JOIN with participants (owner + verifier) and microgrid_zones
-- -----------------------------------------------------------------------------
SELECT m.id AS reading_id,
       p.full_name AS meter_owner,
       z.name AS zone_name,
       m.recorded_at,
       m.generated_kwh,
       m.consumed_kwh,
       m.verification_status,
       v.full_name AS verified_by_operator
  FROM meter_readings m
  INNER JOIN participants p ON p.id = m.participant_id
  INNER JOIN microgrid_zones z ON z.id = p.zone_id
  LEFT JOIN participants v ON v.id = m.verified_by
 ORDER BY m.recorded_at DESC, m.id DESC
 LIMIT 15;

-- -----------------------------------------------------------------------------
-- (e) Aggregate (GROUP BY / HAVING) & subquery (IN)
--     Prosumers/consumers whose verified net surplus is strictly positive.
-- -----------------------------------------------------------------------------
SELECT p.id AS participant_id,
       p.full_name,
       COUNT(*) AS verified_days,
       SUM(m.generated_kwh) AS total_generated_kwh,
       SUM(m.consumed_kwh) AS total_consumed_kwh,
       ROUND(SUM(m.generated_kwh - m.consumed_kwh), 3) AS net_surplus_kwh,
       MAX(m.generated_kwh) AS peak_daily_gen_kwh
  FROM meter_readings m
  INNER JOIN participants p ON p.id = m.participant_id
 WHERE m.verification_status = 'verified'
 GROUP BY p.id, p.full_name
HAVING SUM(m.generated_kwh - m.consumed_kwh) > 0
 ORDER BY net_surplus_kwh DESC;
