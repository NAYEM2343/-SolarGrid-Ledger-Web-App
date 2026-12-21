-- =============================================================================
-- SolarGrid Ledger | 02_constraint_negative_tests.sql | MySQL 8.4
-- Proves that the constraints really fire: each numbered test tries to insert
-- or change something that MUST be rejected and states the expected MySQL
-- error number. Two tests are positive controls that MUST succeed (marked OK).
--
-- RUN ON A SCRATCH DATABASE, not on your working data. Everything happens
-- inside one transaction that ends in ROLLBACK, so no row is kept, but InnoDB
-- AUTO_INCREMENT counters are not rolled back (harmless id gaps).
--
-- This script is meant to be run with --force so the client continues after
-- each expected error. Build the scratch database first (docs/DATABASE_SCHEMA.md,
-- section 8): scripts 01, 02 (triggers) and the seed, using the name
-- solargrid_ledger_test.
--
--   mysql -u <user> -p --force -n solargrid_ledger_test < database/queries/02_constraint_negative_tests.sql
--
-- Expected error numbers:
--   3819 check constraint violated   1062 duplicate key       1452 FK parent missing
--   1451 FK row still referenced     1644 ledger trigger      1265 invalid ENUM value
-- Seed rows used: zones 1-3, participants 1-10, listings 1-8, ledger 1-4.
-- =============================================================================

USE solargrid_ledger_test;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

START TRANSACTION;

-- ---- microgrid_zones --------------------------------------------------------
SELECT 'N01 expect 3819: zone capacity must be > 0' AS test;
INSERT INTO microgrid_zones (id, name, capacity_kw) VALUES (901, 'Neg Zone A', 0);

SELECT 'N02 expect 1062: zone name must be unique' AS test;
INSERT INTO microgrid_zones (id, name, capacity_kw) VALUES (902, 'Riverside Cluster', 10);

-- ---- participants -----------------------------------------------------------
SELECT 'N03 expect 1452: participant needs an existing zone' AS test;
INSERT INTO participants (id, zone_id, full_name, email, role) VALUES (901, 999, 'Neg P', 'neg.p1@example.test', 'consumer');

SELECT 'N04 expect 1062: e-mail unique, case-insensitive' AS test;
INSERT INTO participants (id, zone_id, full_name, email, role) VALUES (902, 1, 'Neg P', 'AMINA.RAHMAN@EXAMPLE.TEST', 'consumer');

SELECT 'N05 expect 3819: wallet cannot be negative' AS test;
UPDATE participants SET wallet_balance = -0.01 WHERE id = 3;

SELECT 'N06 expect 3819: operators hold no credits' AS test;
INSERT INTO participants (id, zone_id, full_name, email, role, opening_balance, wallet_balance)
VALUES (903, 1, 'Neg Op', 'neg.op@example.test', 'operator', 5.00, 5.00);

SELECT 'N07 expect 1265: role must be a valid ENUM value' AS test;
INSERT INTO participants (id, zone_id, full_name, email, role) VALUES (904, 1, 'Neg P', 'neg.p4@example.test', 'admin');

-- ---- meter_readings ---------------------------------------------------------
SELECT 'N08 expect 3819: generated kWh cannot be negative' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh)
VALUES (1, '2026-12-19 18:00:00.000', -1.000, 1.000);

SELECT 'N09 expect 1062: one reading per participant and instant' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh)
VALUES (1, '2026-11-21 18:00:00.000', 1.000, 1.000);

SELECT 'N10 expect 3819: generated kWh above the 10000 kWh sanity bound' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh)
VALUES (1, '2026-12-19 18:00:00.000', 10000.001, 0);

SELECT 'N11 expect 3819: verified reading needs verifier and time' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh, verification_status)
VALUES (1, '2026-12-19 18:00:00.000', 1, 1, 'verified');

SELECT 'N12 expect 3819: unverified reading cannot carry a verifier' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh, verified_by, verified_at)
VALUES (1, '2026-12-19 18:00:00.000', 1, 1, 10, '2026-12-20 08:00:00.000');

SELECT 'N13 expect 3819: battery state of charge is 0..100 percent' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh, battery_soc_pct)
VALUES (1, '2026-12-19 18:00:00.000', 1, 1, 100.01);

SELECT 'N14 expect 1452: reading needs an existing participant' AS test;
INSERT INTO meter_readings (participant_id, recorded_at, generated_kwh, consumed_kwh)
VALUES (999, '2026-12-19 18:00:00.000', 1, 1);

-- ---- energy_listings --------------------------------------------------------
SELECT 'N15 expect 3819: remaining cannot exceed quantity' AS test;
INSERT INTO energy_listings (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, expires_at)
VALUES (1, 10.000, 10.001, 5.00, '2027-01-01 00:00:00.000');

