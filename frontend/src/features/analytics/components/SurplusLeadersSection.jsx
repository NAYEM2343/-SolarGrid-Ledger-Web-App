import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatKwh } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import AnalyticsSection from './AnalyticsSection.jsx';

const COLUMNS = [
  { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
  { key: 'participantName', header: 'Leading prosumer' },
  { key: 'verifiedSurplusKwh', header: 'Verified surplus', numeric: true, render: (row) => formatKwh(row.verifiedSurplusKwh) },
];

export default function SurplusLeadersSection({ state, rows }) {
  return (
    <AnalyticsSection
      title="Surplus leaders by zone"
      question="Which prosumer has the largest verified surplus in each zone?"
      endpoint="GET /api/analytics/surplus-leaders"
      state={state}
      rows={rows}
      empty={{ title: 'No verified surplus yet', description: 'Leaders appear once verified meter readings show a surplus.' }}
    >
      <DataTable caption="Surplus leaders by zone" columns={COLUMNS} rows={rows} getRowKey={(row) => row.zoneId} />
    </AnalyticsSection>
  );
}
