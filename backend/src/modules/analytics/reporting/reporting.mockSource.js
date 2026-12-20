const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const ZONES = [
  { id: 'zone-north', name: 'North Ridge' },
  { id: 'zone-river', name: 'Riverside' },
  { id: 'zone-market', name: 'Market Quarter' },
  { id: 'zone-campus', name: 'Campus Edge' },
];

// displayName exists only to prove it is never returned by the analytics API.
const PARTICIPANTS = [
  { id: 'p-101', displayName: 'Demo Household 1', zoneId: 'zone-north', capacityKw: 1.8, baseLoadKwh: 6 },
  { id: 'p-102', displayName: 'Demo Household 2', zoneId: 'zone-north', capacityKw: 0, baseLoadKwh: 8 },
  { id: 'p-103', displayName: 'Demo Household 3', zoneId: 'zone-river', capacityKw: 2.4, baseLoadKwh: 7 },
  { id: 'p-104', displayName: 'Demo Household 4', zoneId: 'zone-river', capacityKw: 1.2, baseLoadKwh: 5 },
  { id: 'p-105', displayName: 'Demo Shop 5', zoneId: 'zone-market', capacityKw: 3.0, baseLoadKwh: 14 },
  { id: 'p-106', displayName: 'Demo Household 6', zoneId: 'zone-market', capacityKw: 0, baseLoadKwh: 9 },
  { id: 'p-107', displayName: 'Demo Hall 7', zoneId: 'zone-campus', capacityKw: 2.0, baseLoadKwh: 10 },
  { id: 'p-108', displayName: 'Demo Household 8', zoneId: 'zone-campus', capacityKw: 0, baseLoadKwh: 6 },
];

/** Deterministic fictional data ending on the anchor date, so the default 30-day view is never empty. */
export function createMockReportingSource({ anchor = new Date(), days = 120, seed = 2026 } = {}) {
  const rand = rng(seed);
  const end = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate());
  const start = end - (days - 1) * DAY_MS;
  const sellers = PARTICIPANTS.filter((p) => p.capacityKw > 0);
  const readings = [];
  const listings = [];
  const ledger = [];
  let rid = 1, lid = 1, tid = 1;

  for (let d = 0; d < days; d += 1) {
    const day = start + d * DAY_MS;
    const sun = Math.max(0.5, 4.2 + 1.6 * Math.sin(d / 11) + (rand() - 0.5));

    for (const p of PARTICIPANTS) {
      const roll = rand();
      readings.push({
        id: `r-${rid++}`,
        participantId: p.id,
        zoneId: p.zoneId,
        readingAt: new Date(day + 12 * HOUR_MS).toISOString(),
        generatedKwh: p.capacityKw > 0 ? round(p.capacityKw * sun * (0.8 + rand() * 0.3), 3) : 0,
        consumedKwh: round(p.baseLoadKwh * (0.85 + rand() * 0.35), 3),
        verificationStatus: roll < 0.06 ? 'pending' : roll < 0.08 ? 'rejected' : 'verified',
      });
    }

    const tradesToday = Math.floor(rand() * 3);
    for (let i = 0; i < tradesToday; i += 1) {
      const seller = sellers[Math.floor(rand() * sellers.length)];
      const buyers = PARTICIPANTS.filter((p) => p.id !== seller.id);
      const buyer = buyers[Math.floor(rand() * buyers.length)];
      const qty = round(2 + rand() * 6, 3);
      const price = round(0.1 + rand() * 0.08, 2);
      const roll = rand();
      const partial = rand() < 0.2;
      const createdAt = day + (8 + rand() * 3) * HOUR_MS;
      const executedAt = createdAt + (2 + rand() * 5) * HOUR_MS;
      const listingId = `l-${lid++}`;
      listings.push({
        id: listingId, sellerId: seller.id, zoneId: seller.zoneId,
        quantityKwh: partial ? round(qty + 2, 3) : qty, remainingKwh: partial ? 2 : 0,
        pricePerKwh: price, status: partial ? 'partially_filled' : 'filled',
        createdAt: new Date(createdAt).toISOString(),
      });
      ledger.push({
        id: `t-${tid++}`, listingId, sellerId: seller.id, buyerId: buyer.id, zoneId: seller.zoneId,
        quantityKwh: qty, pricePerKwh: price, totalAmount: round(qty * price, 2),
        status: roll < 0.08 ? 'reversed' : roll < 0.13 ? 'disputed' : 'completed',
        executedAt: new Date(executedAt).toISOString(),
      });
    }

    if (d % 3 === 0) {
      const seller = sellers[Math.floor(rand() * sellers.length)];
      const qty = round(3 + rand() * 7, 3);
      const statuses = ['open', 'cancelled', 'expired'];
      listings.push({
        id: `l-${lid++}`, sellerId: seller.id, zoneId: seller.zoneId, quantityKwh: qty, remainingKwh: qty,
        pricePerKwh: round(0.1 + rand() * 0.08, 2), status: statuses[Math.floor(rand() * 3)],
        createdAt: new Date(day + 9 * HOUR_MS).toISOString(),
      });
    }
  }

  return {
    isDemo: true,
    getZones: async () => ZONES,
    getParticipants: async () => PARTICIPANTS,
    getReadings: async () => readings,
    getListings: async () => listings,
    getLedgerEntries: async () => ledger,
  };
}
