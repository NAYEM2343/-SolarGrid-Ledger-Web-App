import { BD_TIME_ZONE } from '../../../config/bdAssumptions.js';
import { createHash } from 'node:crypto';
import {
  buildActivity,
  buildEnergySeries,
  buildParticipantSummary,
  buildTradeSeries,
  buildZoneComparison,
} from './reporting.aggregations.js';
import { BASIS, DEMO_LABEL, UNITS } from './reporting.constants.js';
import { forbiddenError, notFoundError } from './reporting.errors.js';

/**
 * `source` interface (async): getZones, getParticipants, getReadings(q), getListings(q), getLedgerEntries(q).
 * Optional `source.isDemo === false` turns the demo label off. The MySQL phase can implement the same
 * interface, or push aggregation into SQL while keeping these response shapes.
 */
export function createReportingService({
  source,
  now = () => new Date(),
  aliasSalt = process.env.REPORTING_ALIAS_SALT ?? 'solargrid-demo',
}) {
  const isDemo = source.isDemo !== false;

  const alias = (id) =>
    `P-${createHash('sha256').update(`${aliasSalt}:${id}`).digest('hex').slice(0, 6).toUpperCase()}`;

  const meta = (q, basis, extra = {}) => ({
    demoData: isDemo,
    demoLabel: isDemo ? DEMO_LABEL : null,
    from: q.from,
    to: q.to,
    groupBy: q.groupBy,
    zoneId: q.zoneId,
    timezone: BD_TIME_ZONE,
    timezoneLabel: 'Dhaka time',
    units: UNITS,
    basis,
    generatedAt: now().toISOString(),
    ...extra,
  });

  async function assertZoneExists(q) {
    if (!q.zoneId) return;
    const zones = await source.getZones();
    if (!zones.some((z) => String(z.id) === q.zoneId)) throw notFoundError('Zone not found.');
  }

  return {
    alias,

    async getEnergy(q) {
      await assertZoneExists(q);
      const readings = await source.getReadings(q);
      return { data: buildEnergySeries(readings, q), meta: meta(q, BASIS.energy) };
    },

    async getTrades(q) {
      await assertZoneExists(q);
      const ledger = await source.getLedgerEntries(q);
      return { data: buildTradeSeries(ledger, q), meta: meta(q, BASIS.trades) };
    },

    async getActivity(q) {
      await assertZoneExists(q);
      const [listings, ledger] = await Promise.all([source.getListings(q), source.getLedgerEntries(q)]);
      return { data: buildActivity(listings, ledger, q), meta: meta(q, BASIS.activity) };
    },

    async getZoneComparison(q) {
      const [zones, readings, listings, ledger] = await Promise.all([
        source.getZones(), source.getReadings(q), source.getListings(q), source.getLedgerEntries(q),
      ]);
      const scoped = { ...q, zoneId: null };
      return {
        data: buildZoneComparison({ zones, readings, listings, ledger }, scoped),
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
      await assertZoneExists(q);

      const [participants, readings, listings, ledger] = await Promise.all([
        source.getParticipants(), source.getReadings(q), source.getListings(q), source.getLedgerEntries(q),
      ]);
      let rows = buildParticipantSummary({ participants, readings, listings, ledger }, q);

      let truncated = false;
      if (viewer.role === 'participant') {
        rows = rows.filter((r) => String(r.id) === String(viewer.participantId));
      } else if (rows.length > q.limit) {
        truncated = true;
        rows = rows.slice(0, q.limit);
      }

      return {
        data: { participants: rows.map(({ id, ...metrics }) => ({ participantRef: alias(id), ...metrics })) },
        meta: meta(q, BASIS.participants, {
          groupBy: null,
          scope: viewer.role === 'participant' ? 'self-only' : 'all-participants-aliased',
          truncated,
        }),
      };
    },
  };
}
