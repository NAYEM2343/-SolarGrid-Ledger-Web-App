/**
 * FICTIONAL sample data. Replace in Task 04 with:
 *   GET /api/analytics/surplus-leaders
 *   GET /api/analytics/unlisted-surplus
 *   GET /api/analytics/zone-revenue
 */
export const SAMPLE_SURPLUS_LEADERS = [
  { zoneId: 'ZN-01', participantName: 'Sample Prosumer 03', verifiedSurplusKwh: 186.4 },
  { zoneId: 'ZN-02', participantName: 'Sample Prosumer 11', verifiedSurplusKwh: 94.2 },
  { zoneId: 'ZN-03', participantName: 'Sample Prosumer 21', verifiedSurplusKwh: 71.8 },
  { zoneId: 'ZN-04', participantName: 'Sample Prosumer 14', verifiedSurplusKwh: 243.9 },
];

export const SAMPLE_UNLISTED_SURPLUS = [
  { participantId: 'PT-016', participantName: 'Sample Prosumer 16', zoneId: 'ZN-04', verifiedSurplusKwh: 128.6, lastReadingAt: '2026-12-17T14:00:00Z' },
  { participantId: 'PT-007', participantName: 'Sample Prosumer 07', zoneId: 'ZN-01', verifiedSurplusKwh: 57.3, lastReadingAt: '2026-12-18T08:00:00Z' },
];

export const SAMPLE_ZONE_REVENUE = [
  { zoneId: 'ZN-04', completedTrades: 2, energyTradedKwh: 55.0, settlementVolume: 363.5 },
  { zoneId: 'ZN-01', completedTrades: 2, energyTradedKwh: 32.0, settlementVolume: 233.0 },
  { zoneId: 'ZN-03', completedTrades: 1, energyTradedKwh: 12.5, settlementVolume: 86.25 },
  { zoneId: 'ZN-02', completedTrades: 0, energyTradedKwh: 0, settlementVolume: 0 },
];
