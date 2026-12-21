import { createHash } from 'node:crypto';
import { BASIS, LISTING_STATUSES, TRADE_STATUSES, UNITS } from './reporting.constants.js';
import { formatIsoDate, listBuckets, periodLabel } from './reporting.dates.js';
import { forbiddenError, notFoundError } from './reporting.errors.js';

const POSITIVE_INT = /^[1-9]\d{0,9}$/;

const toMysqlDatetime = (ms) => new Date(ms).toISOString().replace('T', ' ').replace('Z', '');

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const roundKwh = (v) => Math.round(toNum(v) * 1000) / 1000;
const roundMoney = (v) => Math.round(toNum(v) * 100) / 100;
const roundPrice = (v) => Math.round(toNum(v) * 10000) / 10000;

/**
 * Returns the UTC period-start SQL expression (`YYYY-MM-DD`) matching reporting.dates.js.
 * Connections run with session time_zone = '+00:00'.
 * `WEEKDAY(d)` maps Monday=0 .. Sunday=6, matching JS `(getUTCDay() + 6) % 7`.
 */
function bucketSql(column, groupBy) {
  if (groupBy === 'day') return `DATE_FORMAT(${column}, '%Y-%m-%d')`;
  if (groupBy === 'week') return `DATE_FORMAT(DATE_SUB(DATE(${column}), INTERVAL WEEKDAY(${column}) DAY), '%Y-%m-%d')`;
  if (groupBy === 'month') return `DATE_FORMAT(${column}, '%Y-%m-01')`;
  throw new Error(`Unsupported groupBy: ${groupBy}`);
}

const normalizePeriodKey = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

/**
 * SQL-backed analytics reporting service for MySQL 8.4 (`DATA_SOURCE=mysql`).
 * Pushes all filtering, date bucketing, GROUP BY, SUM, COUNT, AVG, and JOIN work
 * into MySQL — never loading raw fact tables into Node.js memory.
 *
 * Pre-aggregates each fact table (`meter_readings`, `energy_listings`, `energy_ledger` /
 * `vw_energy_ledger_enriched`) in its own derived table before joining so multi-table
 * totals can never be multiplied.
 */
