-- =============================================================================
-- SolarGrid Ledger | 01_verify_schema_and_seed.sql | MySQL 8.4
-- READ-ONLY verification: contains only SELECT statements and never changes
-- data, so it is safe to run at any time, as often as you like.
--
--   mysql -u <user> -p solargrid_ledger < database/queries/01_verify_schema_and_seed.sql
--
-- Each query states its EXPECTED RESULT. Queries V04 (PASS/FAIL table) and the
-- final summary must show no FAIL. Expected values below describe the demo
-- seed exactly as shipped (database/seed/01_seed_demo_data.sql).
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- V01. Server and session settings
-- EXPECT: version 8.4.x; time_zone +00:00; sql_mode contains STRICT_TRANS_TABLES.
-- -----------------------------------------------------------------------------
SELECT VERSION()                        AS mysql_version,
       @@session.time_zone              AS session_time_zone,
       @@session.character_set_connection AS connection_charset,
       @@session.sql_mode               AS sql_mode;

-- -----------------------------------------------------------------------------
-- V02. Tables: engine, collation and row counts
-- EXPECT (5 rows, all InnoDB / utf8mb4_0900_ai_ci):
--   energy_ledger 4 | energy_listings 8 | meter_readings 252
--   microgrid_zones 3 | participants 10
-- -----------------------------------------------------------------------------
SELECT t.TABLE_NAME, t.ENGINE, t.TABLE_COLLATION,
       CASE t.TABLE_NAME
         WHEN 'microgrid_zones'  THEN (SELECT COUNT(*) FROM microgrid_zones)
         WHEN 'participants'     THEN (SELECT COUNT(*) FROM participants)
         WHEN 'meter_readings'   THEN (SELECT COUNT(*) FROM meter_readings)
         WHEN 'energy_listings'  THEN (SELECT COUNT(*) FROM energy_listings)
         WHEN 'energy_ledger'    THEN (SELECT COUNT(*) FROM energy_ledger)
       END AS row_count
FROM information_schema.TABLES t
WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE'
ORDER BY t.TABLE_NAME;

-- -----------------------------------------------------------------------------
-- V03. Constraint inventory
-- EXPECT per table (PRIMARY KEY / FOREIGN KEY / UNIQUE / CHECK):
--   energy_ledger    1 / 5 / 2 / 8      energy_listings  1 / 1 / 0 / 7
--   meter_readings   1 / 2 / 1 / 4      microgrid_zones  1 / 0 / 1 / 1
--   participants     1 / 1 / 1 / 3
-- and ZERO check constraints that are not ENFORCED.
-- -----------------------------------------------------------------------------
SELECT TABLE_NAME,
       SUM(CONSTRAINT_TYPE = 'PRIMARY KEY') AS primary_keys,
       SUM(CONSTRAINT_TYPE = 'FOREIGN KEY') AS foreign_keys,
       SUM(CONSTRAINT_TYPE = 'UNIQUE')      AS unique_keys,
       SUM(CONSTRAINT_TYPE = 'CHECK')       AS check_constraints,
       SUM(CONSTRAINT_TYPE = 'CHECK' AND ENFORCED = 'NO') AS unenforced_checks
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA = DATABASE()
GROUP BY TABLE_NAME
ORDER BY TABLE_NAME;

-- -----------------------------------------------------------------------------
-- V03b. Deletion behaviour of every foreign key
-- EXPECT: 9 rows, and every DELETE_RULE and UPDATE_RULE is RESTRICT (no cascade).
-- -----------------------------------------------------------------------------
SELECT rc.TABLE_NAME, rc.CONSTRAINT_NAME, rc.REFERENCED_TABLE_NAME,
       rc.DELETE_RULE, rc.UPDATE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS rc
WHERE rc.CONSTRAINT_SCHEMA = DATABASE()
ORDER BY rc.TABLE_NAME, rc.CONSTRAINT_NAME;

