import StatCard from '../../../components/data-display/StatCard.jsx';
import {
  describePeriod,
  describeSurplus,
  formatCount,
  formatKwh,
  formatSignedKwh,
} from '../utils/format.js';

// Headline totals. Every figure comes from the API response (`totals`,
// `period`); nothing is computed or hardcoded here.
export default function DashboardSummary({ period, totals, zoneName }) {
  const surplus = describeSurplus(totals.surplusKwh);

  return (
    <section aria-labelledby="summary-heading">
      <h2 id="summary-heading">Energy totals</h2>
      <p className="dashboard__period">
        Period: <strong>{describePeriod(period)}</strong>. Scope:{' '}
        <strong>{zoneName ?? 'All zones'}</strong>.
      </p>
      <dl className="stat-grid">
        <StatCard
          index={0}
          label="Energy generated"
          value={formatKwh(totals.generatedKwh)}
          unit="kWh"
          tone="amber"
          hint="Total generated across the matching readings."
        />
        <StatCard
          index={1}
          label="Energy consumed"
          value={formatKwh(totals.consumedKwh)}
          unit="kWh"
          tone="cyan"
          hint="Total consumed across the matching readings."
        />
        <StatCard
          index={2}
          label="Net surplus (generated − consumed)"
          value={formatSignedKwh(totals.surplusKwh)}
          unit="kWh"
          tone={surplus.tone}
          hint={surplus.hint}
        />
        <StatCard
          index={3}
          label="Meter readings"
          value={formatCount(totals.readingCount)}
          hint={`${formatCount(totals.participantCount)} participants in ${formatCount(totals.zoneCount)} ${
            totals.zoneCount === 1 ? 'zone' : 'zones'
          }.`}
        />
      </dl>
    </section>
  );
}
