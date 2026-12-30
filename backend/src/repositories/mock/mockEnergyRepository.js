import { buildSeedData } from './seedData.js';
import { fromMilliKwh, subtractKwh, toMilliKwh } from '../../shared/energy.js';
import { AppError, NotFoundError } from '../../shared/errors.js';

/**
 * In-memory energy repository used during the mock-data phase.
 *
 * Contract (all methods are async so a MySQL repository can replace this one
 * without touching services, controllers or the frontend):
 *
 *   dataSource, isDemoData
 *   listZones()                                   -> Zone[]
 *   getZoneById(id)                               -> Zone | null
 *   getParticipantById(id)                        -> Participant | null
 *   countParticipantsByZone()                     -> Map<zoneId, number>
 *   listParticipants({ role, zoneId, q })         -> Participant[] (name order)
 *   sumVerifiedSurplusKwh(participantId)          -> number (kWh, may be <= 0)
 *   aggregateReadingsByZone({ zoneId, range, status })
 *        -> [{ zoneId, readingCount, generatedKwh, consumedKwh,
 *              firstReadingAt, lastReadingAt }]   (only zones that have rows)
 *   findReadings({ zoneId, participantId, range, status, page, limit })
 *        -> { items: Reading[], total }
 *   readingExists(participantId, recordedAt)      -> boolean
 *   createReading(input)                          -> Reading
 *   deleteReading(id)                             -> boolean
 *
 * `range` is { from: Date|null, endExclusive: Date|null } (half-open).
 *
 * AGGREGATION RULE: readings are summed per zone on their own (one table),
 * and participant counts are a separate query. They are merged afterwards by
 * zone id. They are never joined first, because joining readings to
 * participants before summing would repeat each reading once per row and
 * multiply the totals. The MySQL repository must keep the same shape
 * (aggregate meter_readings in a subquery/CTE, then join to zones).
 */