-- -----------------------------------------------------------------------------
-- V03c. Ledger protection triggers (only if 02_ledger_immutability_triggers.sql was run)
-- EXPECT: 2 rows: BEFORE DELETE and BEFORE UPDATE on energy_ledger.
-- -----------------------------------------------------------------------------
SELECT TRIGGER_NAME, EVENT_MANIPULATION, ACTION_TIMING, EVENT_OBJECT_TABLE
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA = DATABASE()
ORDER BY TRIGGER_NAME;

-- -----------------------------------------------------------------------------
-- V03d. Indexes
-- EXPECT: every FK column is the leading column of at least one index
-- (MySQL requires it), plus the named idx_* / uq_* indexes created by script 01.
-- -----------------------------------------------------------------------------
SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE = 0 AS is_unique,
       GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ', ') AS columns_in_index
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE
ORDER BY TABLE_NAME, INDEX_NAME;

-- -----------------------------------------------------------------------------
-- V04. Invariants and data-quality checks
-- EXPECT: every row result = PASS (violations = 0).
--   I1-I7 come from docs/DATA_MODEL.md section 7. DQ* are checks the schema
--   cannot express (rules that span tables) and the application must uphold.
-- -----------------------------------------------------------------------------
WITH
ledger_effect AS (                       -- signed credit movement per participant
  SELECT seller_id AS participant_id,  total_amount AS delta FROM energy_ledger WHERE entry_type = 'P2P_TRADE'
  UNION ALL
  SELECT buyer_id,                    -total_amount          FROM energy_ledger WHERE entry_type = 'P2P_TRADE'
  UNION ALL
  SELECT buyer_id,                     total_amount          FROM energy_ledger WHERE entry_type = 'REVERSAL'
  UNION ALL
  SELECT seller_id,                   -total_amount          FROM energy_ledger WHERE entry_type = 'REVERSAL'
),
wallet_check AS (
  SELECT p.id, p.wallet_balance,
         p.opening_balance + COALESCE(SUM(e.delta), 0) AS expected_balance
  FROM participants p
  LEFT JOIN ledger_effect e ON e.participant_id = p.id
  GROUP BY p.id, p.wallet_balance, p.opening_balance
),
sold_check AS (
  SELECT l.id, l.quantity_kwh - l.remaining_kwh AS sold_kwh,
         COALESCE(t.traded_kwh, 0) AS traded_kwh
  FROM energy_listings l
  LEFT JOIN (SELECT listing_id, SUM(quantity_kwh) AS traded_kwh
             FROM energy_ledger WHERE entry_type = 'P2P_TRADE'
             GROUP BY listing_id) t ON t.listing_id = l.id
),
surplus AS (
  SELECT participant_id, SUM(generated_kwh - consumed_kwh) AS verified_surplus_kwh
  FROM meter_readings WHERE verification_status = 'verified'
  GROUP BY participant_id
),
committed AS (                           -- same rule as the backend listing-capacity logic
  SELECT seller_id,
         SUM(CASE
               WHEN status = 'filled'
                 OR (status = 'open' AND expires_at > UTC_TIMESTAMP(3)) THEN quantity_kwh
               ELSE quantity_kwh - remaining_kwh      -- cancelled / expired: only the sold part
             END) AS committed_kwh
  FROM energy_listings GROUP BY seller_id
)
SELECT check_id, description, violations, IF(violations = 0, 'PASS', 'FAIL') AS result
FROM (
  SELECT 'I1' AS check_id,
         'Wallet = opening balance + ledger effect (per participant)' AS description,
         (SELECT COUNT(*) FROM wallet_check WHERE wallet_balance <> expected_balance) AS violations
  UNION ALL SELECT 'I2',
         'Listing quantity - remaining = sum of its ledger trades',
         (SELECT COUNT(*) FROM sold_check WHERE sold_kwh <> traded_kwh)
  UNION ALL SELECT 'I3',
         'Total wallet credits equal total opening credits (credits only move)',
         (SELECT SUM(wallet_balance) <> SUM(opening_balance) FROM participants)
  UNION ALL SELECT 'I4',
         'No negative balance; remaining within 0..quantity',
         (SELECT COUNT(*) FROM participants WHERE wallet_balance < 0)
         + (SELECT COUNT(*) FROM energy_listings WHERE remaining_kwh < 0 OR remaining_kwh > quantity_kwh)
  UNION ALL SELECT 'I5',
         'Every ledger total = ROUND(quantity * unit_price, 2)',
         (SELECT COUNT(*) FROM energy_ledger WHERE total_amount <> ROUND(quantity_kwh * unit_price, 2))
  UNION ALL SELECT 'I6',
         'Each trade reversed at most once; each reversal points at a trade',
         (SELECT COUNT(*) FROM energy_ledger r
            LEFT JOIN energy_ledger t ON t.id = r.reverses_ledger_id
            WHERE r.entry_type = 'REVERSAL' AND (t.id IS NULL OR t.entry_type <> 'P2P_TRADE'))
  UNION ALL SELECT 'I7',
         'Idempotency key unique per buyer',
         (SELECT COUNT(*) FROM (SELECT buyer_id, idempotency_key
                                FROM energy_ledger WHERE idempotency_key IS NOT NULL
                                GROUP BY buyer_id, idempotency_key HAVING COUNT(*) > 1) d)
  UNION ALL SELECT 'DQ1',
         'Every listing seller is an active prosumer',
         (SELECT COUNT(*) FROM energy_listings l JOIN participants p ON p.id = l.seller_id
            WHERE p.role <> 'prosumer' OR p.is_active = 0)
  UNION ALL SELECT 'DQ2',
         'Ledger: buyer is not an operator; seller is a prosumer',
         (SELECT COUNT(*) FROM energy_ledger e
            JOIN participants b ON b.id = e.buyer_id
            JOIN participants s ON s.id = e.seller_id
            WHERE b.role = 'operator' OR s.role <> 'prosumer')
  UNION ALL SELECT 'DQ3',
         'Every reading verifier is an operator',
         (SELECT COUNT(*) FROM meter_readings m JOIN participants v ON v.id = m.verified_by
            WHERE v.role <> 'operator')
  UNION ALL SELECT 'DQ4',
         'Ledger zone snapshot equals the seller''s zone (true for seed data)',
         (SELECT COUNT(*) FROM energy_ledger e JOIN participants s ON s.id = e.seller_id
            WHERE e.zone_id <> s.zone_id)
  UNION ALL SELECT 'DQ5',
         'Ledger trade for a listing happened while the listing existed and had not expired',
         (SELECT COUNT(*) FROM energy_ledger e JOIN energy_listings l ON l.id = e.listing_id
            WHERE e.created_at < l.created_at OR e.created_at > l.expires_at
               OR e.seller_id <> l.seller_id OR e.unit_price <> l.price_per_kwh)
  UNION ALL SELECT 'DQ6',
         'No seller has committed more energy than verified surplus',
         (SELECT COUNT(*) FROM committed c
            LEFT JOIN surplus s ON s.participant_id = c.seller_id
            WHERE COALESCE(s.verified_surplus_kwh, 0) < c.committed_kwh)
  UNION ALL SELECT 'DQ7',
         'Readings by operators: none (operators have no meters)',
         (SELECT COUNT(*) FROM meter_readings m JOIN participants p ON p.id = m.participant_id
            WHERE p.role = 'operator')
) AS checks
ORDER BY check_id;

