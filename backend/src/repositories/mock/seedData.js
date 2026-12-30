// DEMONSTRATION DATA ONLY.
//
// Everything here is fictional and generated deterministically at start-up:
// the same readings every run, no randomness from the clock, and no link to
// any real meter. The API labels responses from this data with
// meta.isDemoData = true and the UI shows a "demonstration data" notice.
//
// Balances and Operator #10 (Kamal Sarker) match database/seed/01_seed_demo_data.sql.

import { BD_ZONES } from '../../config/bdAssumptions.js';

const FIRST_DAY = Date.UTC(2026, 10, 21); // 2026-11-21
const DAY_COUNT = 28; // through 2026-12-18
const LAST_VERIFIED_DAY = '2026-12-15'; // later readings are still unverified

const ZONES = BD_ZONES.map((z) => ({ ...z }));

// `profile` values drive the deterministic daily seed generator (~1,200 kWh/kWp/year average,
// i.e. ~3.29 kWh/kWp/day after the average cloud factor ~0.675).
// `openingBalance` / `walletBalance` match database/seed/01_seed_demo_data.sql.
const PEOPLE = [
  { id: 1, name: 'Amina Rahman', email: 'amina.rahman@example.test', role: 'prosumer', zoneId: 1, openingBalance: 400.0, walletBalance: 538.75, isActive: true, profile: { ratedKw: 5.0, gen: 24.3, use: 11, battery: true } },
  { id: 2, name: 'Tariq Hossain', email: 'tariq.hossain@example.test', role: 'prosumer', zoneId: 1, openingBalance: 350.0, walletBalance: 304.91, isActive: true, profile: { ratedKw: 6.0, gen: 29.2, use: 14, battery: true } },
  { id: 3, name: 'Selina Karim', email: 'selina.karim@example.test', role: 'consumer', zoneId: 1, openingBalance: 200.0, walletBalance: 106.34, isActive: true, profile: { ratedKw: 0.0, gen: 0, use: 10, battery: false } },
  { id: 4, name: 'Imran Chowdhury', email: 'imran.chowdhury@example.test', role: 'prosumer', zoneId: 2, openingBalance: 300.0, walletBalance: 300.0, isActive: true, profile: { ratedKw: 6.5, gen: 31.7, use: 15, battery: true } },
  { id: 5, name: 'Farah Ahmed', email: 'farah.ahmed@example.test', role: 'prosumer', zoneId: 2, openingBalance: 220.0, walletBalance: 220.0, isActive: true, profile: { ratedKw: 3.5, gen: 17.0, use: 16, battery: false } },
  { id: 6, name: 'Jahid Mondal', email: 'jahid.mondal@example.test', role: 'consumer', zoneId: 2, openingBalance: 150.0, walletBalance: 150.0, isActive: true, profile: { ratedKw: 0.0, gen: 0, use: 22, battery: false } },
  { id: 7, name: 'Nusrat Jahan', email: 'nusrat.jahan@example.test', role: 'prosumer', zoneId: 3, openingBalance: 280.0, walletBalance: 424.0, isActive: true, profile: { ratedKw: 8.0, gen: 39.0, use: 18, battery: true } },
  { id: 8, name: 'Rafiq Uddin', email: 'rafiq.uddin@example.test', role: 'prosumer', zoneId: 3, openingBalance: 260.0, walletBalance: 173.6, isActive: true, profile: { ratedKw: 5.5, gen: 26.8, use: 13, battery: false } },
  { id: 9, name: 'Mitu Akter', email: 'mitu.akter@example.test', role: 'consumer', zoneId: 3, openingBalance: 60.0, walletBalance: 2.4, isActive: true, profile: { ratedKw: 0.0, gen: 0, use: 8, battery: false } },
  { id: 10, name: 'Kamal Sarker', email: 'kamal.sarker@example.test', role: 'operator', zoneId: 1, openingBalance: 0.0, walletBalance: 0.0, isActive: true, profile: null },
];

// Small deterministic PRNG (mulberry32) so the seed never changes.
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (value) => Math.round(value * 100) / 100;

export function buildSeedData() {
  const random = createRandom(20261219);
  const readings = [];
  let nextId = 1;

  for (let dayIndex = 0; dayIndex < DAY_COUNT; dayIndex += 1) {
    const date = new Date(FIRST_DAY + dayIndex * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const weather = 0.35 + 0.65 * random(); // shared cloud-cover factor for the day

    for (const person of PEOPLE) {
      if (!person.profile) continue; // operators do not own meters
      const { gen, use, battery } = person.profile;
      const generatedKwh = gen === 0 ? 0 : round2(gen * weather * (0.9 + 0.2 * random()));
      const consumedKwh = round2(use * (0.85 + 0.3 * random()));
      const isVerified = date <= LAST_VERIFIED_DAY;
      const nextDay = new Date(FIRST_DAY + (dayIndex + 1) * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      readings.push({
        id: nextId,
        participantId: person.id,
        recordedAt: `${date}T18:00:00.000Z`,
        generatedKwh,
        consumedKwh,
        batteryStateOfChargePct: battery ? Math.round(20 + 75 * random()) : null,
        verificationStatus: isVerified ? 'verified' : 'unverified',
        verifiedBy: isVerified ? 10 : null,
        verifiedAt: isVerified ? `${nextDay}T08:00:00.000Z` : null,
      });
      nextId += 1;
    }
  }

  return {
    zones: ZONES.map((zone) => ({ ...zone })),
    participants: PEOPLE.map(({ profile, ...participant }) => ({ ...participant })),
    readings,
  };
}
