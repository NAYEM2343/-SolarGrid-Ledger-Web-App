import { subtractKwh } from '../../shared/energy.js';
import { AppError, NotFoundError } from '../../shared/errors.js';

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

const mapZone = (row) => ({
  id: Number(row.id),
  name: row.name,
  location: row.location ?? null,
  capacityKw: Number(row.capacity_kw),
  gridStatus: row.grid_status,
  createdAt: toIsoUtc(row.created_at),
});

const mapParticipant = (row) => ({
  id: Number(row.id),
  zoneId: Number(row.zone_id),
  name: row.full_name,
  email: row.email ?? null,
  role: row.role,
  openingBalance: row.opening_balance,
  walletBalance: row.wallet_balance,
  isActive: Boolean(row.is_active),
  createdAt: toIsoUtc(row.created_at),
});

const mapReading = (row) => {
  const generatedKwh = Number(row.generated_kwh);
  const consumedKwh = Number(row.consumed_kwh);
  return {
    id: Number(row.id),
    participantId: Number(row.participant_id),
    participantName: row.participant_name,
    participantRole: row.participant_role,
    zoneId: Number(row.zone_id),
    zoneName: row.zone_name,
    recordedAt: toIsoUtc(row.recorded_at),
    generatedKwh,
    consumedKwh,
    netKwh: subtractKwh(generatedKwh, consumedKwh),
    batteryStateOfChargePct:
      row.battery_soc_pct === null || row.battery_soc_pct === undefined
        ? null
        : Number(row.battery_soc_pct),
    verificationStatus: row.verification_status,
    verifiedBy:
      row.verified_by === null || row.verified_by === undefined ? null : Number(row.verified_by),
    verifiedAt: toIsoUtc(row.verified_at),
  };
};

/**
 * MySQL 8.4 implementation of the energy repository contract.
 * Schema: microgrid_zones, participants, meter_readings (01_create_tables.sql).
 *
 * AGGREGATION RULE: meter_readings is aggregated by zone in a derived table
 * BEFORE joining to microgrid_zones so multi-participant zones never multiply totals.
 */
