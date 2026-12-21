import { subtractKwh } from '../../shared/energy.js';
import { valueOf } from '../../shared/money.js';

const toIsoUtc = (value) => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const str = String(value);
  if (str.endsWith('Z')) return str;
  const iso = str.replace(' ', 'T') + 'Z';
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? str : parsed.toISOString();
};

const toMysqlDatetime = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp: ${value}`);
  return d.toISOString().replace('T', ' ').replace('Z', '');
};

const mapListingView = (row) => {
  const quantityKwh = Number(row.quantity_kwh);
  const remainingKwh = Number(row.remaining_kwh);
  const pricePerKwh = Number(row.price_per_kwh);
  return {
    id: Number(row.id),
    seller: {
      id: Number(row.seller_id),
      name: row.seller_name,
      role: row.seller_role,
    },
    zone: {
      id: Number(row.zone_id),
      name: row.zone_name,
    },
    quantityKwh,
    remainingKwh,
    soldKwh: subtractKwh(quantityKwh, remainingKwh),
    pricePerKwh,
    remainingValue: valueOf(remainingKwh, pricePerKwh),
    status: row.effective_status,
    storedStatus: row.stored_status ?? row.effective_status,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
    expiresAt: toIsoUtc(row.expires_at),
  };
};

const ORDER_BY_MAP = {
  newest: 'l.created_at DESC, l.id DESC',
  price_asc: 'l.price_per_kwh ASC, l.id ASC',
  price_desc: 'l.price_per_kwh DESC, l.id ASC',
  quantity_asc: 'l.remaining_kwh ASC, l.id ASC',
  quantity_desc: 'l.remaining_kwh DESC, l.id ASC',
  expiry_soonest: 'l.expires_at ASC, l.id ASC',
};

const EFFECTIVE_STATUS_SQL = `CASE
  WHEN l.status = 'open' AND l.expires_at <= ? THEN 'expired'
  ELSE l.status
