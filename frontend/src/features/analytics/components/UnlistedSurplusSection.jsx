import { LinkButton } from '../../../components/common/Button.jsx';
import { ROUTES } from '../../../app/routes.js';
import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatDateTime, formatKwh } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import AnalyticsSection from './AnalyticsSection.jsx';

const COLUMNS = [
  { key: 'participantName', header: 'Prosumer' },
  { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
  { key: 'verifiedSurplusKwh', header: 'Verified surplus', numeric: true, render: (row) => formatKwh(row.verifiedSurplusKwh) },
  { key: 'lastReadingAt', header: 'Last reading', render: (row) => formatDateTime(row.lastReadingAt) },
];

export default function UnlistedSurplusSection({ state, rows }) {
  return (
    <AnalyticsSection
      title="Surplus without an open listing"
      question="Which prosumers have a positive verified surplus but nothing offered for sale?"
      endpoint="GET /api/analytics/unlisted-surplus"
      state={state}
      rows={rows}
      empty={{
        title: 'Every prosumer with surplus has a listing',
        description: 'Prosumers with unsold surplus and no open listing would appear here.',
        action: <LinkButton to={ROUTES.marketplace} variant="secondary">View marketplace</LinkButton>,
      }}
    >
      <DataTable caption="Prosumers with surplus and no open listing" columns={COLUMNS} rows={rows} getRowKey={(row) => row.participantId} />
    </AnalyticsSection>
  );
}
