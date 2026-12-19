import { computeTotals, filterByZone } from './dashboardMetrics.js';
import { SAMPLE_ZONE_SUMMARY } from './sampleDashboardData.js';

describe('dashboardMetrics', () => {
  it('computes totals and the 0.45 kg/kWh CO2 estimate', () => {
    const totals = computeTotals([{ zoneId: 'ZN-01', generatedKwh: 100, consumedKwh: 40 }]);
    expect(totals.netSurplusKwh).toBe(60);
    expect(totals.estimatedCo2Kg).toBeCloseTo(45);
  });

  it('filters by zone and treats "all" as no filter', () => {
    expect(filterByZone(SAMPLE_ZONE_SUMMARY, 'all')).toHaveLength(SAMPLE_ZONE_SUMMARY.length);
    expect(filterByZone(SAMPLE_ZONE_SUMMARY, 'ZN-02')).toHaveLength(1);
  });

  it('returns zero totals for no rows', () => {
    expect(computeTotals([])).toEqual({ generatedKwh: 0, consumedKwh: 0, netSurplusKwh: 0, estimatedCo2Kg: 0 });
  });
});