END`;

/**
 * MySQL 8.4 implementation of the marketplace repository contract.
 * Schema: energy_listings joined to participants and microgrid_zones (zone is derived via seller).
 */
export function createMysqlMarketplaceRepository(pool) {
  let queue = Promise.resolve();

  return {
    dataSource: 'mysql',
    isDemoData: false,

    // Serialises read-check-write listing lifecycle work in-process; SQL methods also
    // perform row-level locking where needed inside dedicated transactions.
    runExclusive(work) {
      const run = queue.then(work, work);
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },

    async findListings(filters = {}) {
      const {
        zoneId,
        sellerId,
        status,
        minKwh,
        maxKwh,
        minPrice,
        maxPrice,
        q,
        sort = 'newest',
        page = 1,
        limit = 20,
        now = new Date(),
      } = filters;

      const at = toMysqlDatetime(now);
      const clauses = [];
      const params = [at];

      if (zoneId !== undefined) {
        clauses.push('p.zone_id = ?');
        params.push(zoneId);
      }
      if (sellerId !== undefined) {
        clauses.push('l.seller_id = ?');
        params.push(sellerId);
      }
      if (status !== undefined) {
        if (status === 'expired') {
          clauses.push("(l.status = 'expired' OR (l.status = 'open' AND l.expires_at <= ?))");
          params.push(at);
        } else if (status === 'open') {
          clauses.push("(l.status = 'open' AND l.expires_at > ?)");
          params.push(at);
        } else {
          clauses.push('l.status = ?');
          params.push(status);
        }
      }
      if (minKwh !== undefined) {
        clauses.push('l.remaining_kwh >= ?');
        params.push(minKwh);
      }
      if (maxKwh !== undefined) {
        clauses.push('l.remaining_kwh <= ?');
        params.push(maxKwh);
      }
      if (minPrice !== undefined) {
        clauses.push('l.price_per_kwh >= ?');
        params.push(minPrice);
      }
      if (maxPrice !== undefined) {
        clauses.push('l.price_per_kwh <= ?');
        params.push(maxPrice);
      }
      if (q) {
        clauses.push('LOWER(p.full_name) LIKE ?');
        params.push(`%${String(q).toLowerCase()}%`);
      }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const orderBy = ORDER_BY_MAP[sort] ?? ORDER_BY_MAP.newest;
      const safeLimit = Math.max(1, Math.trunc(limit));
      const safeOffset = Math.max(0, (Math.max(1, Math.trunc(page)) - 1) * safeLimit);

      // Count query uses only where-clause parameters (skip leading `at` used for SELECT alias).
      const countParams = params.slice(1);
      const [[countRow]] = await pool.query(
        `SELECT COUNT(*) AS total
           FROM energy_listings l
           JOIN participants p ON p.id = l.seller_id
           ${where}`,
        countParams,
      );

      const [rows] = await pool.query(
        `SELECT l.id,
                l.seller_id,
                p.full_name AS seller_name,
                p.role AS seller_role,
                p.zone_id,
                z.name AS zone_name,
                l.quantity_kwh,
                l.remaining_kwh,
                l.price_per_kwh,
                l.status AS stored_status,
                ${EFFECTIVE_STATUS_SQL} AS effective_status,
                l.created_at,
                l.updated_at,
                l.expires_at
           FROM energy_listings l
           JOIN participants p ON p.id = l.seller_id
           JOIN microgrid_zones z ON z.id = p.zone_id
           ${where}
          ORDER BY ${orderBy}
          LIMIT ? OFFSET ?`,
        [...params, safeLimit, safeOffset],
      );

      return {
        items: rows.map(mapListingView),
        total: Number(countRow?.total ?? 0),
      };
    },

    async getListingById(id, now = new Date()) {
      const at = toMysqlDatetime(now);
      const [rows] = await pool.query(
        `SELECT l.id,
                l.seller_id,
                p.full_name AS seller_name,
                p.role AS seller_role,
                p.zone_id,
                z.name AS zone_name,
                l.quantity_kwh,
                l.remaining_kwh,
                l.price_per_kwh,
                l.status AS stored_status,
                ${EFFECTIVE_STATUS_SQL} AS effective_status,
                l.created_at,
                l.updated_at,
                l.expires_at
           FROM energy_listings l
           JOIN participants p ON p.id = l.seller_id
           JOIN microgrid_zones z ON z.id = p.zone_id
          WHERE l.id = ?
          LIMIT 1`,
        [at, id],
      );
      return rows[0] ? mapListingView(rows[0]) : null;
    },

    async getListingCapacity(participantId, { excludeListingId, now = new Date() } = {}) {
      const at = toMysqlDatetime(now);

      const [[surplusRow]] = await pool.query(
        `SELECT COALESCE(SUM(generated_kwh - consumed_kwh), 0) AS surplus_kwh
           FROM meter_readings
          WHERE participant_id = ?
            AND verification_status = 'verified'`,
        [participantId],
      );

      const excludeClause = excludeListingId !== undefined ? 'AND id <> ?' : '';
      const committedParams =
        excludeListingId !== undefined ? [at, participantId, excludeListingId] : [at, participantId];

      const [[committedRow]] = await pool.query(
        `SELECT COALESCE(SUM(
                  CASE
                    WHEN status = 'filled'
                      OR (status = 'open' AND expires_at > ?) THEN quantity_kwh
                    ELSE quantity_kwh - remaining_kwh
                  END
                ), 0) AS committed_kwh
           FROM energy_listings
          WHERE seller_id = ?
          ${excludeClause}`,
        committedParams,
      );

      const verifiedSurplusKwh = Number(surplusRow?.surplus_kwh ?? 0);
      const committedKwh = Number(committedRow?.committed_kwh ?? 0);
      return {
        verifiedSurplusKwh,
        committedKwh,
        availableKwh: Math.max(0, subtractKwh(verifiedSurplusKwh, committedKwh)),
      };
    },

    async insertListing({ sellerId, quantityKwh, pricePerKwh, expiresAt, now = new Date() }) {
      const createdAt = toMysqlDatetime(now);
      const expiresAtSql = toMysqlDatetime(expiresAt);
      const [result] = await pool.query(
        `INSERT INTO energy_listings
           (seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?)`,
        [sellerId, quantityKwh, quantityKwh, pricePerKwh, expiresAtSql, createdAt, createdAt],
      );
      return this.getListingById(result.insertId, now);
    },

    async updateListing(id, fields, now = new Date()) {
      const updates = [];
      const params = [];
      if (fields.quantityKwh !== undefined) {
        updates.push('quantity_kwh = ?');
        params.push(fields.quantityKwh);
      }
      if (fields.remainingKwh !== undefined) {
        updates.push('remaining_kwh = ?');
        params.push(fields.remainingKwh);
      }
      if (fields.pricePerKwh !== undefined) {
        updates.push('price_per_kwh = ?');
        params.push(fields.pricePerKwh);
      }
      if (fields.expiresAt !== undefined) {
        updates.push('expires_at = ?');
        params.push(toMysqlDatetime(fields.expiresAt));
      }
      if (fields.status !== undefined) {
        updates.push('status = ?');
        params.push(fields.status);
        if (fields.status === 'cancelled') {
          updates.push('cancelled_at = ?');
          params.push(toMysqlDatetime(now));
        }
      }
      updates.push('updated_at = ?');
      params.push(toMysqlDatetime(now));
      params.push(id);

      await pool.query(
        `UPDATE energy_listings SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
      return this.getListingById(id, now);
    },
  };
}