-- -----------------------------------------------------------------------------
-- V05. Relationship: zone -> participants by role
-- EXPECT: zone 1 Riverside: 2 prosumers, 1 consumer, 1 operator
--         zone 2 Hillcrest: 2 prosumers, 1 consumer
--         zone 3 Lakeside : 2 prosumers, 1 consumer
-- -----------------------------------------------------------------------------
SELECT z.id AS zone_id, z.name AS zone, z.grid_status,
       SUM(p.role = 'prosumer') AS prosumers,
       SUM(p.role = 'consumer') AS consumers,
       SUM(p.role = 'operator') AS operators
FROM microgrid_zones z
LEFT JOIN participants p ON p.zone_id = z.id
GROUP BY z.id, z.name, z.grid_status
ORDER BY z.id;

-- -----------------------------------------------------------------------------
-- V06. Zone energy totals, VERIFIED readings only.
-- Readings are aggregated in a subquery FIRST and joined to zones afterwards,
-- so a zone with several participants cannot multiply its totals.
-- EXPECT (75 verified readings per zone = 3 meters x 25 verified days; the
-- zone-1 operator has no meter; 225 in total):
--   zone 1: gen 1181.800  use 1045.580  net  136.220  CO2 531.81 kg
--   zone 2: gen 1004.560  use 1390.430  net -385.870  CO2 452.05 kg
--   zone 3: gen 1529.960  use 1075.790  net  454.170  CO2 688.48 kg
-- (CO2 = generated kWh x 0.45, a labelled estimate, not a measurement.)
-- -----------------------------------------------------------------------------
SELECT z.id AS zone_id, z.name,
       COALESCE(r.reading_count, 0)  AS verified_readings,
       COALESCE(r.generated_kwh, 0)  AS generated_kwh,
       COALESCE(r.consumed_kwh, 0)   AS consumed_kwh,
       COALESCE(r.generated_kwh, 0) - COALESCE(r.consumed_kwh, 0) AS net_kwh,
       ROUND(COALESCE(r.generated_kwh, 0) * 0.45, 2) AS co2_offset_kg_estimate
