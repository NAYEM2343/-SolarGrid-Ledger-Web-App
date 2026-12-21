-- =============================================================================
-- SolarGrid Ledger | database/programmable/01_views.sql | MySQL 8.4
-- Creates three reusable SQL views built on the core five-table schema.
-- Safe to run after database/tables/01_create_tables.sql.
-- =============================================================================

USE solargrid_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- View 1: vw_zone_verified_energy_summary
-- Aggregates VERIFIED meter readings by zone BEFORE joining to microgrid_zones
-- to guarantee multi-participant zones never multiply energy totals.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_zone_verified_energy_summary AS
SELECT z.id AS zone_id,
       z.name AS zone_name,
       z.grid_status,
       z.capacity_kw,
       COALESCE(r.reading_count, 0) AS verified_reading_count,
       COALESCE(r.generated_kwh, 0.000) AS total_generated_kwh,
       COALESCE(r.consumed_kwh, 0.000) AS total_consumed_kwh,
       COALESCE(r.generated_kwh, 0.000) - COALESCE(r.consumed_kwh, 0.000) AS net_kwh,
       ROUND(COALESCE(r.generated_kwh, 0.000) * 0.45, 2) AS co2_offset_kg_estimate
FROM microgrid_zones z
LEFT JOIN (
  SELECT p.zone_id,
         COUNT(*) AS reading_count,
         SUM(m.generated_kwh) AS generated_kwh,
         SUM(m.consumed_kwh) AS consumed_kwh
  FROM meter_readings m
  INNER JOIN participants p ON p.id = m.participant_id
  WHERE m.verification_status = 'verified'
  GROUP BY p.zone_id
) r ON r.zone_id = z.id;

-- -----------------------------------------------------------------------------
-- View 2: vw_marketplace_active_listings
-- Projects listings with derived effective status ('open' past expires_at
-- becomes 'expired'), seller/zone labels, sold kWh, and remaining credit value.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_marketplace_active_listings AS
SELECT l.id AS listing_id,
       l.seller_id,
       p.full_name AS seller_name,
       p.role AS seller_role,
       z.id AS zone_id,
       z.name AS zone_name,
       l.quantity_kwh,
       l.remaining_kwh,
       l.quantity_kwh - l.remaining_kwh AS sold_kwh,
       l.price_per_kwh,
       ROUND(l.remaining_kwh * l.price_per_kwh, 2) AS remaining_value_credits,
       l.status AS stored_status,
       CASE
         WHEN l.status = 'open' AND l.expires_at <= UTC_TIMESTAMP(3) THEN 'expired'
         ELSE l.status
       END AS effective_status,
       l.expires_at,
       l.created_at,
       l.updated_at
FROM energy_listings l
INNER JOIN participants p ON p.id = l.seller_id
INNER JOIN microgrid_zones z ON z.id = p.zone_id;

-- -----------------------------------------------------------------------------
-- View 3: vw_energy_ledger_enriched
-- Projects the append-only energy ledger with participant/zone names and
-- derived effective status ('completed', 'reversed', or 'reversal').
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_energy_ledger_enriched AS
SELECT e.id AS ledger_id,
       e.entry_type,
       e.listing_id,
       e.buyer_id,
       b.full_name AS buyer_name,
       e.seller_id,
       s.full_name AS seller_name,
       e.zone_id,
       z.name AS seller_zone_name,
       e.quantity_kwh,
       e.unit_price,
       e.total_amount,
       e.idempotency_key,
       e.reverses_ledger_id,
       e.reason,
       CASE
         WHEN e.entry_type = 'REVERSAL' THEN 'reversal'
         WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
           THEN 'reversed'
         ELSE 'completed'
       END AS effective_status,
       e.created_at
FROM energy_ledger e
INNER JOIN participants b ON b.id = e.buyer_id
INNER JOIN participants s ON s.id = e.seller_id
INNER JOIN microgrid_zones z ON z.id = e.zone_id;