SELECT 'N16 expect 3819: an open listing must have stock left' AS test;
INSERT INTO energy_listings (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status, expires_at)
VALUES (1, 10.000, 0.000, 5.00, 'open', '2027-01-01 00:00:00.000');

SELECT 'N17 expect 3819: a filled listing must have zero remaining' AS test;
UPDATE energy_listings SET status = 'filled' WHERE id = 1;

SELECT 'N18 expect 3819: cancelled status needs cancelled_at' AS test;
UPDATE energy_listings SET status = 'cancelled' WHERE id = 1;

SELECT 'N19 expect 3819: price must be at least 0.01 credits/kWh' AS test;
INSERT INTO energy_listings (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, expires_at)
VALUES (1, 10.000, 10.000, 0.00, '2027-01-01 00:00:00.000');

SELECT 'N20 expect 3819: expiry must be after creation' AS test;
INSERT INTO energy_listings (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, expires_at, created_at)
VALUES (1, 10.000, 10.000, 5.00, '2026-12-01 00:00:00.000', '2026-12-02 00:00:00.000');

SELECT 'N21 expect 1452: listing needs an existing seller' AS test;
INSERT INTO energy_listings (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, expires_at)
VALUES (999, 10.000, 10.000, 5.00, '2027-01-01 00:00:00.000');

-- ---- energy_ledger ----------------------------------------------------------
SELECT 'N22 expect 3819: buyer and seller must differ' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key)
VALUES ('P2P_TRADE', 2, 1, 1, 1, 1.000, 9.25, 9.25, 'neg-self-0001');

SELECT 'N23 expect 3819: total must equal ROUND(quantity x price, 2) (93.65 is wrong, 93.66 is right)' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key)
VALUES ('P2P_TRADE', 2, 3, 1, 1, 10.125, 9.25, 93.65, 'neg-total-0001');

SELECT 'N24 expect 1062: same buyer cannot reuse an idempotency key' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key)
VALUES ('P2P_TRADE', 2, 3, 1, 1, 1.000, 9.25, 9.25, 'seed-trade-0003');

SELECT 'N25 expect 3819: a trade requires an idempotency key' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount)
VALUES ('P2P_TRADE', 2, 3, 1, 1, 1.000, 9.25, 9.25);

SELECT 'N26 expect 3819: idempotency key must be 8-128 chars of A-Z a-z 0-9 _ -' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key)
VALUES ('P2P_TRADE', 2, 3, 1, 1, 1.000, 9.25, 9.25, 'short');

SELECT 'N27 expect 3819: a reversal must reference the trade it reverses' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, reason)
VALUES ('REVERSAL', 6, 5, 7, 3, 12.000, 7.20, 86.40, 'test');

SELECT 'N28 expect 3819: a trade cannot carry reverses_ledger_id' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key, reverses_ledger_id)
VALUES ('P2P_TRADE', 6, 5, 7, 3, 12.000, 7.20, 86.40, 'neg-link-0001', 1);

SELECT 'N29 expect OK (positive control): a well-formed reversal of trade 1 is accepted' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, reverses_ledger_id, reason)
VALUES ('REVERSAL', 6, 5, 7, 3, 12.000, 7.20, 86.40, 1, 'test reversal');

SELECT 'N30 expect 1062: a trade can be reversed only once' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, reverses_ledger_id, reason)
VALUES ('REVERSAL', 6, 5, 7, 3, 12.000, 7.20, 86.40, 1, 'second reversal');

SELECT 'N31 expect OK (positive control): idempotency keys are case-sensitive' AS test;
INSERT INTO energy_ledger (entry_type, listing_id, buyer_id, seller_id, zone_id, quantity_kwh, unit_price, total_amount, idempotency_key)
VALUES ('P2P_TRADE', 2, 3, 1, 1, 1.000, 9.25, 9.25, 'SEED-TRADE-0003');

SELECT 'N32 expect 1644: ledger rows cannot be updated' AS test;
UPDATE energy_ledger SET total_amount = 1.00 WHERE id = 1;

SELECT 'N33 expect 1644: ledger rows cannot be deleted' AS test;
DELETE FROM energy_ledger WHERE id = 1;

-- ---- deletion protection (no cascade) ---------------------------------------
SELECT 'N34 expect 1451: a participant with ledger history cannot be deleted' AS test;
DELETE FROM participants WHERE id = 7;

SELECT 'N35 expect 1451: a listing with ledger trades cannot be deleted' AS test;
DELETE FROM energy_listings WHERE id = 6;

SELECT 'N36 expect 1451: a zone with participants cannot be deleted' AS test;
DELETE FROM microgrid_zones WHERE id = 1;

ROLLBACK;

SELECT 'DONE: transaction rolled back. Ledger rows after rollback (expect 4):' AS info,
       (SELECT COUNT(*) FROM energy_ledger) AS ledger_rows;
