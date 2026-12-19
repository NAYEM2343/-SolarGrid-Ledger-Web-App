import Badge from '../../../components/common/Badge.jsx';
import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatKwh } from '../../../services/format.js';
import { SAMPLE_ZONES, zoneName } from '../../../services/sampleZones.js';
import { netSurplusKwh } from '../services/dashboardMetrics.js';

const gridStatusOf = (zoneId) => SAMPLE_ZONES.find((zone) => zone.id === zoneId)?.gridStatus;

const COLUMNS = [
  { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
  {
    key: 'grid',
    header: 'Grid status',
    render: (row) => {
      const status = gridStatusOf(row.zoneId);
      return <Badge tone={status === 'online' ? 'success' : 'warning'}>{status === 'online' ? 'Online' : 'Maintenance'}</Badge>;
    },
  },
  { key: 'generated', header: 'Generated', numeric: true, render: (row) => formatKwh(row.generatedKwh) },
  { key: 'consumed', header: 'Consumed', numeric: true, render: (row) => formatKwh(row.consumedKwh) },
  { key: 'net', header: 'Net surplus', numeric: true, render: (row) => formatKwh(netSurplusKwh(row)) },
];

export default function ZoneSummaryTable({ rows }) {
  return <DataTable caption="Zone energy summary" columns={COLUMNS} rows={rows} getRowKey={(row) => row.zoneId} />;
}
