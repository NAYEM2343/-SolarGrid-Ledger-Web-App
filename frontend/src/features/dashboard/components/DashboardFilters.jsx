import { SAMPLE_ZONES } from '../../../services/sampleZones.js';

export default function DashboardFilters({ zoneId, onZoneChange }) {
  return (
    <div className="filters" role="group" aria-label="Dashboard filters">
      <div className="field">
        <label htmlFor="dashboard-zone">Zone</label>
        <select id="dashboard-zone" value={zoneId} onChange={(event) => onZoneChange(event.target.value)}>
          <option value="all">All zones</option>
          {SAMPLE_ZONES.map((zone) => (
            <option key={zone.id} value={zone.id}>{zone.name}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="dashboard-from">From date</label>
        <input id="dashboard-from" type="date" disabled aria-describedby="date-filter-hint" />
      </div>
      <div className="field">
        <label htmlFor="dashboard-to">To date</label>
        <input id="dashboard-to" type="date" disabled aria-describedby="date-filter-hint" />
      </div>
      <p id="date-filter-hint" className="field-hint">
        Date-range filtering is unavailable until the readings API can aggregate by date.
      </p>
    </div>
  );
}
