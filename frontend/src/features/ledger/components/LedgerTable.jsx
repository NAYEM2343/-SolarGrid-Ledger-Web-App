import Badge from '../../../components/common/Badge.jsx';
import DataTable from '../../../components/data-display/DataTable.jsx';
import { formatDateTime, formatKwh, formatMoney } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import { TRADE_STATUS_LABEL, TRADE_STATUS_TONE } from '../services/sampleLedger.js';

const COLUMNS = [
  { key: 'tradedAt', header: 'Date and time', render: (row) => formatDateTime(row.tradedAt) },
  { key: 'id', header: 'Trade' },
  { key: 'buyerName', header: 'Buyer' },
  { key: 'sellerName', header: 'Seller' },
  { key: 'zone', header: 'Zone', render: (row) => zoneName(row.zoneId) },
  { key: 'quantityKwh', header: 'Quantity', numeric: true, render: (row) => formatKwh(row.quantityKwh) },
  { key: 'pricePerKwh', header: 'Price per kWh', numeric: true, render: (row) => formatMoney(row.pricePerKwh) },
  { key: 'amount', header: 'Amount', numeric: true, render: (row) => formatMoney(row.amount) },
  { key: 'status', header: 'Status', render: (row) => <Badge tone={TRADE_STATUS_TONE[row.status]}>{TRADE_STATUS_LABEL[row.status]}</Badge> },
];

export default function LedgerTable({ rows }) {
  return <DataTable caption="Energy ledger" columns={COLUMNS} rows={rows} getRowKey={(row) => row.id} />;
}
