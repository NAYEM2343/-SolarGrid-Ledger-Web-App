import { bucketStart, formatIsoDate, listBuckets, periodLabel } from './reporting.dates.js';
import {
  COUNTED_TRADE_STATUS,
  LISTING_STATUSES,
  TRADE_STATUSES,
  VERIFIED_STATUS,
} from './reporting.constants.js';

/*
 * Rules that keep totals correct:
 *  1. Every fact table (readings, listings, ledger) is aggregated on its own.
 *     Results are merged by bucket/zone key afterwards, never by joining one-to-many tables.
 *  2. Energy is summed as integer milli-kWh and money as integer cents.
 *  3. Invalid or negative numbers count as 0 rather than producing NaN.
 */
const milli = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
};
const cents = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const kwh = (m) => m / 1000;
const money = (c) => c / 100;

const sameZone = (record, q) => !q.zoneId || String(record.zoneId) === q.zoneId;

function timestampIn(iso, q) {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= q.fromMs && t < q.toExclusiveMs ? t : null;
}

const seedBuckets = (q, make) =>
  new Map(listBuckets(q.fromMs, q.toExclusiveMs, q.groupBy).map((start) => [start, make()]));

const slot = (map, key, make) => {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
};

const energyFields = (b) => ({
  generatedKwh: kwh(b.gen),
  consumedKwh: kwh(b.con),
  surplusKwh: kwh(b.gen - b.con),
  readingCount: b.n,
});

const tradeFields = (b) => ({
  tradedKwh: kwh(b.kwh),
  settlementAmount: money(b.amt),
  tradeCount: b.n,
  averagePricePerKwh: b.kwh > 0 ? Math.round((b.amt / 100 / (b.kwh / 1000)) * 10000) / 10000 : null,
});

export function buildEnergySeries(readings, q) {
  const buckets = seedBuckets(q, () => ({ gen: 0, con: 0, n: 0 }));
  const total = { gen: 0, con: 0, n: 0 };
  for (const r of readings) {
    if (r.verificationStatus !== VERIFIED_STATUS || !sameZone(r, q)) continue;
    const t = timestampIn(r.readingAt, q);
    if (t === null) continue;
    const g = milli(r.generatedKwh);
    const c = milli(r.consumedKwh);
    const b = buckets.get(bucketStart(t, q.groupBy));
    b.gen += g; b.con += c; b.n += 1;
    total.gen += g; total.con += c; total.n += 1;
  }
  return {
    periods: [...buckets].map(([start, b]) => ({
      periodStart: formatIsoDate(start),
      periodLabel: periodLabel(start, q.groupBy),
      ...energyFields(b),
    })),
    totals: energyFields(total),
  };
}

export function buildTradeSeries(ledger, q) {
  const buckets = seedBuckets(q, () => ({ kwh: 0, amt: 0, n: 0 }));
  const total = { kwh: 0, amt: 0, n: 0 };
  for (const e of ledger) {
    if (e.status !== COUNTED_TRADE_STATUS || !sameZone(e, q)) continue;
    const t = timestampIn(e.executedAt, q);
    if (t === null) continue;
    const k = milli(e.quantityKwh);
    const a = cents(e.totalAmount);
    const b = buckets.get(bucketStart(t, q.groupBy));
    b.kwh += k; b.amt += a; b.n += 1;
    total.kwh += k; total.amt += a; total.n += 1;
  }
  return {
    periods: [...buckets].map(([start, b]) => ({
      periodStart: formatIsoDate(start),
      periodLabel: periodLabel(start, q.groupBy),
      ...tradeFields(b),
    })),
    totals: tradeFields(total),
  };
}

export function buildActivity(listings, ledger, q) {
  const buckets = seedBuckets(q, () => ({ n: 0, offered: 0 }));
  const listingStatus = new Map(LISTING_STATUSES.map((s) => [s, { n: 0, offered: 0, remaining: 0 }]));
  const tradeStatus = new Map(TRADE_STATUSES.map((s) => [s, { n: 0, kwh: 0, amt: 0 }]));
  const total = { listings: 0, offered: 0, trades: 0 };

  for (const l of listings) {
    if (!sameZone(l, q)) continue;
    const t = timestampIn(l.createdAt, q);
    if (t === null) continue;
    const offered = milli(l.quantityKwh);
    const b = buckets.get(bucketStart(t, q.groupBy));
    b.n += 1; b.offered += offered;
    const s = slot(listingStatus, String(l.status ?? 'unknown'), () => ({ n: 0, offered: 0, remaining: 0 }));
    s.n += 1; s.offered += offered; s.remaining += milli(l.remainingKwh);
    total.listings += 1; total.offered += offered;
  }

  for (const e of ledger) {
    if (!sameZone(e, q)) continue;
    if (timestampIn(e.executedAt, q) === null) continue;
    const s = slot(tradeStatus, String(e.status ?? 'unknown'), () => ({ n: 0, kwh: 0, amt: 0 }));
    s.n += 1; s.kwh += milli(e.quantityKwh); s.amt += cents(e.totalAmount);
    total.trades += 1;
  }

  return {
    listingPeriods: [...buckets].map(([start, b]) => ({
      periodStart: formatIsoDate(start),
      periodLabel: periodLabel(start, q.groupBy),
      listingsCreated: b.n,
      offeredKwh: kwh(b.offered),
    })),
    listingStatusSummary: [...listingStatus].map(([status, s]) => ({
      status, listingCount: s.n, offeredKwh: kwh(s.offered), remainingKwh: kwh(s.remaining),
    })),
    tradeStatusSummary: [...tradeStatus].map(([status, s]) => ({
      status, tradeCount: s.n, energyKwh: kwh(s.kwh), settlementAmount: money(s.amt),
    })),
    totals: { listingsCreated: total.listings, offeredKwh: kwh(total.offered), tradesRecorded: total.trades },
  };
}