export function createMysqlReportingSource({
  pool,
  now = () => new Date(),
  aliasSalt = process.env.REPORTING_ALIAS_SALT ?? 'solargrid-demo',
}) {
  const isDemo = false;

  const alias = (id) =>
    `P-${createHash('sha256').update(`${aliasSalt}:${id}`).digest('hex').slice(0, 6).toUpperCase()}`;

  const meta = (q, basis, extra = {}) => ({
    demoData: isDemo,
    demoLabel: null,
    from: q.from,
    to: q.to,
    groupBy: q.groupBy,
    zoneId: q.zoneId,
    timezone: 'UTC',
    units: UNITS,
    basis,
    generatedAt: now().toISOString(),
    ...extra,
  });

  async function assertZoneExists(q) {
    if (!q.zoneId) return null;
    if (!POSITIVE_INT.test(String(q.zoneId))) {
      throw notFoundError('Zone not found.');
    }
    const zoneIdNum = Number(q.zoneId);
    const [rows] = await pool.query('SELECT id FROM microgrid_zones WHERE id = ? LIMIT 1', [zoneIdNum]);
    if (!rows || rows.length === 0) {
      throw notFoundError('Zone not found.');
    }
    return zoneIdNum;
  }

  return {
    alias,
    isDemo,

    async getEnergy(q) {
      const zoneId = await assertZoneExists(q);
      const fromSql = toMysqlDatetime(q.fromMs);
      const toSql = toMysqlDatetime(q.toExclusiveMs);
      const periodExpr = bucketSql('m.recorded_at', q.groupBy);

      const params = [fromSql, toSql];
      let zoneClause = '';
      if (zoneId !== null) {
        zoneClause = 'AND p.zone_id = ?';
        params.push(zoneId);
      }

      const [rows] = await pool.query(
        `SELECT ${periodExpr} AS period_start,
                COUNT(*) AS reading_count,
                COALESCE(SUM(m.generated_kwh), 0) AS generated_kwh,
                COALESCE(SUM(m.consumed_kwh), 0) AS consumed_kwh
           FROM meter_readings m
           INNER JOIN participants p ON p.id = m.participant_id
          WHERE m.verification_status = 'verified'
            AND m.recorded_at >= ?
            AND m.recorded_at < ?
            ${zoneClause}
          GROUP BY period_start
          ORDER BY period_start ASC`,
        params,
      );

      const byPeriod = new Map(rows.map((r) => [normalizePeriodKey(r.period_start), r]));
      const buckets = listBuckets(q.fromMs, q.toExclusiveMs, q.groupBy);

      let totalGen = 0;
      let totalCon = 0;
      let totalCount = 0;

      const periods = buckets.map((startMs) => {
        const key = formatIsoDate(startMs);
        const row = byPeriod.get(key);
        const generatedKwh = row ? roundKwh(row.generated_kwh) : 0;
        const consumedKwh = row ? roundKwh(row.consumed_kwh) : 0;
        const readingCount = row ? Math.trunc(toNum(row.reading_count)) : 0;
        totalGen += generatedKwh;
        totalCon += consumedKwh;
        totalCount += readingCount;
        return {
          periodStart: key,
          periodLabel: periodLabel(startMs, q.groupBy),
          generatedKwh,
          consumedKwh,
          surplusKwh: roundKwh(generatedKwh - consumedKwh),
          readingCount,
        };
      });

      totalGen = roundKwh(totalGen);
      totalCon = roundKwh(totalCon);

      return {
        data: {
          periods,
          totals: {
            generatedKwh: totalGen,
            consumedKwh: totalCon,
            surplusKwh: roundKwh(totalGen - totalCon),
            readingCount: totalCount,
          },
        },
        meta: meta(q, BASIS.energy),
      };
    },

    async getTrades(q) {
      const zoneId = await assertZoneExists(q);
      const fromSql = toMysqlDatetime(q.fromMs);
      const toSql = toMysqlDatetime(q.toExclusiveMs);
      const periodExpr = bucketSql('e.created_at', q.groupBy);

      const params = [fromSql, toSql];
      let zoneClause = '';
      if (zoneId !== null) {
        zoneClause = 'AND e.zone_id = ?';
        params.push(zoneId);
      }

      const [rows] = await pool.query(
        `SELECT ${periodExpr} AS period_start,
                COUNT(*) AS trade_count,
                COALESCE(SUM(e.quantity_kwh), 0) AS traded_kwh,
                COALESCE(SUM(e.total_amount), 0) AS settlement_amount,
                AVG(e.unit_price) AS avg_unit_price
           FROM vw_energy_ledger_enriched e
          WHERE e.effective_status = 'completed'
            AND e.created_at >= ?
            AND e.created_at < ?
            ${zoneClause}
          GROUP BY period_start
          ORDER BY period_start ASC`,
        params,
      );

      const byPeriod = new Map(rows.map((r) => [normalizePeriodKey(r.period_start), r]));
      const buckets = listBuckets(q.fromMs, q.toExclusiveMs, q.groupBy);

      let totalKwh = 0;
      let totalAmt = 0;
      let totalCount = 0;

      const periods = buckets.map((startMs) => {
        const key = formatIsoDate(startMs);
        const row = byPeriod.get(key);
        const tradedKwh = row ? roundKwh(row.traded_kwh) : 0;
        const settlementAmount = row ? roundMoney(row.settlement_amount) : 0;
        const tradeCount = row ? Math.trunc(toNum(row.trade_count)) : 0;
        totalKwh += tradedKwh;
        totalAmt += settlementAmount;
        totalCount += tradeCount;
        return {
          periodStart: key,
          periodLabel: periodLabel(startMs, q.groupBy),
          tradedKwh,
          settlementAmount,
          tradeCount,
          averagePricePerKwh: tradedKwh > 0 ? roundPrice(settlementAmount / tradedKwh) : null,
        };
      });

      totalKwh = roundKwh(totalKwh);
      totalAmt = roundMoney(totalAmt);

      return {
        data: {
          periods,
          totals: {
            tradedKwh: totalKwh,
            settlementAmount: totalAmt,
            tradeCount: totalCount,
            averagePricePerKwh: totalKwh > 0 ? roundPrice(totalAmt / totalKwh) : null,
          },
        },
        meta: meta(q, BASIS.trades),
      };
    },

    async getActivity(q) {
      const zoneId = await assertZoneExists(q);
      const fromSql = toMysqlDatetime(q.fromMs);
      const toSql = toMysqlDatetime(q.toExclusiveMs);
      const periodExpr = bucketSql('l.created_at', q.groupBy);

      const listingParams = [fromSql, toSql];
      let listingZoneClause = '';
      const tradeParams = [fromSql, toSql];
      let tradeZoneClause = '';

      if (zoneId !== null) {
        listingZoneClause = 'AND p.zone_id = ?';
        listingParams.push(zoneId);
        tradeZoneClause = 'AND orig.zone_id = ?';
        tradeParams.push(zoneId);
      }

      const [[listingPeriodRows], [listingStatusRows], [tradeStatusRows]] = await Promise.all([
        pool.query(
          `SELECT ${periodExpr} AS period_start,
                  COUNT(*) AS listings_created,
                  COALESCE(SUM(l.quantity_kwh), 0) AS offered_kwh
             FROM energy_listings l
             INNER JOIN participants p ON p.id = l.seller_id
            WHERE l.created_at >= ?
              AND l.created_at < ?
              ${listingZoneClause}
            GROUP BY period_start
            ORDER BY period_start ASC`,
          listingParams,
        ),
        pool.query(
          `SELECT fn_effective_listing_status(l.status, l.expires_at) AS effective_status,
                  COUNT(*) AS listing_count,
                  COALESCE(SUM(l.quantity_kwh), 0) AS offered_kwh,
                  COALESCE(SUM(l.remaining_kwh), 0) AS remaining_kwh
             FROM energy_listings l
             INNER JOIN participants p ON p.id = l.seller_id
            WHERE l.created_at >= ?
              AND l.created_at < ?
              ${listingZoneClause}
            GROUP BY effective_status`,
          listingParams,
        ),
        pool.query(
          `SELECT CASE
                    WHEN orig.entry_type = 'REVERSAL' THEN 'reversal'
                    WHEN rev.id IS NOT NULL THEN 'reversed'
                    ELSE 'completed'
                  END AS effective_status,
                  COUNT(*) AS trade_count,
                  COALESCE(SUM(orig.quantity_kwh), 0) AS energy_kwh,
                  COALESCE(SUM(orig.total_amount), 0) AS settlement_amount
             FROM energy_ledger orig
             LEFT JOIN energy_ledger rev ON rev.reverses_ledger_id = orig.id
            WHERE orig.created_at >= ?
              AND orig.created_at < ?
              ${tradeZoneClause}
            GROUP BY effective_status`,
          tradeParams,
        ),
      ]);

      const byPeriod = new Map(listingPeriodRows.map((r) => [normalizePeriodKey(r.period_start), r]));
      const buckets = listBuckets(q.fromMs, q.toExclusiveMs, q.groupBy);

      let totalListings = 0;
      let totalOffered = 0;
      const listingPeriods = buckets.map((startMs) => {
        const key = formatIsoDate(startMs);
        const row = byPeriod.get(key);
        const listingsCreated = row ? Math.trunc(toNum(row.listings_created)) : 0;
        const offeredKwh = row ? roundKwh(row.offered_kwh) : 0;
        totalListings += listingsCreated;
        totalOffered += offeredKwh;
        return {
          periodStart: key,
          periodLabel: periodLabel(startMs, q.groupBy),
          listingsCreated,
          offeredKwh,
        };
      });

      const listingStatusMap = new Map(
        LISTING_STATUSES.map((s) => [s, { status: s, listingCount: 0, offeredKwh: 0, remainingKwh: 0 }]),
      );
      for (const row of listingStatusRows) {
        const status = String(row.effective_status ?? 'unknown');
        listingStatusMap.set(status, {
          status,
          listingCount: Math.trunc(toNum(row.listing_count)),
          offeredKwh: roundKwh(row.offered_kwh),
          remainingKwh: roundKwh(row.remaining_kwh),
        });
      }

      const tradeStatusMap = new Map(
        TRADE_STATUSES.map((s) => [s, { status: s, tradeCount: 0, energyKwh: 0, settlementAmount: 0 }]),
      );
      let totalTrades = 0;
      for (const row of tradeStatusRows) {
        const status = String(row.effective_status ?? 'unknown');
        const tradeCount = Math.trunc(toNum(row.trade_count));
        totalTrades += tradeCount;
        tradeStatusMap.set(status, {
          status,
          tradeCount,
          energyKwh: roundKwh(row.energy_kwh),
          settlementAmount: roundMoney(row.settlement_amount),
        });
      }

      return {
        data: {
          listingPeriods,
          listingStatusSummary: [...listingStatusMap.values()],
          tradeStatusSummary: [...tradeStatusMap.values()],
          totals: {
            listingsCreated: totalListings,
            offeredKwh: roundKwh(totalOffered),
            tradesRecorded: totalTrades,
          },
        },
        meta: meta(q, BASIS.activity),
      };
    },

    async getZoneComparison(q) {
      const fromSql = toMysqlDatetime(q.fromMs);
      const toSql = toMysqlDatetime(q.toExclusiveMs);

      const [rows] = await pool.query(
        `SELECT z.id AS zone_id,
                COALESCE(vz.zone_name, z.name) AS zone_name,
                COALESCE(r.generated_kwh, 0) AS generated_kwh,
                COALESCE(r.consumed_kwh, 0) AS consumed_kwh,
                COALESCE(t.traded_kwh, 0) AS traded_kwh,
                COALESCE(t.trade_count, 0) AS trade_count,
                COALESCE(t.settlement_amount, 0) AS settlement_amount,
                COALESCE(l.listings_created, 0) AS listings_created,
                COALESCE(l.offered_kwh, 0) AS offered_kwh
           FROM microgrid_zones z
           LEFT JOIN vw_zone_verified_energy_summary vz
             ON vz.zone_id = z.id
           LEFT JOIN (
             SELECT p.zone_id,
                    SUM(m.generated_kwh) AS generated_kwh,
                    SUM(m.consumed_kwh) AS consumed_kwh
               FROM meter_readings m
               INNER JOIN participants p ON p.id = m.participant_id
              WHERE m.verification_status = 'verified'
                AND m.recorded_at >= ?
                AND m.recorded_at < ?
              GROUP BY p.zone_id
           ) r ON r.zone_id = z.id
           LEFT JOIN (
             SELECT e.zone_id,
                    COUNT(*) AS trade_count,
                    SUM(e.quantity_kwh) AS traded_kwh,
                    SUM(e.total_amount) AS settlement_amount
               FROM vw_energy_ledger_enriched e
              WHERE e.effective_status = 'completed'
                AND e.created_at >= ?
                AND e.created_at < ?
              GROUP BY e.zone_id
           ) t ON t.zone_id = z.id
           LEFT JOIN (
             SELECT p.zone_id,
                    COUNT(*) AS listings_created,
                    SUM(el.quantity_kwh) AS offered_kwh
               FROM energy_listings el
               INNER JOIN participants p ON p.id = el.seller_id
              WHERE el.created_at >= ?
                AND el.created_at < ?
              GROUP BY p.zone_id
           ) l ON l.zone_id = z.id
          ORDER BY generated_kwh DESC, CAST(z.id AS CHAR) ASC`,
        [fromSql, toSql, fromSql, toSql, fromSql, toSql],
      );

      let totalGen = 0;
      let totalCon = 0;
      let totalTraded = 0;
      let totalTrades = 0;
      let totalAmt = 0;
      let totalListings = 0;

      const zones = rows.map((row) => {
        const generatedKwh = roundKwh(row.generated_kwh);
        const consumedKwh = roundKwh(row.consumed_kwh);
        const tradedKwh = roundKwh(row.traded_kwh);
        const tradeCount = Math.trunc(toNum(row.trade_count));
        const settlementAmount = roundMoney(row.settlement_amount);
        const listingsCreated = Math.trunc(toNum(row.listings_created));
        const offeredKwh = roundKwh(row.offered_kwh);

        totalGen += generatedKwh;
        totalCon += consumedKwh;
        totalTraded += tradedKwh;
        totalTrades += tradeCount;
        totalAmt += settlementAmount;
        totalListings += listingsCreated;

        return {
          zoneId: Number(row.zone_id),
          zoneName: row.zone_name ?? 'Unknown zone',
          generatedKwh,
          consumedKwh,
          surplusKwh: roundKwh(generatedKwh - consumedKwh),
          tradedKwh,
          tradeCount,
          settlementAmount,
          listingsCreated,
          offeredKwh,
        };
      });

      const scoped = { ...q, zoneId: null };
      totalGen = roundKwh(totalGen);
      totalCon = roundKwh(totalCon);

      return {
        data: {
          zones,
          totals: {
            generatedKwh: totalGen,
            consumedKwh: totalCon,
            surplusKwh: roundKwh(totalGen - totalCon),
            tradedKwh: roundKwh(totalTraded),
            tradeCount: totalTrades,
            settlementAmount: roundMoney(totalAmt),
            listingsCreated: totalListings,
          },
        },
        meta: meta(scoped, BASIS.zones, { groupBy: null }),
      };
    },

    async getParticipantSummary(q, viewer) {
      if (!viewer || !['operator', 'participant'].includes(viewer.role)) {
        throw forbiddenError('You are not permitted to view participant summaries.');
      }
      if (viewer.role === 'participant' && !viewer.participantId) {
        throw forbiddenError('A participant identity is required to view participant summaries.');
      }

      const zoneId = await assertZoneExists(q);
      const fromSql = toMysqlDatetime(q.fromMs);
      const toSql = toMysqlDatetime(q.toExclusiveMs);

      const zoneReadingClause = zoneId !== null ? 'AND p2.zone_id = ?' : '';
      const zoneListingClause = zoneId !== null ? 'AND p2.zone_id = ?' : '';
      const zoneLedgerClause = zoneId !== null ? 'AND e.zone_id = ?' : '';

      const params = [
        fromSql,
        toSql,
        ...(zoneId !== null ? [zoneId] : []),
        fromSql,
        toSql,
        ...(zoneId !== null ? [zoneId] : []),
        fromSql,
        toSql,
        ...(zoneId !== null ? [zoneId] : []),
        fromSql,
        toSql,
        ...(zoneId !== null ? [zoneId] : []),
      ];

      let viewerClause = '';
      let limitClause = '';
      if (viewer.role === 'participant') {
        viewerClause = 'AND p.id = ?';
        params.push(Number(viewer.participantId));
      } else {
        limitClause = 'LIMIT ?';
        params.push(q.limit + 1);
      }

      // Never selects name, email, or wallet_balance — PII stays inside MySQL.
      const [rows] = await pool.query(
        `SELECT p.id AS participant_id,
                COALESCE(r.generated_kwh, 0) AS generated_kwh,
                COALESCE(r.consumed_kwh, 0) AS consumed_kwh,
                COALESCE(ts.sold_kwh, 0) AS sold_kwh,
                COALESCE(tb.bought_kwh, 0) AS bought_kwh,
                COALESCE(ts.sell_count, 0) + COALESCE(tb.buy_count, 0) AS completed_trades,
                COALESCE(l.listings_created, 0) AS listings_created
           FROM participants p
           LEFT JOIN (
             SELECT m.participant_id,
                    SUM(m.generated_kwh) AS generated_kwh,
                    SUM(m.consumed_kwh) AS consumed_kwh
               FROM meter_readings m
               INNER JOIN participants p2 ON p2.id = m.participant_id
              WHERE m.verification_status = 'verified'
                AND m.recorded_at >= ?
                AND m.recorded_at < ?
                ${zoneReadingClause}
              GROUP BY m.participant_id
           ) r ON r.participant_id = p.id
           LEFT JOIN (
             SELECT el.seller_id,
                    COUNT(*) AS listings_created
               FROM energy_listings el
               INNER JOIN participants p2 ON p2.id = el.seller_id
              WHERE el.created_at >= ?
                AND el.created_at < ?
                ${zoneListingClause}
              GROUP BY el.seller_id
           ) l ON l.seller_id = p.id
           LEFT JOIN (
             SELECT e.seller_id,
                    COUNT(*) AS sell_count,
                    SUM(e.quantity_kwh) AS sold_kwh
               FROM vw_energy_ledger_enriched e
              WHERE e.effective_status = 'completed'
                AND e.created_at >= ?
                AND e.created_at < ?
                ${zoneLedgerClause}
              GROUP BY e.seller_id
           ) ts ON ts.seller_id = p.id
           LEFT JOIN (
             SELECT e.buyer_id,
                    COUNT(*) AS buy_count,
                    SUM(e.quantity_kwh) AS bought_kwh
               FROM vw_energy_ledger_enriched e
              WHERE e.effective_status = 'completed'
                AND e.created_at >= ?
                AND e.created_at < ?
                ${zoneLedgerClause}
              GROUP BY e.buyer_id
           ) tb ON tb.buyer_id = p.id
          WHERE (
            r.participant_id IS NOT NULL
            OR l.seller_id IS NOT NULL
            OR ts.seller_id IS NOT NULL
            OR tb.buyer_id IS NOT NULL
          )
          ${viewerClause}
          ORDER BY generated_kwh DESC, CAST(p.id AS CHAR) ASC
          ${limitClause}`,
        params,
      );

      let truncated = false;
      let selected = rows;
      if (viewer.role === 'operator' && rows.length > q.limit) {
        truncated = true;
        selected = rows.slice(0, q.limit);
      }

      const participants = selected.map((row) => {
        const generatedKwh = roundKwh(row.generated_kwh);
        const consumedKwh = roundKwh(row.consumed_kwh);
        return {
          participantRef: alias(row.participant_id),
          generatedKwh,
          consumedKwh,
          surplusKwh: roundKwh(generatedKwh - consumedKwh),
          soldKwh: roundKwh(row.sold_kwh),
          boughtKwh: roundKwh(row.bought_kwh),
          completedTrades: Math.trunc(toNum(row.completed_trades)),
          listingsCreated: Math.trunc(toNum(row.listings_created)),
        };
      });

      return {
        data: { participants },
        meta: meta(q, BASIS.participants, {
          groupBy: null,
          scope: viewer.role === 'participant' ? 'self-only' : 'all-participants-aliased',
          truncated,
        }),
      };
    },
  };
}