export function createMysqlEnergyRepository(pool) {
  return {
    dataSource: 'mysql',
    isDemoData: false,

    async listZones() {
      const [rows] = await pool.query(
        `SELECT id, name, location, capacity_kw, grid_status, created_at
           FROM microgrid_zones
          ORDER BY id ASC`,
      );
      return rows.map(mapZone);
    },

    async getZoneById(id) {
      const [rows] = await pool.query(
        `SELECT id, name, location, capacity_kw, grid_status, created_at
           FROM microgrid_zones
          WHERE id = ?
          LIMIT 1`,
        [id],
      );
      return rows[0] ? mapZone(rows[0]) : null;
    },

    async getParticipantById(id) {
      const [rows] = await pool.query(
        `SELECT id, zone_id, full_name, email, role, opening_balance, wallet_balance, is_active, created_at
           FROM participants
          WHERE id = ?
          LIMIT 1`,
        [id],
      );
      return rows[0] ? mapParticipant(rows[0]) : null;
    },

    async getParticipantByEmail(email) {
      const needle = String(email ?? '').trim().toLowerCase();
      if (!needle) return null;
      const [rows] = await pool.query(
        `SELECT id, zone_id, full_name, email, role, opening_balance, wallet_balance, is_active, created_at
           FROM participants
          WHERE LOWER(email) = ?
          LIMIT 1`,
        [needle],
      );
      return rows[0] ? mapParticipant(rows[0]) : null;
    },

    async updateZoneStatus(id, gridStatus) {
      const [result] = await pool.query(
        `UPDATE microgrid_zones
            SET grid_status = ?
          WHERE id = ?`,
        [gridStatus, id],
      );
      if ((result?.affectedRows ?? 0) === 0) return null;
      return this.getZoneById(id);
    },

    async updateParticipantStatus(id, isActive) {
      const flag = isActive ? 1 : 0;
      const [result] = await pool.query(
        `UPDATE participants
            SET is_active = ?
          WHERE id = ?`,
        [flag, id],
      );
      if ((result?.affectedRows ?? 0) === 0) return null;
      return this.getParticipantById(id);
    },

    async createParticipant({ name, email, role, zoneId }) {
      const normalizedEmail = String(email ?? '').trim().toLowerCase();
      try {
        // Relies on schema defaults: opening_balance = 0.00, wallet_balance = 0.00,
        // is_active = 1, created_at = CURRENT_TIMESTAMP(3) (UTC).
        const [result] = await pool.query(
          `INSERT INTO participants (zone_id, full_name, email, role)
           VALUES (?, ?, ?, ?)`,
          [zoneId, name, normalizedEmail, role],
        );
        return this.getParticipantById(result.insertId);
      } catch (err) {
        if (err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062) {
          throw new AppError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'A participant with this email already exists.',
            [{ field: 'email', message: 'An account with this email already exists.' }],
          );
        }
        if (err?.code === 'ER_NO_REFERENCED_ROW_2' || err?.errno === 1452) {
          throw new NotFoundError(`Zone ${zoneId} was not found.`, [
            { field: 'zoneId', message: `Zone ${zoneId} was not found.` },
          ]);
        }
        throw err;
      }
    },

    async listParticipants({ role, zoneId, q } = {}) {
      const clauses = [];
      const params = [];
      if (role !== undefined) {
        clauses.push('role = ?');
        params.push(role);
      }
      if (zoneId !== undefined) {
        clauses.push('zone_id = ?');
        params.push(zoneId);
      }
      if (q) {
        clauses.push('LOWER(full_name) LIKE ?');
        params.push(`%${String(q).toLowerCase()}%`);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const [rows] = await pool.query(
        `SELECT id, zone_id, full_name, email, role, opening_balance, wallet_balance, is_active, created_at
           FROM participants
          ${where}
          ORDER BY full_name ASC, id ASC`,
        params,
      );
      return rows.map(mapParticipant);
    },

    async sumVerifiedSurplusKwh(participantId) {
      const [rows] = await pool.query(
        'SELECT fn_participant_verified_surplus_kwh(?) AS verifiedSurplusKwh',
        [participantId],
      );
      return Number(rows[0]?.verifiedSurplusKwh ?? 0);
    },

    async countParticipantsByZone() {
      const [rows] = await pool.query(
        `SELECT zone_id, COUNT(*) AS participant_count
           FROM participants
          GROUP BY zone_id`,
      );
      return new Map(rows.map((r) => [Number(r.zone_id), Number(r.participant_count)]));
    },

    async aggregateReadingsByZone({ zoneId, range, status } = {}) {
      // Fast path: when no date bounds are supplied and only verified readings are requested,
      // read directly from the pre-aggregated vw_zone_verified_energy_summary view.
      if (!range?.from && !range?.endExclusive && status === 'verified') {
        const clauses = ['verified_reading_count > 0'];
        const params = [];
        if (zoneId !== undefined) {
          clauses.push('zone_id = ?');
          params.push(zoneId);
        }
        const [rows] = await pool.query(
          `SELECT zone_id,
                  verified_reading_count,
                  total_generated_kwh,
                  total_consumed_kwh
             FROM vw_zone_verified_energy_summary
            WHERE ${clauses.join(' AND ')}
            ORDER BY zone_id ASC`,
          params,
        );
        return rows.map((row) => ({
          zoneId: Number(row.zone_id),
          readingCount: Number(row.verified_reading_count),
          generatedKwh: Number(row.total_generated_kwh),
          consumedKwh: Number(row.total_consumed_kwh),
          firstReadingAt: null,
          lastReadingAt: null,
        }));
      }

      const clauses = [];
      const params = [];
      if (zoneId !== undefined) {
        clauses.push('p.zone_id = ?');
        params.push(zoneId);
      }
      if (status !== undefined) {
        clauses.push('m.verification_status = ?');
        params.push(status);
      }
      if (range?.from) {
        clauses.push('m.recorded_at >= ?');
        params.push(toMysqlDatetime(range.from));
      }
      if (range?.endExclusive) {
        clauses.push('m.recorded_at < ?');
        params.push(toMysqlDatetime(range.endExclusive));
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

      const [rows] = await pool.query(
        `SELECT r.zone_id,
                r.reading_count,
                r.generated_kwh,
                r.consumed_kwh,
                r.first_reading_at,
                r.last_reading_at
           FROM (
             SELECT p.zone_id,
                    COUNT(*) AS reading_count,
                    SUM(m.generated_kwh) AS generated_kwh,
                    SUM(m.consumed_kwh) AS consumed_kwh,
                    MIN(m.recorded_at) AS first_reading_at,
                    MAX(m.recorded_at) AS last_reading_at
               FROM meter_readings m
               JOIN participants p ON p.id = m.participant_id
               ${where}
              GROUP BY p.zone_id
           ) r
          ORDER BY r.zone_id ASC`,
        params,
      );

      return rows.map((row) => ({
        zoneId: Number(row.zone_id),
        readingCount: Number(row.reading_count),
        generatedKwh: Number(row.generated_kwh),
        consumedKwh: Number(row.consumed_kwh),
        firstReadingAt: toIsoUtc(row.first_reading_at),
        lastReadingAt: toIsoUtc(row.last_reading_at),
      }));
    },

    async findReadings({ zoneId, participantId, range, status, page = 1, limit = 50 } = {}) {
      const clauses = [];
      const params = [];
      if (zoneId !== undefined) {
        clauses.push('p.zone_id = ?');
        params.push(zoneId);
      }
      if (participantId !== undefined) {
        clauses.push('m.participant_id = ?');
        params.push(participantId);
      }
      if (status !== undefined) {
        clauses.push('m.verification_status = ?');
        params.push(status);
      }
      if (range?.from) {
        clauses.push('m.recorded_at >= ?');
        params.push(toMysqlDatetime(range.from));
      }
      if (range?.endExclusive) {
        clauses.push('m.recorded_at < ?');
        params.push(toMysqlDatetime(range.endExclusive));
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const safeLimit = Math.max(1, Math.trunc(limit));
      const safeOffset = Math.max(0, (Math.max(1, Math.trunc(page)) - 1) * safeLimit);

      const [[countRow]] = await pool.query(
        `SELECT COUNT(*) AS total
           FROM meter_readings m
           JOIN participants p ON p.id = m.participant_id
           ${where}`,
        params,
      );

      const [rows] = await pool.query(
        `SELECT m.id,
                m.participant_id,
                p.full_name AS participant_name,
                p.role AS participant_role,
                p.zone_id,
                z.name AS zone_name,
                m.recorded_at,
                m.generated_kwh,
                m.consumed_kwh,
                m.battery_soc_pct,
                m.verification_status,
                m.verified_by,
                m.verified_at
           FROM meter_readings m
           JOIN participants p ON p.id = m.participant_id
           JOIN microgrid_zones z ON z.id = p.zone_id
           ${where}
          ORDER BY m.recorded_at DESC, m.id DESC
          LIMIT ? OFFSET ?`,
        [...params, safeLimit, safeOffset],
      );

      return {
        items: rows.map(mapReading),
        total: Number(countRow?.total ?? 0),
      };
    },

    async readingExists(participantId, recordedAt) {
      const [rows] = await pool.query(
        `SELECT 1 AS found
           FROM meter_readings
          WHERE participant_id = ?
            AND recorded_at = ?
          LIMIT 1`,
        [participantId, toMysqlDatetime(recordedAt)],
      );
      return rows.length > 0;
    },

    async createReading(input) {
      const recordedAt = toMysqlDatetime(input.recordedAt);
      const verificationStatus = input.verificationStatus ?? 'unverified';
      const [result] = await pool.query(
        `INSERT INTO meter_readings
           (participant_id, recorded_at, generated_kwh, consumed_kwh, battery_soc_pct, verification_status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          input.participantId,
          recordedAt,
          input.generatedKwh,
          input.consumedKwh,
          input.batteryStateOfChargePct ?? null,
          verificationStatus,
        ],
      );
      const [rows] = await pool.query(
        `SELECT m.id,
                m.participant_id,
                p.full_name AS participant_name,
                p.role AS participant_role,
                p.zone_id,
                z.name AS zone_name,
                m.recorded_at,
                m.generated_kwh,
                m.consumed_kwh,
                m.battery_soc_pct,
                m.verification_status,
                m.verified_by,
                m.verified_at
           FROM meter_readings m
           JOIN participants p ON p.id = m.participant_id
           JOIN microgrid_zones z ON z.id = p.zone_id
          WHERE m.id = ?
          LIMIT 1`,
        [result.insertId],
      );
      return mapReading(rows[0]);
    },

    async getReadingById(id) {
      const [rows] = await pool.query(
        `SELECT m.id,
                m.participant_id,
                p.full_name AS participant_name,
                p.role AS participant_role,
                p.zone_id,
                z.name AS zone_name,
                m.recorded_at,
                m.generated_kwh,
                m.consumed_kwh,
                m.battery_soc_pct,
                m.verification_status,
                m.verified_by,
                m.verified_at
           FROM meter_readings m
           JOIN participants p ON p.id = m.participant_id
           JOIN microgrid_zones z ON z.id = p.zone_id
          WHERE m.id = ?
          LIMIT 1`,
        [id],
      );
      return rows[0] ? mapReading(rows[0]) : null;
    },

    async verifyReading(id, { verifiedBy, verifiedAt }) {
      await pool.query(
        `UPDATE meter_readings
            SET verification_status = 'verified',
                verified_by = ?,
                verified_at = ?
          WHERE id = ?
            AND verification_status = 'unverified'`,
        [verifiedBy, toMysqlDatetime(verifiedAt), id],
      );
      return this.getReadingById(id);
    },

    async deleteReading(id) {
      const [result] = await pool.query(
        `DELETE FROM meter_readings
          WHERE id = ?
            AND verification_status = 'unverified'`,
        [id],
      );
      return (result?.affectedRows ?? 0) > 0;
    },
  };
}