export function buildZoneComparison({ zones, readings, listings, ledger }, q) {
  const energy = new Map();
  const trades = new Map();
  const listed = new Map();
  const tot = { gen: 0, con: 0, kwh: 0, amt: 0, trades: 0, listings: 0 };

  for (const r of readings) {
    if (r.verificationStatus !== VERIFIED_STATUS || timestampIn(r.readingAt, q) === null) continue;
    const e = slot(energy, r.zoneId, () => ({ gen: 0, con: 0, n: 0 }));
    const g = milli(r.generatedKwh); const c = milli(r.consumedKwh);
    e.gen += g; e.con += c; e.n += 1; tot.gen += g; tot.con += c;
  }
  for (const e of ledger) {
    if (e.status !== COUNTED_TRADE_STATUS || timestampIn(e.executedAt, q) === null) continue;
    const t = slot(trades, e.zoneId, () => ({ kwh: 0, amt: 0, n: 0 }));
    const k = milli(e.quantityKwh); const a = cents(e.totalAmount);
    t.kwh += k; t.amt += a; t.n += 1; tot.kwh += k; tot.amt += a; tot.trades += 1;
  }
  for (const l of listings) {
    if (timestampIn(l.createdAt, q) === null) continue;
    const s = slot(listed, l.zoneId, () => ({ n: 0, offered: 0 }));
    s.n += 1; s.offered += milli(l.quantityKwh); tot.listings += 1;
  }

  const names = new Map(zones.map((z) => [z.id, z.name]));
  const ids = new Set([...zones.map((z) => z.id), ...energy.keys(), ...trades.keys(), ...listed.keys()]);

  const rows = [...ids]
    .map((id) => {
      const e = energy.get(id) ?? { gen: 0, con: 0, n: 0 };
      const t = trades.get(id) ?? { kwh: 0, amt: 0, n: 0 };
      const l = listed.get(id) ?? { n: 0, offered: 0 };
      return {
        zoneId: id,
        zoneName: names.get(id) ?? 'Unknown zone',
        generatedKwh: kwh(e.gen),
        consumedKwh: kwh(e.con),
        surplusKwh: kwh(e.gen - e.con),
        tradedKwh: kwh(t.kwh),
        tradeCount: t.n,
        settlementAmount: money(t.amt),
        listingsCreated: l.n,
        offeredKwh: kwh(l.offered),
      };
    })
    .sort((a, b) => b.generatedKwh - a.generatedKwh || String(a.zoneId).localeCompare(String(b.zoneId)));

  return {
    zones: rows,
    totals: {
      generatedKwh: kwh(tot.gen),
      consumedKwh: kwh(tot.con),
      surplusKwh: kwh(tot.gen - tot.con),
      tradedKwh: kwh(tot.kwh),
      tradeCount: tot.trades,
      settlementAmount: money(tot.amt),
      listingsCreated: tot.listings,
    },
  };
}

/** Returns rows with the internal `id`; the service replaces it with an alias before responding. */
export function buildParticipantSummary({ participants, readings, listings, ledger }, q) {
  const people = new Map(
    participants.map((p) => [p.id, { id: p.id, gen: 0, con: 0, sold: 0, bought: 0, trades: 0, listed: 0, active: false }]),
  );

  for (const r of readings) {
    if (r.verificationStatus !== VERIFIED_STATUS || !sameZone(r, q) || timestampIn(r.readingAt, q) === null) continue;
    const p = people.get(r.participantId);
    if (!p) continue;
    p.gen += milli(r.generatedKwh); p.con += milli(r.consumedKwh); p.active = true;
  }
  for (const l of listings) {
    if (!sameZone(l, q) || timestampIn(l.createdAt, q) === null) continue;
    const p = people.get(l.sellerId);
    if (!p) continue;
    p.listed += 1; p.active = true;
  }
  for (const e of ledger) {
    if (e.status !== COUNTED_TRADE_STATUS || !sameZone(e, q) || timestampIn(e.executedAt, q) === null) continue;
    const m = milli(e.quantityKwh);
    const seller = people.get(e.sellerId);
    const buyer = people.get(e.buyerId);
    if (seller) { seller.sold += m; seller.trades += 1; seller.active = true; }
    if (buyer) { buyer.bought += m; buyer.trades += 1; buyer.active = true; }
  }

  return [...people.values()]
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      generatedKwh: kwh(p.gen),
      consumedKwh: kwh(p.con),
      surplusKwh: kwh(p.gen - p.con),
      soldKwh: kwh(p.sold),
      boughtKwh: kwh(p.bought),
      completedTrades: p.trades,
      listingsCreated: p.listed,
    }))
    .sort((a, b) => b.generatedKwh - a.generatedKwh || String(a.id).localeCompare(String(b.id)));
}
