-- =============================================================================
-- SolarGrid Ledger | 01_seed_demo_data.sql | MySQL 8.4
-- Deterministic, entirely FICTIONAL demonstration data.
--
-- Contents: 3 zones, 10 participants (9 + 1 operator), 252 readings,
--           8 listings, 4 ledger trades.
--
-- PROVENANCE (read docs/DATABASE_SCHEMA.md section 6 for the full mapping)
--   * zones, participants 1-9, the 252 daily readings and listings 1-8 are the
--     same data set as the backend mock repository (backend/src/repositories/
--     mock/seedData.js and seedListings.js, branch feat/marketplace). The
--     readings were emitted from that file's deterministic generator
--     (mulberry32 seed 20261219); nothing here is random or clock-dependent.
--   * SQL-ONLY ADDITIONS, because the schema needs them and the mock has none:
--       - participant 10 (operator), who is the verifier of verified readings
--       - emails, opening/wallet balances
--       - ledger rows 1-4: the mock's listing 2 (15 kWh sold) and listing 6
--         (20 kWh sold, filled) were seeded as sold with no trades behind
--         them, which would break invariant I2 (quantity - remaining = sum of
--         ledger quantities).
--   * Listing timestamps are fixed (not "now"-relative). Live listings expire
--     between 2027-01-12 and 2027-01-17 UTC; see docs/DATABASE_SCHEMA.md for
--     the one-line refresh if you demo after that.
--
-- SAFE TO RUN ONCE: the whole script is ONE TRANSACTION. Any error (for
-- example "Duplicate entry" when the data is already loaded) stops the mysql
-- client before COMMIT, so nothing is half-loaded. It never deletes or
-- truncates anything. Run after 01_create_tables.sql (and, if used,
-- 02_ledger_immutability_triggers.sql; this script only INSERTs).
--
-- UNITS: kWh energy, kW capacity, credits money, credits/kWh price, UTC time.
-- No passwords, real names, real e-mail addresses or real locations.
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

START TRANSACTION;

-- -----------------------------------------------------------------------------
-- 1. Zones (parent of everything)
-- -----------------------------------------------------------------------------
INSERT INTO microgrid_zones (id, name, location, capacity_kw, grid_status, created_at) VALUES
  (1, 'Riverside Cluster', 'Riverside District (sample location)', 250.00, 'online',   '2026-11-01 00:00:00.000'),
  (2, 'Hillcrest Cluster', 'Hillcrest District (sample location)', 180.00, 'online',   '2026-11-01 00:00:00.000'),
  (3, 'Lakeside Cluster',  'Lakeside District (sample location)',  320.00, 'degraded', '2026-11-01 00:00:00.000');

-- -----------------------------------------------------------------------------
-- 2. Participants
--    wallet_balance = opening_balance + sales - purchases (see ledger below).
--    Participant 9 ends with a nearly empty wallet (2.40) to demo
--    insufficient-balance handling. Participant 10 is the only operator.
-- -----------------------------------------------------------------------------
INSERT INTO participants
  (id, zone_id, full_name,         email,                           role,       opening_balance, wallet_balance, is_active, created_at) VALUES
  (1,  1, 'Amina Rahman',    'amina.rahman@example.test',    'prosumer', 400.00, 538.75, 1, '2026-11-01 00:00:00.000'),
  (2,  1, 'Tariq Hossain',   'tariq.hossain@example.test',   'prosumer', 350.00, 350.00, 1, '2026-11-01 00:00:00.000'),
  (3,  1, 'Selina Karim',    'selina.karim@example.test',    'consumer', 200.00, 106.34, 1, '2026-11-01 00:00:00.000'),
  (4,  2, 'Imran Chowdhury', 'imran.chowdhury@example.test', 'prosumer', 300.00, 300.00, 1, '2026-11-01 00:00:00.000'),
  (5,  2, 'Farah Ahmed',     'farah.ahmed@example.test',     'prosumer', 220.00, 133.60, 1, '2026-11-01 00:00:00.000'),
  (6,  2, 'Jahid Mondal',    'jahid.mondal@example.test',    'consumer', 150.00, 104.91, 1, '2026-11-01 00:00:00.000'),
  (7,  3, 'Nusrat Jahan',    'nusrat.jahan@example.test',    'prosumer', 280.00, 424.00, 1, '2026-11-01 00:00:00.000'),
  (8,  3, 'Rafiq Uddin',     'rafiq.uddin@example.test',     'prosumer', 260.00, 260.00, 1, '2026-11-01 00:00:00.000'),
  (9,  3, 'Mitu Akter',      'mitu.akter@example.test',      'consumer',  60.00,   2.40, 1, '2026-11-01 00:00:00.000'),
  (10, 1, 'Kamal Sarker',    'kamal.sarker@example.test',    'operator',   0.00,   0.00, 1, '2026-11-01 00:00:00.000');

