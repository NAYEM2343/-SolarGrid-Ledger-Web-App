import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReportQuery } from '../../modules/analytics/reporting/reporting.query.js';
import { bucketStart, listBuckets, formatIsoDate } from '../../modules/analytics/reporting/reporting.dates.js';
import {
  buildActivity, buildEnergySeries, buildParticipantSummary, buildTradeSeries, buildZoneComparison,
} from '../../modules/analytics/reporting/reporting.aggregations.js';
import { LISTING_STATUSES } from '../../modules/analytics/reporting/reporting.constants.js';
import { createReportingService } from '../../modules/analytics/reporting/reporting.service.js';

const NOW = new Date('2026-12-20T10:00:00Z');
const q = (query) => parseReportQuery(query, { now: NOW });
const reading = (at, gen, over = {}) => ({
  id: 'r', participantId: 'p1', zoneId: 'z1', readingAt: at,
  generatedKwh: gen, consumedKwh: 0, verificationStatus: 'verified', ...over,
});
const trade = (at, kwh, amount, over = {}) => ({
  id: 't', listingId: 'l', sellerId: 'p1', buyerId: 'p2', zoneId: 'z1',
  quantityKwh: kwh, pricePerKwh: 0.1, totalAmount: amount, status: 'completed', executedAt: at, ...over,
});
const listing = (at, kwh, over = {}) => ({
  id: 'l', sellerId: 'p1', zoneId: 'z1', quantityKwh: kwh, remainingKwh: kwh, status: 'open', createdAt: at, ...over,
});

test('date range boundaries (Asia/Dhaka): from-day start included, day after to excluded', () => {
  const readings = [
    reading('2026-11-30T17:59:59.999Z', 1), // 2026-11-30 23:59:59.999 Dhaka time (excluded)
    reading('2026-11-30T18:00:00.000Z', 2), // 2026-12-01 00:00:00.000 Dhaka time (included)
    reading('2026-12-03T17:59:59.999Z', 4), // 2026-12-03 23:59:59.999 Dhaka time (included)
    reading('2026-12-03T18:00:00.000Z', 8), // 2026-12-04 00:00:00.000 Dhaka time (excluded)
  ];
  const r = buildEnergySeries(readings, q({ from: '2026-12-01', to: '2026-12-03' }));
  assert.equal(r.totals.generatedKwh, 6);
  assert.deepEqual(r.periods.map((p) => p.generatedKwh), [2, 0, 4]);
});

test('week buckets start on Monday and a Sunday belongs to the previous Monday', () => {
  assert.equal(formatIsoDate(bucketStart(Date.parse('2026-12-20T12:00:00Z'), 'week')), '2026-12-14');
  const r = buildEnergySeries([reading('2026-12-20T05:00:00Z', 3)], q({ from: '2026-12-20', to: '2026-12-21', groupBy: 'week' }));
  assert.deepEqual(r.periods.map((p) => p.periodStart), ['2026-12-14', '2026-12-21']);
  assert.deepEqual(r.periods.map((p) => p.generatedKwh), [3, 0]);
});

test('month buckets cross a year boundary', () => {
  const p = q({ from: '2026-12-15', to: '2027-01-10', groupBy: 'month' });
  assert.deepEqual(listBuckets(p.fromMs, p.toExclusiveMs, 'month').map(formatIsoDate), ['2026-12-01', '2027-01-01']);
});

test('empty period returns zero-filled buckets, zero totals and null average price', () => {
  const e = buildEnergySeries([], q({ from: '2026-12-01', to: '2026-12-07' }));
  assert.equal(e.periods.length, 7);
  assert.ok(e.periods.every((p) => p.generatedKwh === 0 && p.readingCount === 0));
  assert.deepEqual(e.totals, { generatedKwh: 0, consumedKwh: 0, surplusKwh: 0, readingCount: 0 });
  const t = buildTradeSeries([], q({ from: '2026-12-01', to: '2026-12-07' }));
  assert.equal(t.totals.averagePricePerKwh, null);
  assert.equal(t.totals.tradeCount, 0);
});

