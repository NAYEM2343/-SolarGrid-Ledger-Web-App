import Button from '../../../components/common/Button.jsx';
import { SAMPLE_ZONES } from '../../../services/sampleZones.js';
import { TRADE_STATUS_LABEL } from '../services/sampleLedger.js';

export default function LedgerFilters({ filters, onChange, onReset }) {
  const update = (key) => (event) => onChange({ ...filters, [key]: event.target.value });
  return (
    <form className="filters" aria-label="Filter ledger entries" onSubmit={(event) => event.preventDefault()}>
      <div className="field">
        <label htmlFor="ledger-status">Status</label>
        <select id="ledger-status" value={filters.status} onChange={update('status')}>
          <option value="all">All statuses</option>
          {Object.entries(TRADE_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="ledger-zone">Zone</label>
        <select id="ledger-zone" value={filters.zoneId} onChange={update('zoneId')}>
          <option value="all">All zones</option>
          {SAMPLE_ZONES.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
      </div>
      <Button variant="secondary" onClick={onReset}>Clear filters</Button>
    </form>
  );
}
