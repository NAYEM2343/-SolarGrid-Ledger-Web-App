import { HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH } from '../../config/bdAssumptions.js';
import { fromMilliKwh, toMilliKwh } from '../../shared/energy.js';
import {
  buildSeedWalletTransactions,
  SEED_DISPUTES,
  SEED_MAINTENANCE_LOGS,
  SEED_SMART_METERS,
  SEED_TARIFF_PLANS,
} from './seedOperations.js';

const round3 = (n) => Math.round(Number(n) * 1000) / 1000;
const round2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * In-memory operations repository covering the 6 new domain tables:
 *   smart_meters, tariff_plans, wallet_transactions,
 *   grid_maintenance_logs, trade_disputes, carbon_certificates.
 *
 * Every method is async so a MySQL 8.4 implementation can replace this module
 * with zero changes to controllers, services, or React components.
 */
export function createMockOperationsRepository({
  energyRepository,
  seedParticipants = [],
  seedReadings = [],
} = {}) {
  const smartMeters = SEED_SMART_METERS.map((m) => ({ ...m }));
  const tariffPlans = SEED_TARIFF_PLANS.map((t) => ({ ...t }));
  const maintenanceLogs = SEED_MAINTENANCE_LOGS.map((l) => ({ ...l }));
  const disputes = SEED_DISPUTES.map((d) => ({ ...d }));
  const walletTransactions = buildSeedWalletTransactions(seedParticipants);
  const carbonCertificates = [];

  let nextMaintenanceId = maintenanceLogs.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  let nextDisputeId = disputes.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  let nextWalletTxId = walletTransactions.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  let nextCertId = 1;

  // Deterministic initial carbon certificates computed directly from verified seeded readings.
  const participantById = new Map(seedParticipants.map((p) => [p.id, p]));
  const topProsumers = [
    { participantId: 1, code: 'SG-CO2-202612-001', issuedAt: '2026-12-16T10:00:00.000Z' },
    { participantId: 4, code: 'SG-CO2-202612-002', issuedAt: '2026-12-16T10:05:00.000Z' },
    { participantId: 7, code: 'SG-CO2-202612-003', issuedAt: '2026-12-16T10:10:00.000Z' },
  ];
  const certStart = '2026-11-21T00:00:00.000Z';
  const certEnd = '2026-12-15T23:59:59.999Z';
  for (const item of topProsumers) {
    const p = participantById.get(item.participantId);
    if (!p) continue;
    const tariff = tariffPlans.find((t) => t.zoneId === p.zoneId && t.isActive);
    if (!tariff) continue;
    let genMilli = 0;
    for (const r of seedReadings) {
      if (
        r.participantId === p.id &&
        r.verificationStatus === 'verified' &&
        r.recordedAt >= certStart &&
        r.recordedAt <= certEnd
      ) {
        genMilli += toMilliKwh(r.generatedKwh);
      }
    }
    const verifiedGeneratedKwh = fromMilliKwh(genMilli);
    if (verifiedGeneratedKwh <= 0) continue;
    carbonCertificates.push({
      id: nextCertId,
      participantId: p.id,
      zoneId: p.zoneId,
      tariffPlanId: tariff.id,
      certificateCode: item.code,
      periodStart: certStart,
      periodEnd: certEnd,
      verifiedGeneratedKwh,
      // Preserve historical CO2 factor on previously issued certificates; do not rewrite them.
      co2FactorKgPerKwh: HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH,
      co2OffsetKg: round3(verifiedGeneratedKwh * HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH),
      issuedBy: 10,
      issuedAt: item.issuedAt,
    });
    nextCertId += 1;
  }

  async function loadLookups() {
    const [zones, participants] = await Promise.all([
      energyRepository.listZones(),
      energyRepository.listParticipants(),
    ]);
    return {
      zoneById: new Map(zones.map((z) => [z.id, z])),
      pById: new Map(participants.map((p) => [p.id, p])),
    };
  }

  function enrichMeter(meter, { zoneById, pById }) {
    const p = pById.get(meter.participantId);
    const z = p ? zoneById.get(p.zoneId) : null;
    return {
      ...meter,
      participantName: p?.name ?? `#${meter.participantId}`,
      participantRole: p?.role ?? null,
      zoneId: p?.zoneId ?? null,
      zoneName: z?.name ?? null,
    };
  }

  function enrichTariff(tariff, zoneById) {
    const z = zoneById.get(tariff.zoneId);
    return { ...tariff, zoneName: z?.name ?? `Zone #${tariff.zoneId}` };
  }

  function enrichMaintenance(log, { zoneById, pById }) {
    const z = zoneById.get(log.zoneId);
    const op = pById.get(log.loggedBy);
    const meter = log.meterId ? smartMeters.find((m) => m.id === log.meterId) : null;
    return {
      ...log,
      zoneName: z?.name ?? `Zone #${log.zoneId}`,
      loggedByName: op?.name ?? `#${log.loggedBy}`,
      meterSerial: meter?.serialNumber ?? null,
    };
  }

  function enrichCert(cert, { zoneById, pById }) {
    const p = pById.get(cert.participantId);
    const z = zoneById.get(cert.zoneId);
    const op = pById.get(cert.issuedBy);
    const t = tariffPlans.find((tp) => tp.id === cert.tariffPlanId);
    return {
      ...cert,
      participantName: p?.name ?? `#${cert.participantId}`,
      zoneName: z?.name ?? `Zone #${cert.zoneId}`,
      issuedByName: op?.name ?? `#${cert.issuedBy}`,
      tariffPlanName: t?.planName ?? null,
    };
  }

  return {
    dataSource: 'mock',
    isDemoData: true,

    // ---- Smart Meters (smart_meters) ----
    async listMeters({ zoneId, participantId, status, inverterModel } = {}) {
      const lookups = await loadLookups();
      return smartMeters
        .map((m) => enrichMeter(m, lookups))
        .filter((m) => zoneId === undefined || m.zoneId === zoneId)
        .filter((m) => participantId === undefined || m.participantId === participantId)
        .filter((m) => status === undefined || m.meterStatus === status)
        .filter((m) => inverterModel === undefined || m.inverterModel === inverterModel)
        .sort((a, b) => a.id - b.id);
    },

    async listDistinctInverterModels() {
      // Models SQL: SELECT DISTINCT inverter_model FROM smart_meters ORDER BY inverter_model ASC
      return [...new Set(smartMeters.map((m) => m.inverterModel))].sort((a, b) => a.localeCompare(b));
    },

    async getMeterById(id) {
      const meter = smartMeters.find((m) => m.id === Number(id));
      if (!meter) return null;
      return enrichMeter(meter, await loadLookups());
    },

    async getMeterByParticipantId(participantId) {
      const meter = smartMeters.find((m) => m.participantId === Number(participantId));
      if (!meter) return null;
      return enrichMeter(meter, await loadLookups());
    },

    async updateMeterStatus(id, meterStatus) {
      const meter = smartMeters.find((m) => m.id === Number(id));
      if (!meter) return null;
      meter.meterStatus = meterStatus;
      return enrichMeter(meter, await loadLookups());
    },

    async countActiveMeters() {
      return smartMeters.filter((m) => m.meterStatus === 'active').length;
    },

    // ---- Tariff Plans (tariff_plans) ----
    async listTariffs({ zoneId, activeOnly = false } = {}) {
      const { zoneById } = await loadLookups();
      return tariffPlans
        .filter((t) => zoneId === undefined || t.zoneId === zoneId)
        .filter((t) => !activeOnly || t.isActive)
        .sort((a, b) => a.zoneId - b.zoneId || a.id - b.id)
        .map((t) => enrichTariff(t, zoneById));
    },

    async getTariffById(id) {
      const t = tariffPlans.find((row) => row.id === Number(id));
      if (!t) return null;
      const { zoneById } = await loadLookups();
      return enrichTariff(t, zoneById);
    },

    async getActiveTariffByZone(zoneId) {
      const t = tariffPlans.find((row) => row.zoneId === Number(zoneId) && row.isActive);
      if (!t) return null;
      const { zoneById } = await loadLookups();
      return enrichTariff(t, zoneById);
    },

    async updateTariff(id, patch) {
      const t = tariffPlans.find((row) => row.id === Number(id));
      if (!t) return null;
      Object.assign(t, patch);
      const { zoneById } = await loadLookups();
      return enrichTariff(t, zoneById);
    },

    // ---- Wallet Transactions (wallet_transactions — append-only) ----
    async listWalletTransactions({ participantId, txType, limit = 50, offset = 0 } = {}) {
      const { pById } = await loadLookups();
      const filtered = walletTransactions
        .filter((w) => participantId === undefined || w.participantId === Number(participantId))
        .filter((w) => txType === undefined || w.txType === txType)
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
          return b.id - a.id;
        });
      const items = filtered.slice(offset, offset + limit).map((w) => ({
        ...w,
        participantName: pById.get(w.participantId)?.name ?? `#${w.participantId}`,
      }));
      return { items, total: filtered.length };
    },

    appendWalletTransactionsSync(entries) {
      const inserted = [];
      for (const entry of entries) {
        const row = {
          id: nextWalletTxId,
          participantId: Number(entry.participantId),
          ledgerId: entry.ledgerId != null ? String(entry.ledgerId) : null,
          txType: entry.txType,
          amountSc: round2(entry.amountSc),
          direction: entry.direction,
          balanceAfterSc: round2(entry.balanceAfterSc),
          description: String(entry.description ?? '').slice(0, 255),
          createdAt: entry.createdAt,
        };
        nextWalletTxId += 1;
        walletTransactions.push(row);
        inserted.push({ ...row });
      }
      return inserted;
    },

    // ---- Grid Maintenance Logs (grid_maintenance_logs) ----
    async listMaintenanceLogs({ zoneId, meterId, eventType, openOnly = false } = {}) {
      const lookups = await loadLookups();
      return maintenanceLogs
        .filter((l) => zoneId === undefined || l.zoneId === Number(zoneId))
        .filter((l) => meterId === undefined || l.meterId === Number(meterId))
        .filter((l) => eventType === undefined || l.eventType === eventType)
        .filter((l) => !openOnly || l.resolvedAt === null)
        .sort((a, b) => {
          if (a.startedAt !== b.startedAt) return a.startedAt < b.startedAt ? 1 : -1;
          return b.id - a.id;
        })
        .map((l) => enrichMaintenance(l, lookups));
    },

    async getMaintenanceLogById(id) {
      const row = maintenanceLogs.find((l) => l.id === Number(id));
      if (!row) return null;
      return enrichMaintenance(row, await loadLookups());
    },

    async createMaintenanceLog({ zoneId, meterId = null, loggedBy, eventType, severity, notes, startedAt }) {
      const row = {
        id: nextMaintenanceId,
        zoneId: Number(zoneId),
        meterId: meterId !== null && meterId !== undefined ? Number(meterId) : null,
        loggedBy: Number(loggedBy),
        eventType,
        severity,
        notes: String(notes).trim().slice(0, 255),
        startedAt: startedAt ?? new Date().toISOString(),
        resolvedAt: null,
      };
      nextMaintenanceId += 1;
      maintenanceLogs.push(row);
      return enrichMaintenance(row, await loadLookups());
    },

    async resolveMaintenanceLog(id, resolvedAt) {
      const row = maintenanceLogs.find((l) => l.id === Number(id));
      if (!row) return null;
      row.resolvedAt = resolvedAt;
      return enrichMaintenance(row, await loadLookups());
    },

    async countOpenMaintenanceLogs() {
      return maintenanceLogs.filter((l) => l.resolvedAt === null).length;
    },

    // ---- Trade Disputes (trade_disputes) ----
    async listDisputes({ status } = {}) {
      return disputes
        .filter((d) => status === undefined || d.status === status)
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
          return b.id - a.id;
        })
        .map((d) => ({ ...d }));
    },

    async getDisputeById(id) {
      const row = disputes.find((d) => d.id === Number(id));
      return row ? { ...row } : null;
    },

    async hasOpenDisputeForLedger(ledgerId) {
      return disputes.some(
        (d) =>
          String(d.ledgerId) === String(ledgerId) &&
          (d.status === 'open' || d.status === 'under_review'),
      );
    },

    async createDispute({ ledgerId, raisedBy, reason, createdAt }) {
      const row = {
        id: nextDisputeId,
        ledgerId: String(ledgerId),
        raisedBy: Number(raisedBy),
        status: 'open',
        reason: String(reason).trim().slice(0, 255),
        resolvedBy: null,
        resolutionNote: null,
        reversalLedgerId: null,
        createdAt,
        resolvedAt: null,
      };
      nextDisputeId += 1;
      disputes.push(row);
      return { ...row };
    },

    async deleteOpenDispute(id) {
      const idx = disputes.findIndex((d) => d.id === Number(id));
      if (idx === -1) return false;
      if (disputes[idx].status !== 'open') return false;
      disputes.splice(idx, 1);
      return true;
    },

    async updateDispute(id, patch) {
      const row = disputes.find((d) => d.id === Number(id));
      if (!row) return null;
      Object.assign(row, patch);
      return { ...row };
    },

    async countOpenDisputes() {
      return disputes.filter((d) => d.status === 'open' || d.status === 'under_review').length;
    },

    // ---- Carbon Certificates (carbon_certificates) ----
    async listCertificates({ zoneId, participantId } = {}) {
      const lookups = await loadLookups();
      return carbonCertificates
        .filter((c) => zoneId === undefined || c.zoneId === Number(zoneId))
        .filter((c) => participantId === undefined || c.participantId === Number(participantId))
        .sort((a, b) => {
          if (a.issuedAt !== b.issuedAt) return a.issuedAt < b.issuedAt ? 1 : -1;
          return b.id - a.id;
        })
        .map((c) => enrichCert(c, lookups));
    },

    async hasCertificateForPeriod(participantId, periodStart, periodEnd) {
      const startMs = Date.parse(periodStart);
      const endMs = Date.parse(periodEnd);
      return carbonCertificates.some(
        (c) =>
          c.participantId === Number(participantId) &&
          // Any overlap counts: the same kWh must never be certified twice.
          Date.parse(c.periodStart) <= endMs &&
          Date.parse(c.periodEnd) >= startMs,
      );
    },

    async insertCertificate(input) {
      const yyyymm = String(input.periodEnd).slice(0, 7).replace('-', '');
      const seq = String(nextCertId).padStart(3, '0');
      const row = {
        id: nextCertId,
        participantId: Number(input.participantId),
        zoneId: Number(input.zoneId),
        tariffPlanId: Number(input.tariffPlanId),
        certificateCode: input.certificateCode ?? `SG-CO2-${yyyymm}-${seq}`,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        verifiedGeneratedKwh: round3(input.verifiedGeneratedKwh),
        co2FactorKgPerKwh: round3(input.co2FactorKgPerKwh),
        co2OffsetKg: round3(input.verifiedGeneratedKwh * input.co2FactorKgPerKwh),
        issuedBy: Number(input.issuedBy),
        issuedAt: input.issuedAt,
      };
      nextCertId += 1;
      carbonCertificates.push(row);
      return enrichCert(row, await loadLookups());
    },

    async summarizeCertificatesByZone({ minOffsetKg = 0 } = {}) {
      // Models SQL: SELECT zone_id, COUNT(*), SUM(verified_generated_kwh), SUM(co2_offset_kg)
      //               FROM carbon_certificates GROUP BY zone_id HAVING SUM(co2_offset_kg) >= ?
      const { zoneById } = await loadLookups();
      const grouped = new Map();
      for (const c of carbonCertificates) {
        const entry = grouped.get(c.zoneId) ?? {
          zoneId: c.zoneId,
          certificateCount: 0,
          verifiedGeneratedMilli: 0,
          co2OffsetMilli: 0,
        };
        entry.certificateCount += 1;
        entry.verifiedGeneratedMilli += toMilliKwh(c.verifiedGeneratedKwh);
        entry.co2OffsetMilli += toMilliKwh(c.co2OffsetKg);
        grouped.set(c.zoneId, entry);
      }
      return [...grouped.values()]
        .map((e) => ({
          zoneId: e.zoneId,
          zoneName: zoneById.get(e.zoneId)?.name ?? `Zone #${e.zoneId}`,
          certificateCount: e.certificateCount,
          verifiedGeneratedKwh: fromMilliKwh(e.verifiedGeneratedMilli),
          co2OffsetKg: fromMilliKwh(e.co2OffsetMilli),
        }))
        .filter((row) => row.co2OffsetKg >= Number(minOffsetKg))
        .sort((a, b) => b.co2OffsetKg - a.co2OffsetKg || a.zoneId - b.zoneId);
    },

    async countIssuedCertificates() {
      return carbonCertificates.length;
    },
  };
}