-- -----------------------------------------------------------------------------
-- 3. Meter readings: 28 days (2026-11-21 .. 2026-12-18) x 9 participants = 252.
--    One daily total per participant, recorded at 18:00:00 UTC.
--    Tuple: (participant_id, day, generated_kWh, consumed_kWh, battery_soc_pct)
--    Readings up to and including 2026-12-15 are 'verified' (225 rows), by
--    operator 10 at 08:00 UTC the next day; the last three days (27 rows) are
--    still 'unverified', exactly as in the mock repository.
--    Participant 5 (a prosumer) has a NEGATIVE verified net surplus; the
--    consumers (3, 6, 9) generate nothing.
-- -----------------------------------------------------------------------------
INSERT INTO meter_readings
  (participant_id, recorded_at, generated_kwh, consumed_kwh, battery_soc_pct,
   verification_status, verified_by, verified_at, created_at)
SELECT
  v.participant_id,
  TIMESTAMP(v.day, '18:00:00')                                                AS recorded_at,
  v.generated_kwh,
  v.consumed_kwh,
  v.battery_soc_pct,
  IF(v.day <= '2026-12-15', 'verified', 'unverified')                          AS verification_status,
  IF(v.day <= '2026-12-15', 10, NULL)                                          AS verified_by,
  IF(v.day <= '2026-12-15', TIMESTAMP(DATE_ADD(v.day, INTERVAL 1 DAY), '08:00:00'), NULL) AS verified_at,
  TIMESTAMP(v.day, '18:00:00')                                                AS created_at
