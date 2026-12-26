import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { sendSuccess } from '../../shared/httpResponse.js';

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const roundKwh = (v) => Math.round(toNum(v) * 1000) / 1000;

/**
 * Mounted at /api/admin.
 *   GET /overview   operator-only platform KPI snapshot
 */
export function createAdminRouter({
  energyRepository,
  marketplaceRepository,
  operationsRepository = null,
  tradeStore = null,
  dbPool = null,
  identity,
  clock = () => new Date(),
}) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: energyRepository.dataSource,
    isDemoData: energyRepository.isDemoData,
  });

  async function computeOverview() {
    if (energyRepository.dataSource === 'mysql' && dbPool) {
      const [[[readingRow]], [[zoneRow]], [[partRow]], [[listingRow]], [[ledgerRow]]] =
        await Promise.all([
          dbPool.query(
            `SELECT COALESCE(SUM(verification_status = 'unverified'), 0) AS pending_verifications,
                    COALESCE(SUM(CASE WHEN verification_status = 'verified' THEN generated_kwh - consumed_kwh ELSE 0 END), 0) AS total_verified_surplus_kwh
               FROM meter_readings`,
          ),
          dbPool.query(
            `SELECT COUNT(*) AS total_zones,
                    COALESCE(SUM(grid_status = 'online'), 0) AS online_zones
               FROM microgrid_zones`,
          ),
          dbPool.query(
            `SELECT COUNT(*) AS total_participants,
                    COALESCE(SUM(is_active = 1), 0) AS active_participants
               FROM participants`,
          ),
          dbPool.query(
            `SELECT COUNT(*) AS open_listings
               FROM vw_marketplace_active_listings
              WHERE effective_status = 'open'`,
          ),
          dbPool.query(
            `SELECT COALESCE(SUM(effective_status = 'completed'), 0) AS completed_trades,
                    COALESCE(SUM(effective_status = 'reversed'), 0) AS reversed_trades
               FROM vw_energy_ledger_enriched
              WHERE entry_type = 'P2P_TRADE'`,
          ),
        ]);

      return {
        pendingVerifications: Math.trunc(toNum(readingRow?.pending_verifications)),
        totalZones: Math.trunc(toNum(zoneRow?.total_zones)),
        onlineZones: Math.trunc(toNum(zoneRow?.online_zones)),
        totalParticipants: Math.trunc(toNum(partRow?.total_participants)),
        activeParticipants: Math.trunc(toNum(partRow?.active_participants)),
        openListings: Math.trunc(toNum(listingRow?.open_listings)),
        completedTrades: Math.trunc(toNum(ledgerRow?.completed_trades)),
        reversedTrades: Math.trunc(toNum(ledgerRow?.reversed_trades)),
        totalVerifiedSurplusKwh: roundKwh(readingRow?.total_verified_surplus_kwh),
        activeSmartMeters: 0,
        openMaintenanceLogs: 0,
        openDisputes: 0,
        issuedCertificates: 0,
      };
    }

    const [
      zones,
      participants,
      readingsRes,
      listingsRes,
      activeSmartMeters,
      openMaintenanceLogs,
      openDisputes,
      issuedCertificates,
    ] = await Promise.all([
      energyRepository.listZones(),
      energyRepository.listParticipants(),
      energyRepository.findReadings({ page: 1, limit: 1_000_000 }),
      marketplaceRepository
        ? marketplaceRepository.findListings({ page: 1, limit: 1_000_000, now: clock() })
        : Promise.resolve({ items: [] }),
      operationsRepository ? operationsRepository.countActiveMeters() : Promise.resolve(0),
      operationsRepository ? operationsRepository.countOpenMaintenanceLogs() : Promise.resolve(0),
      operationsRepository ? operationsRepository.countOpenDisputes() : Promise.resolve(0),
      operationsRepository ? operationsRepository.countIssuedCertificates() : Promise.resolve(0),
    ]);

    let pendingVerifications = 0;
    let verifiedSurplusMilli = 0;
    for (const r of readingsRes.items) {
      if (r.verificationStatus === 'unverified') {
        pendingVerifications += 1;
      } else if (r.verificationStatus === 'verified') {
        verifiedSurplusMilli += Math.round((toNum(r.generatedKwh) - toNum(r.consumedKwh)) * 1000);
      }
    }

    const ledgerEntries = tradeStore
      ? tradeStore.read((tx) => tx.ledger.forActor(null))
      : [];
    let completedTrades = 0;
    let reversedTrades = 0;
    for (const e of ledgerEntries) {
      if (e.entryType && e.entryType !== 'P2P_TRADE') continue;
      if (e.status === 'reversed') reversedTrades += 1;
      else if (e.status === 'completed' || !e.status) completedTrades += 1;
    }

    return {
      pendingVerifications,
      totalZones: zones.length,
      onlineZones: zones.filter((z) => z.gridStatus === 'online').length,
      totalParticipants: participants.length,
      activeParticipants: participants.filter((p) => p.isActive !== false && p.isActive !== 0).length,
      openListings: listingsRes.items.filter((l) => l.status === 'open').length,
      completedTrades,
      reversedTrades,
      totalVerifiedSurplusKwh: verifiedSurplusMilli / 1000,
      activeSmartMeters,
      openMaintenanceLogs,
      openDisputes,
      issuedCertificates,
    };
  }

  router.get(
    '/overview',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (_req, res) => {
      const overview = await computeOverview();
      sendSuccess(res, { data: overview, meta: sourceMeta() });
    }),
  );

  return router;
}