FROM microgrid_zones z
LEFT JOIN (
  SELECT p.zone_id, COUNT(*) AS reading_count,
         SUM(m.generated_kwh) AS generated_kwh, SUM(m.consumed_kwh) AS consumed_kwh
  FROM meter_readings m
  JOIN participants p ON p.id = m.participant_id
  WHERE m.verification_status = 'verified'
  GROUP BY p.zone_id
) r ON r.zone_id = z.id
ORDER BY z.id;

-- -----------------------------------------------------------------------------
-- V07. Verified surplus and listable energy per participant
-- EXPECT verified_surplus_kwh (matches the backend mock repository exactly):
--   1: 318.130   2: 66.640   3: -248.550   4: 315.880   5: -149.860
--   6: -551.890  7: 410.590  8: 247.810    9: -204.230
-- EXPECT listable_kwh for the four listing sellers:
--   1: 253.130   4: 255.880  7: 310.590   8: 212.810
-- (committed = full quantity of live open + filled listings, plus the sold
--  part of cancelled / expired ones; the same rule as the marketplace API.)
-- Participant 5 is a prosumer with a negative surplus: nothing to list.
-- -----------------------------------------------------------------------------
SELECT p.id AS participant_id, p.full_name, p.role,
       COALESCE(s.verified_surplus_kwh, 0) AS verified_surplus_kwh,
       COALESCE(c.committed_kwh, 0)        AS committed_kwh,
       GREATEST(0, COALESCE(s.verified_surplus_kwh, 0) - COALESCE(c.committed_kwh, 0)) AS listable_kwh
FROM participants p
LEFT JOIN (SELECT participant_id, SUM(generated_kwh - consumed_kwh) AS verified_surplus_kwh
           FROM meter_readings WHERE verification_status = 'verified'
           GROUP BY participant_id) s ON s.participant_id = p.id
LEFT JOIN (SELECT seller_id,
                  SUM(CASE WHEN status = 'filled'
                             OR (status = 'open' AND expires_at > UTC_TIMESTAMP(3))
                           THEN quantity_kwh ELSE quantity_kwh - remaining_kwh END) AS committed_kwh
           FROM energy_listings GROUP BY seller_id) c ON c.seller_id = p.id
WHERE p.role <> 'operator'
ORDER BY p.id;

-- -----------------------------------------------------------------------------
-- V08. Relationship: listing -> seller -> zone, sold quantity, EFFECTIVE status
-- EXPECT 8 rows. Effective status (as of 2026-12-20 until 2027-01-11 UTC):
--   1,3,4,5 open | 2 open (sold 15.000, remaining 10.000) | 6 filled
--   7 cancelled | 8 expired (stored 'open', past expires_at)
-- -----------------------------------------------------------------------------
SELECT l.id AS listing_id, p.full_name AS seller, z.name AS zone,
       l.quantity_kwh, l.remaining_kwh, l.quantity_kwh - l.remaining_kwh AS sold_kwh,
       l.price_per_kwh, ROUND(l.remaining_kwh * l.price_per_kwh, 2) AS remaining_value_credits,
       l.status AS stored_status,
       CASE WHEN l.status = 'open' AND l.expires_at <= UTC_TIMESTAMP(3)
            THEN 'expired' ELSE l.status END AS effective_status,
       l.expires_at