FROM (VALUES
  ROW(1,'2026-11-21',27.34,14.62,82), ROW(2,'2026-11-21',23.20,17.32,37), ROW(3,'2026-11-21',0.00,10.17,NULL), ROW(4,'2026-11-21',31.00,15.56,68), ROW(5,'2026-11-21',11.38,15.76,NULL), ROW(6,'2026-11-21',0.00,24.28,NULL), ROW(7,'2026-11-21',43.95,24.58,35), ROW(8,'2026-11-21',24.86,13.87,NULL), ROW(9,'2026-11-21',0.00,6.96,NULL),
  ROW(1,'2026-11-22',18.78,14.19,88), ROW(2,'2026-11-22',14.91,19.05,52), ROW(3,'2026-11-22',0.00,10.28,NULL), ROW(4,'2026-11-22',20.72,16.19,87), ROW(5,'2026-11-22',8.90,15.60,NULL), ROW(6,'2026-11-22',0.00,21.34,NULL), ROW(7,'2026-11-22',29.92,18.86,44), ROW(8,'2026-11-22',17.18,12.33,NULL), ROW(9,'2026-11-22',0.00,9.14,NULL),
  ROW(1,'2026-11-23',28.44,16.77,41), ROW(2,'2026-11-23',20.29,15.16,46), ROW(3,'2026-11-23',0.00,10.51,NULL), ROW(4,'2026-11-23',28.29,14.20,76), ROW(5,'2026-11-23',11.22,15.63,NULL), ROW(6,'2026-11-23',0.00,23.38,NULL), ROW(7,'2026-11-23',37.38,23.39,85), ROW(8,'2026-11-23',22.39,14.52,NULL), ROW(9,'2026-11-23',0.00,8.01,NULL),
  ROW(1,'2026-11-24',17.96,13.84,37), ROW(2,'2026-11-24',14.83,15.54,80), ROW(3,'2026-11-24',0.00,10.75,NULL), ROW(4,'2026-11-24',21.50,18.02,25), ROW(5,'2026-11-24',7.82,19.83,NULL), ROW(6,'2026-11-24',0.00,24.43,NULL), ROW(7,'2026-11-24',25.94,23.81,31), ROW(8,'2026-11-24',15.25,14.43,NULL), ROW(9,'2026-11-24',0.00,8.76,NULL),
  ROW(1,'2026-11-25',27.78,12.88,42), ROW(2,'2026-11-25',19.69,15.89,94), ROW(3,'2026-11-25',0.00,10.25,NULL), ROW(4,'2026-11-25',24.45,16.23,79), ROW(5,'2026-11-25',10.77,15.36,NULL), ROW(6,'2026-11-25',0.00,23.85,NULL), ROW(7,'2026-11-25',35.11,25.25,49), ROW(8,'2026-11-25',21.99,11.17,NULL), ROW(9,'2026-11-25',0.00,7.73,NULL),
  ROW(1,'2026-11-26',27.82,14.78,90), ROW(2,'2026-11-26',18.32,14.50,48), ROW(3,'2026-11-26',0.00,9.02,NULL), ROW(4,'2026-11-26',30.99,16.61,93), ROW(5,'2026-11-26',10.54,16.77,NULL), ROW(6,'2026-11-26',0.00,22.62,NULL), ROW(7,'2026-11-26',39.08,19.96,81), ROW(8,'2026-11-26',22.78,14.47,NULL), ROW(9,'2026-11-26',0.00,8.99,NULL),
  ROW(1,'2026-11-27',32.92,14.71,85), ROW(2,'2026-11-27',25.80,16.91,47), ROW(3,'2026-11-27',0.00,9.77,NULL), ROW(4,'2026-11-27',37.89,16.08,36), ROW(5,'2026-11-27',14.80,17.75,NULL), ROW(6,'2026-11-27',0.00,19.90,NULL), ROW(7,'2026-11-27',49.89,20.53,42), ROW(8,'2026-11-27',30.70,11.12,NULL), ROW(9,'2026-11-27',0.00,7.99,NULL),
  ROW(1,'2026-11-28',29.93,15.65,32), ROW(2,'2026-11-28',21.00,18.48,45), ROW(3,'2026-11-28',0.00,10.86,NULL), ROW(4,'2026-11-28',27.48,17.86,59), ROW(5,'2026-11-28',12.06,17.18,NULL), ROW(6,'2026-11-28',0.00,20.16,NULL), ROW(7,'2026-11-28',41.58,21.17,44), ROW(8,'2026-11-28',23.75,11.17,NULL), ROW(9,'2026-11-28',0.00,8.75,NULL),
  ROW(1,'2026-11-29',26.24,15.27,22), ROW(2,'2026-11-29',18.64,19.02,74), ROW(3,'2026-11-29',0.00,10.70,NULL), ROW(4,'2026-11-29',27.22,16.81,60), ROW(5,'2026-11-29',10.81,17.67,NULL), ROW(6,'2026-11-29',0.00,19.41,NULL), ROW(7,'2026-11-29',38.30,21.10,53), ROW(8,'2026-11-29',23.04,14.14,NULL), ROW(9,'2026-11-29',0.00,8.96,NULL),
  ROW(1,'2026-11-30',33.52,12.87,93), ROW(2,'2026-11-30',27.26,19.36,21), ROW(3,'2026-11-30',0.00,11.09,NULL), ROW(4,'2026-11-30',38.17,14.30,28), ROW(5,'2026-11-30',13.26,17.63,NULL), ROW(6,'2026-11-30',0.00,20.54,NULL), ROW(7,'2026-11-30',48.91,23.42,84), ROW(8,'2026-11-30',28.98,13.51,NULL), ROW(9,'2026-11-30',0.00,9.05,NULL),
  ROW(1,'2026-12-01',26.22,13.10,52), ROW(2,'2026-12-01',16.14,18.91,45), ROW(3,'2026-12-01',0.00,8.54,NULL), ROW(4,'2026-12-01',24.48,15.99,36), ROW(5,'2026-12-01',11.15,15.48,NULL), ROW(6,'2026-12-01',0.00,23.50,NULL), ROW(7,'2026-12-01',33.12,24.12,90), ROW(8,'2026-12-01',20.33,14.07,NULL), ROW(9,'2026-12-01',0.00,7.57,NULL),
  ROW(1,'2026-12-02',33.20,16.63,86), ROW(2,'2026-12-02',20.17,17.19,60), ROW(3,'2026-12-02',0.00,8.66,NULL), ROW(4,'2026-12-02',34.19,15.75,57), ROW(5,'2026-12-02',12.12,17.66,NULL), ROW(6,'2026-12-02',0.00,19.94,NULL), ROW(7,'2026-12-02',44.69,23.35,26), ROW(8,'2026-12-02',25.95,13.98,NULL), ROW(9,'2026-12-02',0.00,7.10,NULL),
  ROW(1,'2026-12-03',27.53,17.08,22), ROW(2,'2026-12-03',16.86,15.99,36), ROW(3,'2026-12-03',0.00,8.83,NULL), ROW(4,'2026-12-03',29.38,13.96,36), ROW(5,'2026-12-03',10.99,15.31,NULL), ROW(6,'2026-12-03',0.00,21.59,NULL), ROW(7,'2026-12-03',34.97,24.93,57), ROW(8,'2026-12-03',22.17,11.91,NULL), ROW(9,'2026-12-03',0.00,6.88,NULL),
  ROW(1,'2026-12-04',15.44,16.31,37), ROW(2,'2026-12-04',11.14,15.24,37), ROW(3,'2026-12-04',0.00,8.55,NULL), ROW(4,'2026-12-04',16.70,17.92,89), ROW(5,'2026-12-04',6.79,15.86,NULL), ROW(6,'2026-12-04',0.00,22.98,NULL), ROW(7,'2026-12-04',23.68,19.75,55), ROW(8,'2026-12-04',13.10,11.85,NULL), ROW(9,'2026-12-04',0.00,7.55,NULL),
  ROW(1,'2026-12-05',32.34,13.86,42), ROW(2,'2026-12-05',22.54,14.91,58), ROW(3,'2026-12-05',0.00,8.50,NULL), ROW(4,'2026-12-05',37.36,14.49,45), ROW(5,'2026-12-05',14.58,20.52,NULL), ROW(6,'2026-12-05',0.00,23.04,NULL), ROW(7,'2026-12-05',46.77,19.01,62), ROW(8,'2026-12-05',27.29,12.92,NULL), ROW(9,'2026-12-05',0.00,8.35,NULL),
  ROW(1,'2026-12-06',31.07,16.46,30), ROW(2,'2026-12-06',20.20,16.60,20), ROW(3,'2026-12-06',0.00,9.03,NULL), ROW(4,'2026-12-06',32.09,13.81,35), ROW(5,'2026-12-06',11.70,16.02,NULL), ROW(6,'2026-12-06',0.00,23.62,NULL), ROW(7,'2026-12-06',41.51,21.38,76), ROW(8,'2026-12-06',24.77,13.91,NULL), ROW(9,'2026-12-06',0.00,7.02,NULL),
  ROW(1,'2026-12-07',30.80,16.85,43), ROW(2,'2026-12-07',20.94,18.24,61), ROW(3,'2026-12-07',0.00,9.60,NULL), ROW(4,'2026-12-07',32.65,17.72,59), ROW(5,'2026-12-07',13.31,19.80,NULL), ROW(6,'2026-12-07',0.00,19.59,NULL), ROW(7,'2026-12-07',42.69,19.16,52), ROW(8,'2026-12-07',27.14,12.55,NULL), ROW(9,'2026-12-07',0.00,9.08,NULL),
  ROW(1,'2026-12-08',30.03,13.55,85), ROW(2,'2026-12-08',20.41,15.30,41), ROW(3,'2026-12-08',0.00,11.06,NULL), ROW(4,'2026-12-08',29.36,14.75,80), ROW(5,'2026-12-08',12.45,18.55,NULL), ROW(6,'2026-12-08',0.00,20.12,NULL), ROW(7,'2026-12-08',41.07,19.48,78), ROW(8,'2026-12-08',24.88,12.55,NULL), ROW(9,'2026-12-08',0.00,9.15,NULL),
  ROW(1,'2026-12-09',36.70,17.20,89), ROW(2,'2026-12-09',25.45,15.86,66), ROW(3,'2026-12-09',0.00,9.46,NULL), ROW(4,'2026-12-09',33.13,17.24,55), ROW(5,'2026-12-09',14.76,16.33,NULL), ROW(6,'2026-12-09',0.00,24.46,NULL), ROW(7,'2026-12-09',47.93,19.41,41), ROW(8,'2026-12-09',26.74,14.00,NULL), ROW(9,'2026-12-09',0.00,7.27,NULL),
  ROW(1,'2026-12-10',34.42,15.65,42), ROW(2,'2026-12-10',22.64,14.61,79), ROW(3,'2026-12-10',0.00,10.68,NULL), ROW(4,'2026-12-10',35.78,13.96,35), ROW(5,'2026-12-10',14.53,15.78,NULL), ROW(6,'2026-12-10',0.00,19.54,NULL), ROW(7,'2026-12-10',47.93,23.18,93), ROW(8,'2026-12-10',26.44,13.07,NULL), ROW(9,'2026-12-10',0.00,7.73,NULL),
  ROW(1,'2026-12-11',14.70,13.85,59), ROW(2,'2026-12-11',9.44,16.34,42), ROW(3,'2026-12-11',0.00,11.35,NULL), ROW(4,'2026-12-11',14.06,16.36,69), ROW(5,'2026-12-11',5.62,20.70,NULL), ROW(6,'2026-12-11',0.00,23.95,NULL), ROW(7,'2026-12-11',19.35,24.08,56), ROW(8,'2026-12-11',12.70,11.70,NULL), ROW(9,'2026-12-11',0.00,8.23,NULL),
  ROW(1,'2026-12-12',16.13,12.78,75), ROW(2,'2026-12-12',10.56,17.78,44), ROW(3,'2026-12-12',0.00,9.61,NULL), ROW(4,'2026-12-12',14.72,18.04,44), ROW(5,'2026-12-12',6.52,20.64,NULL), ROW(6,'2026-12-12',0.00,22.59,NULL), ROW(7,'2026-12-12',19.87,22.93,80), ROW(8,'2026-12-12',12.92,13.27,NULL), ROW(9,'2026-12-12',0.00,8.98,NULL),
  ROW(1,'2026-12-13',25.66,16.50,36), ROW(2,'2026-12-13',16.66,16.62,43), ROW(3,'2026-12-13',0.00,11.03,NULL), ROW(4,'2026-12-13',26.73,17.82,48), ROW(5,'2026-12-13',9.44,18.47,NULL), ROW(6,'2026-12-13',0.00,21.53,NULL), ROW(7,'2026-12-13',31.61,21.38,35), ROW(8,'2026-12-13',19.50,12.74,NULL), ROW(9,'2026-12-13',0.00,8.36,NULL),
  ROW(1,'2026-12-14',38.28,15.87,60), ROW(2,'2026-12-14',25.94,17.91,89), ROW(3,'2026-12-14',0.00,9.93,NULL), ROW(4,'2026-12-14',37.24,17.83,47), ROW(5,'2026-12-14',15.44,16.86,NULL), ROW(6,'2026-12-14',0.00,21.77,NULL), ROW(7,'2026-12-14',47.07,21.34,87), ROW(8,'2026-12-14',28.95,11.25,NULL), ROW(9,'2026-12-14',0.00,8.65,NULL),
  ROW(1,'2026-12-15',31.98,15.83,66), ROW(2,'2026-12-15',23.54,17.20,93), ROW(3,'2026-12-15',0.00,10.32,NULL), ROW(4,'2026-12-15',34.28,16.48,34), ROW(5,'2026-12-15',13.74,17.40,NULL), ROW(6,'2026-12-15',0.00,23.76,NULL), ROW(7,'2026-12-15',46.38,22.54,79), ROW(8,'2026-12-15',27.46,12.95,NULL), ROW(9,'2026-12-15',0.00,7.97,NULL),
  ROW(1,'2026-12-16',15.04,13.33,80), ROW(2,'2026-12-16',9.28,17.92,35), ROW(3,'2026-12-16',0.00,9.32,NULL), ROW(4,'2026-12-16',16.02,16.64,87), ROW(5,'2026-12-16',5.40,18.79,NULL), ROW(6,'2026-12-16',0.00,24.22,NULL), ROW(7,'2026-12-16',18.57,21.44,34), ROW(8,'2026-12-16',11.20,11.88,NULL), ROW(9,'2026-12-16',0.00,8.93,NULL),
  ROW(1,'2026-12-17',35.11,14.22,86), ROW(2,'2026-12-17',22.56,15.52,21), ROW(3,'2026-12-17',0.00,9.49,NULL), ROW(4,'2026-12-17',35.88,15.28,22), ROW(5,'2026-12-17',15.00,19.58,NULL), ROW(6,'2026-12-17',0.00,22.58,NULL), ROW(7,'2026-12-17',50.83,19.96,25), ROW(8,'2026-12-17',28.02,11.42,NULL), ROW(9,'2026-12-17',0.00,8.55,NULL),
  ROW(1,'2026-12-18',34.82,14.58,76), ROW(2,'2026-12-18',23.73,18.96,67), ROW(3,'2026-12-18',0.00,11.49,NULL), ROW(4,'2026-12-18',34.27,16.22,48), ROW(5,'2026-12-18',12.92,15.87,NULL), ROW(6,'2026-12-18',0.00,21.53,NULL), ROW(7,'2026-12-18',42.20,23.93,90), ROW(8,'2026-12-18',27.78,11.76,NULL), ROW(9,'2026-12-18',0.00,8.18,NULL)
) AS v (participant_id, day, generated_kwh, consumed_kwh, battery_soc_pct)
ORDER BY v.day, v.participant_id;