test('unverified readings are excluded and surplus can be negative', () => {
  const r = buildEnergySeries(
    [
      reading('2026-12-01T10:00:00Z', 5, { consumedKwh: 9 }),
      reading('2026-12-01T11:00:00Z', 100, { verificationStatus: 'unverified' }),
    ],
    q({ from: '2026-12-01', to: '2026-12-01' }),
  );
  assert.equal(r.totals.generatedKwh, 5);
  assert.equal(r.totals.surplusKwh, -4);
});

test('decimal sums are exact (0.1 + 0.2 = 0.3)', () => {
  const r = buildEnergySeries(
    [reading('2026-12-01T01:00:00Z', 0.1), reading('2026-12-01T02:00:00Z', 0.2)],
    q({ from: '2026-12-01', to: '2026-12-01' }),
  );
  assert.equal(r.totals.generatedKwh, 0.3);
});

test('only completed trades count as traded energy; status summary lists every status', () => {
  const ledger = [
    trade('2026-12-01T10:00:00Z', 5, 0.5),
    trade('2026-12-01T11:00:00Z', 7, 0.7, { status: 'reversed' }),
    trade('2026-12-01T12:00:00Z', 3, 0.3, { status: 'disputed' }),
  ];
  const range = q({ from: '2026-12-01', to: '2026-12-01' });
  assert.equal(buildTradeSeries(ledger, range).totals.tradedKwh, 5);
  const a = buildActivity([], ledger, range);
  assert.deepEqual(a.tradeStatusSummary.map((s) => [s.status, s.tradeCount]), [
    ['completed', 1], ['reversed', 1], ['disputed', 1],
  ]);
  assert.equal(a.listingStatusSummary.length, LISTING_STATUSES.length); // zero-filled known statuses
});

test('zone comparison does not multiply totals when a zone has many trades and listings', () => {
  const zones = [{ id: 'z1', name: 'One' }, { id: 'z2', name: 'Two' }];
  const readings = [
    reading('2026-12-01T10:00:00Z', 10), reading('2026-12-01T11:00:00Z', 5),
    reading('2026-12-01T12:00:00Z', 3, { zoneId: 'z2' }),
  ];
  const ledger = [
    trade('2026-12-01T10:00:00Z', 2, 0.2), trade('2026-12-01T11:00:00Z', 3, 0.3), trade('2026-12-01T12:00:00Z', 4, 0.4),
  ];
  const listings = [listing('2026-12-01T09:00:00Z', 5), listing('2026-12-01T09:30:00Z', 6)];
  const range = q({ from: '2026-12-01', to: '2026-12-01' });
  const { zones: rows, totals } = buildZoneComparison({ zones, readings, listings, ledger }, range);
  const z1 = rows.find((r) => r.zoneId === 'z1');
  assert.equal(z1.generatedKwh, 15);
  assert.equal(z1.tradedKwh, 9);
  assert.equal(z1.tradeCount, 3);
  assert.equal(z1.listingsCreated, 2);
  // reconciles with the other endpoints' totals
  assert.equal(totals.generatedKwh, buildEnergySeries(readings, range).totals.generatedKwh);
  assert.equal(totals.tradedKwh, buildTradeSeries(ledger, range).totals.tradedKwh);
});

test('records for a zone missing from the zone list are shown as Unknown zone, not dropped', () => {
  const { zones } = buildZoneComparison(
    { zones: [], readings: [reading('2026-12-01T10:00:00Z', 4, { zoneId: 'zx' })], listings: [], ledger: [] },
    q({ from: '2026-12-01', to: '2026-12-01' }),
  );
  assert.equal(zones[0].zoneName, 'Unknown zone');
  assert.equal(zones[0].generatedKwh, 4);
});

test('zone filter applies to energy series', () => {
  const r = buildEnergySeries(
    [reading('2026-12-01T10:00:00Z', 4), reading('2026-12-01T10:00:00Z', 9, { zoneId: 'z2' })],
    q({ from: '2026-12-01', to: '2026-12-01', zoneId: 'z2' }),
  );
  assert.equal(r.totals.generatedKwh, 9);
});

