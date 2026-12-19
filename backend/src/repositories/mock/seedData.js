/**
 * Deterministic, clearly fictional seed data for the mock repository layer.
 *
 * Everything here is cross-referenced by hand so the data tells one
 * consistent story (see docs/mock-data-catalogue.md for the narrative and
 * the numbers worked out):
 *
 *  - zone(id) <- participant.zoneId
 *  - participant(id) <- meterReading.participantId, energyListing.sellerId,
 *    energyLedgerEntry.buyerId / sellerId
 *  - energyListing(id) <- energyLedgerEntry.listingId
 *  - energyListing.remainingKwh already accounts for every ledger entry
 *    against it (completed trades reduce it; the one seeded "reversed"
 *    trade has already been added back).
 *
 * Wallet balances (participant.walletBalanceCredits) are seeded as
 * already-settled figures — they are NOT recomputed from the ledger at
 * startup. Only new trades executed through trades.service.js during this
 * runtime session change them from here on. This is a simplification
 * appropriate for seed/demo data; it is not a general ledger-replay engine.
 *
 * No real person, company, or financial instrument is represented here.
 */

export const zonesSeed = [
  {
    id: 1,
    name: 'Banani Microgrid',
    location: 'Banani, Dhaka',
    capacityKw: 150,
    gridStatus: 'online',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  },
  {
    id: 2,
    name: 'Mirpur Microgrid',
    location: 'Mirpur, Dhaka',
    capacityKw: 95,
    gridStatus: 'online',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  },
  {
    id: 3,
    name: 'Uttara Microgrid',
    location: 'Uttara, Dhaka',
    capacityKw: 120,
    gridStatus: 'maintenance',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  },
];

export const participantsSeed = [
  {
    id: 1,
    name: 'Rafiq Hasan',
    email: 'rafiq.hasan@example.test',
    role: 'prosumer',
    zoneId: 1,
    walletBalanceCredits: 420.5,
    createdAt: '2026-05-02T00:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
  },
  {
    id: 2,
    name: 'Nusrat Jahan',
    email: 'nusrat.jahan@example.test',
    role: 'prosumer',
    zoneId: 1,
    walletBalanceCredits: 310,
    createdAt: '2026-05-02T00:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
  },
  {
    id: 3,
    name: 'Tanvir Ahmed',
    email: 'tanvir.ahmed@example.test',
    role: 'consumer',
    zoneId: 1,
    walletBalanceCredits: 150,
    createdAt: '2026-05-02T00:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
  },
  {
    id: 4,
    name: 'Shamima Akter',
    email: 'shamima.akter@example.test',
    role: 'prosumer',
    zoneId: 2,
    walletBalanceCredits: 275,
    createdAt: '2026-05-03T00:00:00.000Z',
    updatedAt: '2026-06-02T11:00:00.000Z',
  },
  {
    id: 5,
    name: 'Imran Kabir',
    email: 'imran.kabir@example.test',
    role: 'consumer',
    zoneId: 2,
    walletBalanceCredits: 90,
    createdAt: '2026-05-03T00:00:00.000Z',
    updatedAt: '2026-06-02T11:00:00.000Z',
  },
  {
    id: 6,
    name: 'Farhana Islam',
    email: 'farhana.islam@example.test',
    role: 'consumer',
    zoneId: 3,
    walletBalanceCredits: 60,
    createdAt: '2026-05-03T00:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 7,
    name: 'Shahriar Rahman',
    email: 'shahriar.rahman@example.test',
    role: 'prosumer',
    zoneId: 3,
    walletBalanceCredits: 500,
    createdAt: '2026-05-03T00:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 8,
    name: 'Grid Operator — Dhaka North',
    email: 'operator.dhaka-north@example.test',
    role: 'operator',
    zoneId: null,
    walletBalanceCredits: 0,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  },
];

