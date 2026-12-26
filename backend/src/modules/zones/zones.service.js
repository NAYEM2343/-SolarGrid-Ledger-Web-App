import { KWH_UNIT } from '../../shared/constants.js';
import { subtractKwh, sumKwh } from '../../shared/energy.js';
import { NotFoundError } from '../../shared/errors.js';
import { toUtcRange } from '../../shared/validation.js';

export function createZonesService(
  repository,
  { operationsRepository = null, clock = () => new Date() } = {},
) {
  const sourceMeta = () => ({
    dataSource: repository.dataSource,
    isDemoData: repository.isDemoData,
  });

  return {
    async listZones() {
      const zones = await repository.listZones();
      return { data: zones, meta: { count: zones.length, ...sourceMeta() } };
    },

    async updateZoneStatus(id, gridStatus, actor = null) {
      const existing = await repository.getZoneById(id);
      if (!existing) throw new NotFoundError(`Zone ${id} was not found.`);
      const updated = await repository.updateZoneStatus(id, gridStatus);
      if (!updated) throw new NotFoundError(`Zone ${id} was not found.`);

      if (operationsRepository && existing.gridStatus !== gridStatus) {
        const eventType =
          gridStatus === 'offline'
            ? 'OUTAGE'
            : gridStatus === 'degraded'
              ? 'DEGRADATION'
              : 'RESTORED';
        const severity =
          gridStatus === 'offline' ? 'high' : gridStatus === 'degraded' ? 'medium' : 'low';
        await operationsRepository.createMaintenanceLog({
          zoneId: id,
          meterId: null,
          loggedBy: actor?.id ?? 10,
          eventType,
          severity,
          notes: `Zone "${updated.name}" status changed: ${existing.gridStatus} -> ${gridStatus}.`,
          startedAt: clock().toISOString(),
        });
      }

      return { data: updated, meta: sourceMeta() };
    },

    // Zone-level energy summary plus overall totals for the same filters.
    //
    // Readings are aggregated per zone first (one table, no joins); zone
    // details and participant counts are looked up separately and merged by
    // zone id. Overall totals are the sum of the zone rows, so the zone cards
    // and the headline totals can never disagree.
    async getSummary(filters) {
      if (filters.zoneId !== undefined) {
        const zone = await repository.getZoneById(filters.zoneId);
        if (!zone) throw new NotFoundError(`Zone ${filters.zoneId} was not found.`);
      }

      const range = toUtcRange(filters);
      const [zones, participantCounts, aggregates] = await Promise.all([
        repository.listZones(),
        repository.countParticipantsByZone(),
        repository.aggregateReadingsByZone({
          zoneId: filters.zoneId,
          range,
          status: filters.status,
        }),
      ]);

      const aggregateByZone = new Map(aggregates.map((entry) => [entry.zoneId, entry]));
      const selectedZones =
        filters.zoneId === undefined ? zones : zones.filter((zone) => zone.id === filters.zoneId);

      // Zones with no readings in the period still appear, with zero energy.
      const zoneSummaries = selectedZones.map((zone) => {
        const aggregate = aggregateByZone.get(zone.id);
        const generatedKwh = aggregate?.generatedKwh ?? 0;
        const consumedKwh = aggregate?.consumedKwh ?? 0;
        return {
          zoneId: zone.id,
          name: zone.name,
          location: zone.location,
          capacityKw: zone.capacityKw,
          gridStatus: zone.gridStatus,
          participantCount: participantCounts.get(zone.id) ?? 0,
          readingCount: aggregate?.readingCount ?? 0,
          generatedKwh,
          consumedKwh,
          surplusKwh: subtractKwh(generatedKwh, consumedKwh),
        };
      });

      const generatedKwh = sumKwh(zoneSummaries.map((zone) => zone.generatedKwh));
      const consumedKwh = sumKwh(zoneSummaries.map((zone) => zone.consumedKwh));

      const firstTimes = aggregates.map((entry) => entry.firstReadingAt).filter(Boolean);
      const lastTimes = aggregates.map((entry) => entry.lastReadingAt).filter(Boolean);

      return {
        data: {
          period: {
            from: filters.from ?? null,
            to: filters.to ?? null,
            firstReadingAt: firstTimes.length > 0 ? firstTimes.reduce((a, b) => (a < b ? a : b)) : null,
            lastReadingAt: lastTimes.length > 0 ? lastTimes.reduce((a, b) => (a > b ? a : b)) : null,
          },
          totals: {
            generatedKwh,
            consumedKwh,
            surplusKwh: subtractKwh(generatedKwh, consumedKwh),
            readingCount: zoneSummaries.reduce((total, zone) => total + zone.readingCount, 0),
            participantCount: zoneSummaries.reduce((total, zone) => total + zone.participantCount, 0),
            zoneCount: zoneSummaries.length,
          },
          zones: zoneSummaries,
        },
        meta: {
          unit: KWH_UNIT,
          filters: {
            zoneId: filters.zoneId ?? null,
            from: filters.from ?? null,
            to: filters.to ?? null,
            status: filters.status ?? null,
          },
          ...sourceMeta(),
        },
      };
    },
  };
}
