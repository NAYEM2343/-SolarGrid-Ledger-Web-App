-- =============================================================================
-- SolarGrid Ledger | Member 2 Contribution: participants | MySQL 8.4
-- Safe to run repeatedly: DML operations are wrapped in START TRANSACTION ...
-- ROLLBACK so the demonstration seed data is never modified.
--
-- Run:
--   mysql -h 127.0.0.1 -P 3306 -u root -p --table solargrid_ledger \
--     < database/member_contributions/member2_participants.sql
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- (a) Table design summary & constraints check
--     Owner table: participants (prosumers, consumers, operators & wallets)
--     PK: id | FK: zone_id -> microgrid_zones.id | UK: uq_participants_email
--     CHECK: non-negative balances, is_active IN (0,1), operator zero wallet
-- -----------------------------------------------------------------------------
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'participants'
 ORDER BY CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'participants'
 ORDER BY ORDINAL_POSITION;

-- -----------------------------------------------------------------------------
-- (b) Sample INSERT / UPDATE / DELETE (rolled back cleanly)
-- -----------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO participants
  (zone_id, full_name, email, role, opening_balance, wallet_balance, is_active)
VALUES
  (1, 'Demo Prosumer Temp', 'temp.prosumer@example.test', 'prosumer', 120.00, 120.00, 1);

SET @tmp_participant_id = LAST_INSERT_ID();

SELECT id, zone_id, full_name, role, wallet_balance, is_active
  FROM participants
 WHERE id = @tmp_participant_id;

UPDATE participants
   SET wallet_balance = 145.50,
       is_active = 0
 WHERE id = @tmp_participant_id;

SELECT id, full_name, wallet_balance, is_active
  FROM participants
 WHERE id = @tmp_participant_id;

DELETE FROM participants
 WHERE id = @tmp_participant_id;

ROLLBACK;

-- -----------------------------------------------------------------------------
-- (c) Basic SELECT / WHERE / ORDER BY
--     Active prosumers and consumers ordered by wallet balance descending.
-- -----------------------------------------------------------------------------
SELECT id, zone_id, full_name, email, role, opening_balance, wallet_balance
  FROM participants
 WHERE is_active = 1
   AND role IN ('prosumer', 'consumer')
 ORDER BY wallet_balance DESC, id ASC;

-- -----------------------------------------------------------------------------
-- (d) Multi-table JOIN with microgrid_zones + UDF verified surplus
-- -----------------------------------------------------------------------------
SELECT p.id AS participant_id,
       p.full_name,
       p.role,
       z.name AS zone_name,
       p.wallet_balance,
       fn_participant_verified_surplus_kwh(p.id) AS verified_surplus_kwh
  FROM participants p
  INNER JOIN microgrid_zones z ON z.id = p.zone_id
 WHERE p.role <> 'operator'
 ORDER BY z.id ASC, verified_surplus_kwh DESC;

-- -----------------------------------------------------------------------------
-- (e) Aggregate (GROUP BY / HAVING) & subquery (EXISTS)
--     1. Total wallets by role where combined balance exceeds 500 credits.
--     2. Participants who have completed at least one purchase in energy_ledger.
-- -----------------------------------------------------------------------------
SELECT role,
       COUNT(*) AS participant_count,
       SUM(wallet_balance) AS total_wallet_credits,
       ROUND(AVG(wallet_balance), 2) AS avg_wallet_credits
  FROM participants
 GROUP BY role
HAVING SUM(wallet_balance) > 500.00
 ORDER BY total_wallet_credits DESC;

SELECT p.id, p.full_name, p.role
  FROM participants p
 WHERE EXISTS (
   SELECT 1
     FROM energy_ledger e
    WHERE e.buyer_id = p.id
      AND e.entry_type = 'P2P_TRADE'
 )
 ORDER BY p.id ASC;