-- -----------------------------------------------------------------------------
-- 4. Listings (ids and values as in the mock). Statuses as stored:
--      1-5 open (2 is partly sold: 25 kWh offered, 10 left)   6 filled
--      7 cancelled                                            8 raw 'open' but
--      past expires_at, so its EFFECTIVE status is expired (derived, as in
--      the mock; nothing has materialised it yet).
-- -----------------------------------------------------------------------------
INSERT INTO energy_listings
  (id, seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status,
   expires_at, cancelled_at, created_at, updated_at) VALUES
  (1, 1, 40.000, 40.000, 8.50, 'open',      '2027-01-13 12:00:00.000', NULL,                      '2026-12-14 12:00:00.000', '2026-12-14 12:00:00.000'),
  (2, 1, 25.000, 10.000, 9.25, 'open',      '2027-01-15 12:00:00.000', NULL,                      '2026-12-16 12:00:00.000', '2026-12-18 14:40:30.250'),
  (3, 4, 60.000, 60.000, 8.00, 'open',      '2027-01-14 12:00:00.000', NULL,                      '2026-12-15 12:00:00.000', '2026-12-15 12:00:00.000'),
  (4, 7, 80.000, 80.000, 6.90, 'open',      '2027-01-17 12:00:00.000', NULL,                      '2026-12-18 12:00:00.000', '2026-12-18 12:00:00.000'),
  (5, 8, 35.000, 35.000, 9.90, 'open',      '2027-01-12 12:00:00.000', NULL,                      '2026-12-13 12:00:00.000', '2026-12-13 12:00:00.000'),
  (6, 7, 20.000,  0.000, 7.20, 'filled',    '2026-12-20 12:00:00.000', NULL,                      '2026-12-10 12:00:00.000', '2026-12-12 16:20:00.000'),
  (7, 4, 15.000, 15.000, 8.40, 'cancelled', '2026-12-20 12:00:00.000', '2026-12-12 15:30:00.000', '2026-12-11 12:00:00.000', '2026-12-12 15:30:00.000'),
  (8, 8, 25.000, 25.000, 8.80, 'open',      '2026-12-18 12:00:00.000', NULL,                      '2026-12-07 12:00:00.000', '2026-12-07 12:00:00.000');

