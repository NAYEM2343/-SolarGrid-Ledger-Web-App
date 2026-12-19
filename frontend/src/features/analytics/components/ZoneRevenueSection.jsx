import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatKwh, formatMoney } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import AnalyticsSection from './AnalyticsSection.jsx';

function buildColumns(maxVolume) {
  return [
    { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
    { key: 'completedTrades', header: 'Completed trades', numeric: true },
    { key: 'energyTradedKwh', header: 'Energy traded', numeric: true, render: (row) => formatKwh(row.energyTradedKwh) },
    { key: 'settlementVolume', header: 'Settlement volume', numeric: true, render: (row) => formatMoney(row.settlementVolume) },
    {
      key: 'share',
      header: 'Share of highest zone',
      render: (row) => (
        <div className="bar-track" aria-hidden="true">
          <div className="bar-fill" style={{ width: `${maxVolume ? (row.settlementVolume / maxVolume) * 100 : 0}%` }} />
        </div>
      ),
    },
  ];
}

export default function ZoneRevenueSection({ state, rows }) {
  const maxVolume = Math.max(0, ...rows.map((row) => row.settlementVolume));
  return (
    <AnalyticsSection
      title="Trading by zone"
      question="How many trades completed in each zone, how much energy moved, and what was the settlement volume?"
      endpoint="GET /api/analytics/zone-revenue"
      state={state}
      rows={rows}
      empty={{ title: 'No completed trades', description: 'Zone totals appear after the first trade completes.' }}
    >
      <DataTable caption="Completed trades by zone" columns={buildColumns(maxVolume)} rows={rows} getRowKey={(row) => row.zoneId} />
    </AnalyticsSection>
  );
}
