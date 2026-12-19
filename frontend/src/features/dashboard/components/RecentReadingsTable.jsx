import Badge from '../../../components/common/Badge.jsx';
import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatDateTime, formatKwh, formatPercent } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';

const STATUS_TONE = { verified: 'success', pending: 'warning', rejected: 'danger' };
const STATUS_LABEL = { verified: 'Verified', pending: 'Pending', rejected: 'Rejected' };

const COLUMNS = [
  { key: 'recordedAt', header: 'Recorded', render: (row) => formatDateTime(row.recordedAt) },
  { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
  { key: 'participantName', header: 'Participant' },
  { key: 'generatedKwh', header: 'Generated', numeric: true, render: (row) => formatKwh(row.generatedKwh) },
  { key: 'consumedKwh', header: 'Consumed', numeric: true, render: (row) => formatKwh(row.consumedKwh) },
  { key: 'batteryPercent', header: 'Battery', numeric: true, render: (row) => formatPercent(row.batteryPercent) },
  { key: 'status', header: 'Verification', render: (row) => <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge> },
];

export default function RecentReadingsTable({ rows }) {
  return <DataTable caption="Recent meter readings" columns={COLUMNS} rows={rows} getRowKey={(row) => row.id} />;
}
