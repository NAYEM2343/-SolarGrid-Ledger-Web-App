/** FICTIONAL sample data. Replace with GET /api/zones/summary and GET /api/readings in Task 04. */
export const SAMPLE_ZONE_SUMMARY = [
  { zoneId: 'ZN-01', generatedKwh: 1240.5, consumedKwh: 860.2 },
  { zoneId: 'ZN-02', generatedKwh: 980.0, consumedKwh: 1015.4 },
  { zoneId: 'ZN-03', generatedKwh: 412.8, consumedKwh: 390.1 },
  { zoneId: 'ZN-04', generatedKwh: 1530.2, consumedKwh: 1104.7 },
];

export const SAMPLE_READINGS = [
  { id: 'RD-1008', zoneId: 'ZN-04', participantName: 'Sample Prosumer 14', generatedKwh: 42.6, consumedKwh: 18.3, batteryPercent: 82, status: 'verified', recordedAt: '2026-12-18T14:00:00Z' },
  { id: 'RD-1007', zoneId: 'ZN-01', participantName: 'Sample Prosumer 03', generatedKwh: 35.1, consumedKwh: 21.9, batteryPercent: 64, status: 'verified', recordedAt: '2026-12-18T12:00:00Z' },
  { id: 'RD-1006', zoneId: 'ZN-02', participantName: 'Sample Consumer 09', generatedKwh: 0, consumedKwh: 12.4, batteryPercent: 0, status: 'pending', recordedAt: '2026-12-18T10:00:00Z' },
  { id: 'RD-1005', zoneId: 'ZN-01', participantName: 'Sample Prosumer 07', generatedKwh: 28.4, consumedKwh: 30.2, batteryPercent: 41, status: 'verified', recordedAt: '2026-12-18T08:00:00Z' },
  { id: 'RD-1004', zoneId: 'ZN-03', participantName: 'Sample Prosumer 21', generatedKwh: 19.9, consumedKwh: 11.0, batteryPercent: 55, status: 'rejected', recordedAt: '2026-12-17T18:00:00Z' },
  { id: 'RD-1003', zoneId: 'ZN-04', participantName: 'Sample Prosumer 16', generatedKwh: 47.8, consumedKwh: 25.6, batteryPercent: 90, status: 'verified', recordedAt: '2026-12-17T14:00:00Z' },
  { id: 'RD-1002', zoneId: 'ZN-02', participantName: 'Sample Prosumer 11', generatedKwh: 31.2, consumedKwh: 29.8, batteryPercent: 38, status: 'pending', recordedAt: '2026-12-17T12:00:00Z' },
  { id: 'RD-1001', zoneId: 'ZN-03', participantName: 'Sample Consumer 22', generatedKwh: 0, consumedKwh: 9.7, batteryPercent: 0, status: 'verified', recordedAt: '2026-12-17T10:00:00Z' },
];