-- -----------------------------------------------------------------------------
-- 5. Ledger: four completed trades that explain every sold quantity.
--    zone_id is the SELLER's zone (cross-zone trades allowed: row 1 is a
--    zone-2 buyer purchasing from a zone-3 seller).
--    total_amount = ROUND(quantity_kwh * unit_price, 2). Rows 3 and 4 show
--    rounding: 10.125 * 9.25 = 93.65625 -> 93.66; 4.875 * 9.25 = 45.09375 -> 45.09.
--    No reversal rows are seeded (reversal is a deferred feature).
-- -----------------------------------------------------------------------------
INSERT INTO energy_ledger
  (id, entry_type, listing_id, buyer_id, seller_id, zone_id,
   quantity_kwh, unit_price, total_amount, idempotency_key,
   reverses_ledger_id, reason, created_at) VALUES
  (1, 'P2P_TRADE', 6, 5, 7, 3, 12.000, 7.20, 86.40, 'seed-trade-0001', NULL, NULL, '2026-12-11 10:00:00.000'),
  (2, 'P2P_TRADE', 6, 9, 7, 3,  8.000, 7.20, 57.60, 'seed-trade-0002', NULL, NULL, '2026-12-12 16:20:00.000'),
  (3, 'P2P_TRADE', 2, 3, 1, 1, 10.125, 9.25, 93.66, 'seed-trade-0003', NULL, NULL, '2026-12-17 09:15:00.000'),
  (4, 'P2P_TRADE', 2, 6, 1, 1,  4.875, 9.25, 45.09, 'seed-trade-0004', NULL, NULL, '2026-12-18 14:40:30.250');

COMMIT;
