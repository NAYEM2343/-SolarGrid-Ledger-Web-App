// DEMONSTRATION DATA ONLY.
//
// Everything here is fictional and generated deterministically at start-up:
// the same readings every run, no randomness from the clock, and no link to
// any real meter. The API labels responses from this data with
// meta.isDemoData = true and the UI shows a "demonstration data" notice.

const FIRST_DAY = Date.UTC(2026, 10, 21); // 2026-11-21
const DAY_COUNT = 28; // through 2026-12-18
const LAST_VERIFIED_DAY = '2026-12-15'; // later readings are still unverified

const ZONES = [
  {
    id: 1,
    name: 'Riverside Cluster',
    location: 'Riverside District (sample location)',
    capacityKw: 250,
    gridStatus: 'online',
  },
  {
    id: 2,
    name: 'Hillcrest Cluster',
    location: 'Hillcrest District (sample location)',
    capacityKw: 180,
    gridStatus: 'online',
  },
  {
    id: 3,
    name: 'Lakeside Cluster',
    location: 'Lakeside District (sample location)',
    capacityKw: 320,
    gridStatus: 'degraded',
  },
];

// `profile` values only drive the generator; they are not exported.
const PEOPLE = [
  { id: 1, name: 'Amina Rahman', role: 'prosumer', zoneId: 1, profile: { gen: 36, use: 15, battery: true } },
  { id: 2, name: 'Tariq Hossain', role: 'prosumer', zoneId: 1, profile: { gen: 26, use: 17, battery: true } },
  { id: 3, name: 'Selina Karim', role: 'consumer', zoneId: 1, profile: { gen: 0, use: 10, battery: false } },
  { id: 4, name: 'Imran Chowdhury', role: 'prosumer', zoneId: 2, profile: { gen: 38, use: 16, battery: true } },
  { id: 5, name: 'Farah Ahmed', role: 'prosumer', zoneId: 2, profile: { gen: 15, use: 18, battery: false } },
  { id: 6, name: 'Jahid Mondal', role: 'consumer', zoneId: 2, profile: { gen: 0, use: 22, battery: false } },
  { id: 7, name: 'Nusrat Jahan', role: 'prosumer', zoneId: 3, profile: { gen: 52, use: 22, battery: true } },
  { id: 8, name: 'Rafiq Uddin', role: 'prosumer', zoneId: 3, profile: { gen: 30, use: 13, battery: false } },
  { id: 9, name: 'Mitu Akter', role: 'consumer', zoneId: 3, profile: { gen: 0, use: 8, battery: false } },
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
      const { gen, use, battery } = person.profile;
      const generatedKwh = gen === 0 ? 0 : round2(gen * weather * (0.9 + 0.2 * random()));
      const consumedKwh = round2(use * (0.85 + 0.3 * random()));
      readings.push({
        id: nextId,
        participantId: person.id,
        recordedAt: `${date}T18:00:00.000Z`,
        generatedKwh,
        consumedKwh,
        batteryStateOfChargePct: battery ? Math.round(20 + 75 * random()) : null,
        verificationStatus: date <= LAST_VERIFIED_DAY ? 'verified' : 'unverified',
      });
      nextId += 1;
    }
  }

  return {
    zones: ZONES.map((zone) => ({ ...zone })),
    participants: PEOPLE.map(({ profile, ...participant }) => participant),
    readings,
  };
}