FROM energy_listings l
JOIN participants p    ON p.id = l.seller_id
JOIN microgrid_zones z ON z.id = p.zone_id
ORDER BY l.id;

-- -----------------------------------------------------------------------------
-- V09. Ledger detail with derived status (there is no stored status column)
-- EXPECT 4 rows, all 'completed':
--   1: Farah Ahmed <- Nusrat Jahan, zone Lakeside, 12.000 kWh x 7.20 = 86.40
--   2: Mitu Akter  <- Nusrat Jahan, zone Lakeside,  8.000 kWh x 7.20 = 57.60
--   3: Selina Karim <- Amina Rahman, zone Riverside, 10.125 kWh x 9.25 = 93.66
--   4: Jahid Mondal <- Amina Rahman, zone Riverside,  4.875 kWh x 9.25 = 45.09
-- -----------------------------------------------------------------------------
SELECT e.id AS ledger_id, e.entry_type, e.listing_id,
       b.full_name AS buyer, s.full_name AS seller, z.name AS zone,
       e.quantity_kwh, e.unit_price, e.total_amount,
       CASE WHEN e.entry_type = 'REVERSAL' THEN 'reversal'
            WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                 THEN 'reversed'
            ELSE 'completed' END AS effective_status,
       e.created_at
FROM energy_ledger e
JOIN participants b    ON b.id = e.buyer_id
JOIN participants s    ON s.id = e.seller_id
JOIN microgrid_zones z ON z.id = e.zone_id
ORDER BY e.id;

-- -----------------------------------------------------------------------------
-- V10. Wallet reconciliation: cached balance versus the ledger
-- EXPECT: difference = 0.00 on all 10 rows. Balances: 1: 538.75  2: 350.00
--   3: 106.34  4: 300.00  5: 133.60  6: 104.91  7: 424.00  8: 260.00
--   9: 2.40 (nearly empty on purpose)  10: 0.00 (operator)
-- -----------------------------------------------------------------------------
SELECT p.id AS participant_id, p.full_name, p.opening_balance, p.wallet_balance,
       p.opening_balance + COALESCE(SUM(x.delta), 0) AS ledger_derived_balance,
       p.wallet_balance - (p.opening_balance + COALESCE(SUM(x.delta), 0)) AS difference
FROM participants p
LEFT JOIN (
  SELECT seller_id AS participant_id,  total_amount AS delta FROM energy_ledger WHERE entry_type = 'P2P_TRADE'
  UNION ALL SELECT buyer_id,          -total_amount          FROM energy_ledger WHERE entry_type = 'P2P_TRADE'
  UNION ALL SELECT buyer_id,           total_amount          FROM energy_ledger WHERE entry_type = 'REVERSAL'
  UNION ALL SELECT seller_id,         -total_amount          FROM energy_ledger WHERE entry_type = 'REVERSAL'
) x ON x.participant_id = p.id
GROUP BY p.id, p.full_name, p.opening_balance, p.wallet_balance
ORDER BY p.id;

-- -----------------------------------------------------------------------------
-- V11. Row-count summary
-- EXPECT: one row where `actual` equals `expected`.
-- -----------------------------------------------------------------------------
SELECT 'row counts' AS area,
       CONCAT((SELECT COUNT(*) FROM microgrid_zones), ' zones, ',
              (SELECT COUNT(*) FROM participants),   ' participants, ',
              (SELECT COUNT(*) FROM meter_readings), ' readings, ',
              (SELECT COUNT(*) FROM energy_listings),' listings, ',
              (SELECT COUNT(*) FROM energy_ledger),  ' ledger rows') AS actual,
       '3 zones, 10 participants, 252 readings, 8 listings, 4 ledger rows' AS expected;