export function createMockEnergyRepository({ seed = buildSeedData() } = {}) {
  const zones = seed.zones.map((zone) => ({ ...zone }));
  const participants = seed.participants.map((participant) => ({ ...participant }));
  const readings = seed.readings.map((reading) => ({ ...reading }));

  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
  const participantById = new Map(participants.map((participant) => [participant.id, participant]));
  let nextParticipantId = participants.reduce((max, participant) => Math.max(max, participant.id), 0) + 1;
  let nextReadingId = readings.reduce((max, reading) => Math.max(max, reading.id), 0) + 1;

  // Zone is derived through the participant (many readings -> one participant
  // -> one zone), so this lookup can never fan out.
  const zoneIdOf = (reading) => participantById.get(reading.participantId)?.zoneId;

  function matches(reading, { zoneId, participantId, range, status }) {
    const readingZoneId = zoneIdOf(reading);
    if (readingZoneId === undefined) return false;
    if (zoneId !== undefined && readingZoneId !== zoneId) return false;
    if (participantId !== undefined && reading.participantId !== participantId) return false;
    if (status !== undefined && reading.verificationStatus !== status) return false;
    const time = Date.parse(reading.recordedAt);
    if (range?.from && time < range.from.getTime()) return false;
    if (range?.endExclusive && time >= range.endExclusive.getTime()) return false;
    return true;
  }

  function toView(reading) {
    const participant = participantById.get(reading.participantId);
    const zone = zoneById.get(participant.zoneId);
    return {
      id: reading.id,
      ...(reading.meterId !== undefined ? { meterId: reading.meterId } : {}),
      participantId: participant.id,
      participantName: participant.name,
      participantRole: participant.role,
      zoneId: zone.id,
      zoneName: zone.name,
      recordedAt: reading.recordedAt,
      generatedKwh: reading.generatedKwh,
      consumedKwh: reading.consumedKwh,
      netKwh: subtractKwh(reading.generatedKwh, reading.consumedKwh),
      batteryStateOfChargePct: reading.batteryStateOfChargePct,
      verificationStatus: reading.verificationStatus,
      verifiedBy: reading.verifiedBy ?? null,
      verifiedAt: reading.verifiedAt ?? null,
    };
  }

  return {
    dataSource: 'mock',
    isDemoData: true,

    async listZones() {
      return zones.map((zone) => ({ ...zone }));
    },

    async getZoneById(id) {
      const zone = zoneById.get(id);
      return zone ? { ...zone } : null;
    },

    async getParticipantById(id) {
      const participant = participantById.get(id);
      return participant ? { ...participant } : null;
    },

    async getParticipantByEmail(email) {
      const needle = String(email ?? '').trim().toLowerCase();
      if (!needle) return null;
      const participant = participants.find(
        (p) => typeof p.email === 'string' && p.email.trim().toLowerCase() === needle,
      );
      return participant ? { ...participant } : null;
    },

    async updateZoneStatus(id, gridStatus) {
      const zone = zoneById.get(id);
      if (!zone) return null;
      zone.gridStatus = gridStatus;
      return { ...zone };
    },

    async updateParticipantStatus(id, isActive) {
      const participant = participantById.get(id);
      if (!participant) return null;
      participant.isActive = Boolean(isActive);
      return { ...participant };
    },

    async createParticipant({ name, email, role, zoneId, createdAt }) {
      if (!zoneById.has(zoneId)) {
        throw new NotFoundError(`Zone ${zoneId} was not found.`, [
          { field: 'zoneId', message: `Zone ${zoneId} was not found.` },
        ]);
      }
      const normalizedEmail = String(email ?? '').trim().toLowerCase();
      const duplicate = participants.some(
        (p) => typeof p.email === 'string' && p.email.trim().toLowerCase() === normalizedEmail,
      );
      if (duplicate) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'A participant with this email already exists.',
          [{ field: 'email', message: 'An account with this email already exists.' }],
        );
      }
      const participant = {
        id: nextParticipantId,
        zoneId,
        name,
        email: normalizedEmail,
        role,
        openingBalance: 0,
        walletBalance: 0,
        isActive: true,
        createdAt: createdAt ?? new Date().toISOString(),
      };
      nextParticipantId += 1;
      participants.push(participant);
      participantById.set(participant.id, participant);
      return { ...participant };
    },

    getParticipantSync(id) {
      const participant = participantById.get(id);
      return participant ? { ...participant } : null;
    },

    getZoneSync(id) {
      const zone = zoneById.get(Number(id));
      return zone ? { ...zone } : null;
    },

    async listParticipants({ role, zoneId, q } = {}) {
      const needle = q ? q.toLowerCase() : null;
      return participants
        .filter((participant) => role === undefined || participant.role === role)
        .filter((participant) => zoneId === undefined || participant.zoneId === zoneId)
        .filter((participant) => needle === null || participant.name.toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
        .map((participant) => ({ ...participant }));
    },

    // Verified surplus = SUM(generated - consumed) over this participant's
    // VERIFIED readings only. Aggregated from meter_readings alone (no joins),
    // so it can never be multiplied by other one-to-many tables.
    async sumVerifiedSurplusKwh(participantId, { sinceMs = null } = {}) {
      let milli = 0;
      for (const reading of readings) {
        if (reading.participantId !== participantId) continue;
        if (reading.verificationStatus !== 'verified') continue;
        if (sinceMs !== null && Date.parse(reading.recordedAt) < sinceMs) continue;
        milli += toMilliKwh(reading.generatedKwh) - toMilliKwh(reading.consumedKwh);
      }
      return fromMilliKwh(milli);
    },

    async countParticipantsByZone() {
      const counts = new Map();
      for (const participant of participants) {
        counts.set(participant.zoneId, (counts.get(participant.zoneId) ?? 0) + 1);
      }
      return counts;
    },

    async aggregateReadingsByZone({ zoneId, range, status } = {}) {
      const byZone = new Map();
      for (const reading of readings) {
        if (!matches(reading, { zoneId, range, status })) continue;
        const key = zoneIdOf(reading);
        const entry = byZone.get(key) ?? {
          zoneId: key,
          readingCount: 0,
          generatedMilli: 0,
          consumedMilli: 0,
          firstReadingAt: null,
          lastReadingAt: null,
        };
        entry.readingCount += 1;
        entry.generatedMilli += toMilliKwh(reading.generatedKwh);
        entry.consumedMilli += toMilliKwh(reading.consumedKwh);
        if (entry.firstReadingAt === null || reading.recordedAt < entry.firstReadingAt) {
          entry.firstReadingAt = reading.recordedAt;
        }
        if (entry.lastReadingAt === null || reading.recordedAt > entry.lastReadingAt) {
          entry.lastReadingAt = reading.recordedAt;
        }
        byZone.set(key, entry);
      }
      return [...byZone.values()].map((entry) => ({
        zoneId: entry.zoneId,
        readingCount: entry.readingCount,
        generatedKwh: fromMilliKwh(entry.generatedMilli),
        consumedKwh: fromMilliKwh(entry.consumedMilli),
        firstReadingAt: entry.firstReadingAt,
        lastReadingAt: entry.lastReadingAt,
      }));
    },

    async findReadings({ zoneId, participantId, range, status, page, limit }) {
      const filtered = readings
        .filter((reading) => matches(reading, { zoneId, participantId, range, status }))
        .sort((a, b) => {
          if (a.recordedAt !== b.recordedAt) return a.recordedAt < b.recordedAt ? 1 : -1;
          return b.id - a.id;
        });
      const start = (page - 1) * limit;
      return {
        items: filtered.slice(start, start + limit).map(toView),
        total: filtered.length,
      };
    },

    async readingExists(participantId, recordedAt) {
      const time = Date.parse(recordedAt);
      return readings.some(
        (reading) =>
          reading.participantId === participantId && Date.parse(reading.recordedAt) === time,
      );
    },

    async createReading(input) {
      const reading = {
        id: nextReadingId,
        ...(input.meterId !== undefined ? { meterId: input.meterId } : {}),
        participantId: input.participantId,
        recordedAt: input.recordedAt,
        generatedKwh: input.generatedKwh,
        consumedKwh: input.consumedKwh,
        batteryStateOfChargePct: input.batteryStateOfChargePct,
        verificationStatus: input.verificationStatus ?? 'unverified',
        verifiedBy: null,
        verifiedAt: null,
      };
      nextReadingId += 1;
      readings.push(reading);
      return toView(reading);
    },

    async getReadingById(id) {
      const reading = readings.find((r) => r.id === id);
      return reading ? toView(reading) : null;
    },

    async verifyReading(id, { verifiedBy, verifiedAt }) {
      const reading = readings.find((r) => r.id === id);
      if (!reading) return null;
      reading.verificationStatus = 'verified';
      reading.verifiedBy = verifiedBy;
      reading.verifiedAt = verifiedAt;
      return toView(reading);
    },

    async deleteReading(id) {
      const index = readings.findIndex((r) => r.id === id);
      if (index === -1) return false;
      if (readings[index].verificationStatus !== 'unverified') return false;
      readings.splice(index, 1);
      return true;
    },

    readWalletBalance(id) {
      const participant = participantById.get(Number(id)) ?? participantById.get(id);
      if (!participant || participant.walletBalance === undefined) return null;
      return Number(participant.walletBalance);
    },

    writeWalletBalance(id, walletBalance) {
      const participant = participantById.get(Number(id)) ?? participantById.get(id);
      if (participant) participant.walletBalance = Number(walletBalance);
    },
  };
}