export const meterReadingsSeed = [
  { id: 1, participantId: 1, zoneId: 1, generatedKwh: 12.4, consumedKwh: 3.1, batterySocPercent: 82, verified: true, recordedAt: '2026-06-01T06:00:00.000Z' },
  { id: 2, participantId: 1, zoneId: 1, generatedKwh: 9.8, consumedKwh: 4.0, batterySocPercent: 75, verified: true, recordedAt: '2026-06-02T06:00:00.000Z' },
  { id: 3, participantId: 2, zoneId: 1, generatedKwh: 15.0, consumedKwh: 2.5, batterySocPercent: 90, verified: true, recordedAt: '2026-06-01T06:15:00.000Z' },
  { id: 4, participantId: 3, zoneId: 1, generatedKwh: 0, consumedKwh: 8.2, batterySocPercent: null, verified: true, recordedAt: '2026-06-01T07:00:00.000Z' },
  { id: 5, participantId: 4, zoneId: 2, generatedKwh: 11.2, consumedKwh: 3.3, batterySocPercent: 68, verified: true, recordedAt: '2026-06-01T06:30:00.000Z' },
  { id: 6, participantId: 4, zoneId: 2, generatedKwh: 7.5, consumedKwh: 2.9, batterySocPercent: 60, verified: false, recordedAt: '2026-06-02T06:30:00.000Z' },
  { id: 7, participantId: 5, zoneId: 2, generatedKwh: 0, consumedKwh: 6.0, batterySocPercent: null, verified: true, recordedAt: '2026-06-01T08:00:00.000Z' },
  { id: 8, participantId: 6, zoneId: 3, generatedKwh: 0, consumedKwh: 4.4, batterySocPercent: null, verified: true, recordedAt: '2026-06-01T07:30:00.000Z' },
  { id: 9, participantId: 7, zoneId: 3, generatedKwh: 18.6, consumedKwh: 5.0, batterySocPercent: 95, verified: true, recordedAt: '2026-06-01T06:45:00.000Z' },
  { id: 10, participantId: 7, zoneId: 3, generatedKwh: 14.2, consumedKwh: 4.8, batterySocPercent: 88, verified: false, recordedAt: '2026-06-02T06:45:00.000Z' },
];

export const energyListingsSeed = [
  {
    id: 1,
    sellerId: 1,
    zoneId: 1,
    quantityKwh: 10,
    remainingKwh: 10,
    pricePerKwhCredits: 8.5,
    status: 'open',
    createdAt: '2026-06-02T08:00:00.000Z',
    expiresAt: '2026-06-09T08:00:00.000Z',
    updatedAt: '2026-06-02T08:00:00.000Z',
  },
  {
    id: 2,
    sellerId: 2,
    zoneId: 1,
    quantityKwh: 6,
    remainingKwh: 6,
    pricePerKwhCredits: 9.0,
    status: 'open',
    createdAt: '2026-06-02T09:00:00.000Z',
    expiresAt: '2026-06-09T09:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
  },
  {
    id: 3,
    sellerId: 4,
    zoneId: 2,
    quantityKwh: 5,
    remainingKwh: 2,
    pricePerKwhCredits: 7.8,
    status: 'open',
    createdAt: '2026-06-01T10:00:00.000Z',
    expiresAt: '2026-06-08T10:00:00.000Z',
    updatedAt: '2026-06-02T11:00:00.000Z',
  },
  {
    id: 4,
    sellerId: 7,
    zoneId: 3,
    quantityKwh: 12,
    remainingKwh: 0,
    pricePerKwhCredits: 8.0,
    status: 'completed',
    createdAt: '2026-05-30T06:00:00.000Z',
    expiresAt: '2026-06-06T06:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 5,
    sellerId: 1,
    zoneId: 1,
    quantityKwh: 4,
    remainingKwh: 4,
    pricePerKwhCredits: 8.2,
    status: 'cancelled',
    createdAt: '2026-05-29T06:00:00.000Z',
    expiresAt: '2026-06-05T06:00:00.000Z',
    updatedAt: '2026-05-30T07:00:00.000Z',
  },
];

export const energyLedgerSeed = [
  {
    id: 1,
    listingId: 4,
    sellerId: 7,
    buyerId: 6,
    zoneId: 3,
    quantityKwh: 12,
    pricePerKwhCredits: 8.0,
    totalAmountCredits: 96.0,
    status: 'completed',
    settledAt: '2026-06-01T09:00:00.000Z',
    createdAt: '2026-06-01T09:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 2,
    listingId: 3,
    sellerId: 4,
    buyerId: 5,
    zoneId: 2,
    quantityKwh: 3,
    pricePerKwhCredits: 7.8,
    totalAmountCredits: 23.4,
    status: 'completed',
    settledAt: '2026-06-02T11:00:00.000Z',
    createdAt: '2026-06-02T11:00:00.000Z',
    updatedAt: '2026-06-02T11:00:00.000Z',
  },
  {
    id: 3,
    listingId: 2,
    sellerId: 2,
    buyerId: 3,
    zoneId: 1,
    quantityKwh: 2,
    pricePerKwhCredits: 9.0,
    totalAmountCredits: 18.0,
    status: 'reversed',
    settledAt: '2026-06-02T12:00:00.000Z',
    createdAt: '2026-06-02T12:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
    note: 'Seed-only illustrative reversal: listing 2 remainingKwh and both participants\' balances already reflect the reversal having happened.',
  },
];
