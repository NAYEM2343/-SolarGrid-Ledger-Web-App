-- =============================================================================
-- SolarGrid Ledger | database/programmable/02_functions_and_procedures.sql
-- MySQL 8.4 user-defined functions (UDFs) and atomic trade stored procedure.
-- Written for the exact schema in database/tables/01_create_tables.sql.
--
-- Note: The Node/Express backend executes atomic trades via parameterized SQL
-- in backend/src/repositories/mysql/mysqlTradeRepository.js. This stored
-- procedure mirrors the same ACID locking sequence as DBMS coursework evidence.
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

DELIMITER $$

-- -----------------------------------------------------------------------------
-- UDF 1: fn_participant_verified_surplus_kwh
-- Returns SUM(generated_kwh - consumed_kwh) across VERIFIED readings only.
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS fn_participant_verified_surplus_kwh $$
CREATE FUNCTION fn_participant_verified_surplus_kwh(p_participant_id INT UNSIGNED)
RETURNS DECIMAL(12,3)
READS SQL DATA
BEGIN
  DECLARE v_surplus DECIMAL(12,3) DEFAULT 0.000;

  SELECT COALESCE(SUM(generated_kwh - consumed_kwh), 0.000)
    INTO v_surplus
    FROM meter_readings
   WHERE participant_id = p_participant_id
     AND verification_status = 'verified';

  RETURN v_surplus;
END $$

-- -----------------------------------------------------------------------------
-- UDF 2: fn_effective_listing_status
-- Derives 'expired' when a listing is stored 'open' past its UTC expires_at.
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS fn_effective_listing_status $$
CREATE FUNCTION fn_effective_listing_status(
  p_status     VARCHAR(20),
  p_expires_at DATETIME(3)
)
RETURNS VARCHAR(20)
DETERMINISTIC
BEGIN
  IF p_status = 'open' AND p_expires_at <= UTC_TIMESTAMP(3) THEN
    RETURN 'expired';
  END IF;
  RETURN p_status;
END $$

-- -----------------------------------------------------------------------------
-- Stored Procedure: sp_execute_trade
-- Executes one P2P trade atomically with row-level FOR UPDATE locking,
-- sorted wallet lock ordering, server-side total calculation, and
-- idempotency-key protection via UNIQUE (buyer_id, idempotency_key).
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS sp_execute_trade $$
CREATE PROCEDURE sp_execute_trade(
  IN  p_listing_id      BIGINT UNSIGNED,
  IN  p_buyer_id        INT UNSIGNED,
  IN  p_quantity_kwh    DECIMAL(12,3),
  IN  p_idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin,
  OUT p_ledger_id       BIGINT UNSIGNED,
  OUT p_total_amount    DECIMAL(14,2)
)
BEGIN
  DECLARE v_seller_id       INT UNSIGNED;
  DECLARE v_seller_zone_id  INT UNSIGNED;
  DECLARE v_price_per_kwh   DECIMAL(10,2);
  DECLARE v_remaining_kwh   DECIMAL(12,3);
  DECLARE v_status          VARCHAR(20);
  DECLARE v_expires_at      DATETIME(3);
  DECLARE v_buyer_role      VARCHAR(20);
  DECLARE v_buyer_balance   DECIMAL(14,2);
  DECLARE v_new_remaining   DECIMAL(12,3);
  DECLARE v_new_status      VARCHAR(20);
  DECLARE v_lock_first      INT UNSIGNED;
  DECLARE v_lock_second     INT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_quantity_kwh IS NULL OR p_quantity_kwh <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Requested quantity must be positive.';
  END IF;

  START TRANSACTION;

  -- Lock listing and read seller's zone snapshot
  SELECT l.seller_id, s.zone_id, l.price_per_kwh, l.remaining_kwh, l.status, l.expires_at
    INTO v_seller_id, v_seller_zone_id, v_price_per_kwh, v_remaining_kwh, v_status, v_expires_at
    FROM energy_listings l
    INNER JOIN participants s ON s.id = l.seller_id
   WHERE l.id = p_listing_id
     FOR UPDATE;

  IF v_seller_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Listing not found.';
  END IF;
  IF v_status <> 'open' OR v_expires_at <= UTC_TIMESTAMP(3) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Listing is not open for trading.';
  END IF;
  IF v_seller_id = p_buyer_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Self-trading is not allowed.';
  END IF;
  IF p_quantity_kwh > v_remaining_kwh THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient energy remaining on listing.';
  END IF;

  -- Lock buyer and seller wallets in sorted ID order to avoid deadlocks
  SET v_lock_first  = LEAST(p_buyer_id, v_seller_id);
  SET v_lock_second = GREATEST(p_buyer_id, v_seller_id);

  SELECT id FROM participants WHERE id IN (v_lock_first, v_lock_second) ORDER BY id ASC FOR UPDATE;

  SELECT role, wallet_balance
    INTO v_buyer_role, v_buyer_balance
    FROM participants
   WHERE id = p_buyer_id;

  IF v_buyer_role IS NULL OR v_buyer_role = 'operator' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Buyer cannot execute trades.';
  END IF;

  SET p_total_amount = ROUND(p_quantity_kwh * v_price_per_kwh, 2);

  IF v_buyer_balance < p_total_amount THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient wallet balance.';
  END IF;

  SET v_new_remaining = v_remaining_kwh - p_quantity_kwh;
  SET v_new_status    = IF(v_new_remaining = 0, 'filled', 'open');

  UPDATE energy_listings
     SET remaining_kwh = v_new_remaining,
         status        = v_new_status,
         updated_at    = UTC_TIMESTAMP(3)
   WHERE id = p_listing_id
     AND status = 'open'
     AND remaining_kwh = v_remaining_kwh;

  UPDATE participants SET wallet_balance = wallet_balance - p_total_amount WHERE id = p_buyer_id;
  UPDATE participants SET wallet_balance = wallet_balance + p_total_amount WHERE id = v_seller_id;

  INSERT INTO energy_ledger (
    entry_type, listing_id, buyer_id, seller_id, zone_id,
    quantity_kwh, unit_price, total_amount, idempotency_key, created_at
  ) VALUES (
    'P2P_TRADE', p_listing_id, p_buyer_id, v_seller_id, v_seller_zone_id,
    p_quantity_kwh, v_price_per_kwh, p_total_amount, p_idempotency_key, UTC_TIMESTAMP(3)
  );

  SET p_ledger_id = LAST_INSERT_ID();

  COMMIT;
END $$

DELIMITER ;