test('query validation rejects bad input with field details', () => {
  const bad = [
    { from: '2026-12-05', to: '2026-12-01' },
    { from: '2026-02-31' },
    { from: '12/01/2026' },
    { from: '2025-01-01', to: '2026-12-20' },
    { groupBy: 'year' },
    { groupBy: ['day', 'week'] },
    { zoneId: 'bad id!' },
    { limit: '0' },
    { limit: '500' },
  ];
  for (const query of bad) {
    assert.throws(() => q(query), (e) => e.code === 'VALIDATION_ERROR' && e.status === 400 && e.details.length > 0, JSON.stringify(query));
  }
});

test('query defaults to the last 30 UTC days, grouped by day', () => {
  const p = q({});
  assert.equal(p.to, '2026-12-20');
  assert.equal(p.from, '2026-11-21');
  assert.equal(p.groupBy, 'day');
});

// ---- service / privacy ----
const zones = [{ id: 'z1', name: 'One' }];
const participants = [
  { id: 'p1', displayName: 'Demo Household 1', zoneId: 'z1', email: 'x@example.test', walletBalance: 99 },
  { id: 'p2', displayName: 'Demo Household 2', zoneId: 'z1', email: 'y@example.test', walletBalance: 12 },
];
const source = {
  isDemo: true,
  getZones: async () => zones,
  getParticipants: async () => participants,
  getReadings: async () => [
    reading('2026-12-01T10:00:00Z', 5), reading('2026-12-01T10:00:00Z', 7, { participantId: 'p2' }),
  ],
  getListings: async () => [],
  getLedgerEntries: async () => [trade('2026-12-01T10:00:00Z', 2, 0.2)],
};
const service = createReportingService({ source, now: () => NOW, aliasSalt: 'test-salt' });
const range = q({ from: '2026-12-01', to: '2026-12-01' });

test('operator sees aliased rows only; no names, ids, emails or balances leak', async () => {
  const { data, meta } = await service.getParticipantSummary(range, { role: 'operator' });
  assert.equal(data.participants.length, 2);
  const allowed = ['participantRef', 'generatedKwh', 'consumedKwh', 'surplusKwh', 'soldKwh', 'boughtKwh', 'completedTrades', 'listingsCreated'];
  for (const row of data.participants) assert.deepEqual(Object.keys(row).sort(), [...allowed].sort());
  const json = JSON.stringify({ data, meta });
  for (const secret of ['Demo Household', 'example.test', 'walletBalance', '"p1"', '"p2"']) {
    assert.ok(!json.includes(secret), `leaked ${secret}`);
  }
  assert.equal(meta.demoData, true);
  assert.equal(meta.scope, 'all-participants-aliased');
});

test('participant viewer receives only their own row', async () => {
  const { data, meta } = await service.getParticipantSummary(range, { role: 'participant', participantId: 'p2' });
  assert.equal(data.participants.length, 1);
  assert.equal(data.participants[0].participantRef, service.alias('p2'));
  assert.equal(meta.scope, 'self-only');
});

test('participant without identity and unknown roles are forbidden', async () => {
  await assert.rejects(service.getParticipantSummary(range, { role: 'participant', participantId: null }), (e) => e.code === 'FORBIDDEN');
  await assert.rejects(service.getParticipantSummary(range, { role: 'guest' }), (e) => e.code === 'FORBIDDEN');
  await assert.rejects(service.getParticipantSummary(range, null), (e) => e.code === 'FORBIDDEN');
});

test('limit truncates operator results and sets meta.truncated', async () => {
  const { data, meta } = await service.getParticipantSummary(q({ from: '2026-12-01', to: '2026-12-01', limit: '1' }), { role: 'operator' });
  assert.equal(data.participants.length, 1);
  assert.equal(meta.truncated, true);
});

test('unknown zoneId returns NOT_FOUND', async () => {
  await assert.rejects(service.getEnergy(q({ zoneId: 'nope' })), (e) => e.code === 'NOT_FOUND' && e.status === 404);
});

test('participant summary builder ignores records for unknown participants', () => {
  const rows = buildParticipantSummary(
    { participants: [], readings: [reading('2026-12-01T10:00:00Z', 3)], listings: [], ledger: [] },
    range,
  );
  assert.deepEqual(rows, []);
});
