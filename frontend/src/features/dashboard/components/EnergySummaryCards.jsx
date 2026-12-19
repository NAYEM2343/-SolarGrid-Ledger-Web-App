import StatCard from '../../../components/data-display/StatCard.jsx';
import { CO2_KG_PER_KWH } from '../../../services/constants.js';
import { formatKg, formatKwh } from '../../../services/format.js';

export default function EnergySummaryCards({ totals }) {
  return (
    <div className="grid-cards">
      <StatCard label="Energy generated" value={formatKwh(totals.generatedKwh)} />
      <StatCard label="Energy consumed" value={formatKwh(totals.consumedKwh)} />
      <StatCard
        label="Net surplus"
        value={formatKwh(totals.netSurplusKwh)}
        tone={totals.netSurplusKwh >= 0 ? 'success' : undefined}
        hint="Generated minus consumed."
      />
      <StatCard
        label="Estimated CO₂ offset"
        value={formatKg(totals.estimatedCo2Kg)}
        tone="accent"
        hint={`Estimate only: ${CO2_KG_PER_KWH} kg per generated kWh.`}
      />
    </div>
  );
}
