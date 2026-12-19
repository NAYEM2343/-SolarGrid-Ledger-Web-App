import { CO2_KG_PER_KWH } from '../../../services/constants.js';

export const netSurplusKwh = (row) => row.generatedKwh - row.consumedKwh;

export const filterByZone = (rows, zoneId) =>
  zoneId === 'all' ? rows : rows.filter((row) => row.zoneId === zoneId);

/** Totals for the summary cards. CO2 is an ESTIMATE: generated kWh x 0.45 kg/kWh. */
export function computeTotals(zoneSummaryRows) {
  const generatedKwh = zoneSummaryRows.reduce((sum, row) => sum + row.generatedKwh, 0);
  const consumedKwh = zoneSummaryRows.reduce((sum, row) => sum + row.consumedKwh, 0);
  return {
    generatedKwh,
    consumedKwh,
    netSurplusKwh: generatedKwh - consumedKwh,
    estimatedCo2Kg: generatedKwh * CO2_KG_PER_KWH,
  };
}
