import StatCard from '../../../components/data-display/StatCard.jsx';
import { formatKwh, formatMoney } from '../../../services/format.js';

export default function LedgerSummary({ summary }) {
  return (
    <div className="grid-cards">
      <StatCard label="Completed trades" value={summary.completedCount} />
      <StatCard label="Energy traded" value={formatKwh(summary.energyKwh)} hint="Completed trades only." />
      <StatCard label="Settlement volume" value={formatMoney(summary.settlementTotal)} tone="accent" hint="Completed trades only." />
    </div>
  );
}
