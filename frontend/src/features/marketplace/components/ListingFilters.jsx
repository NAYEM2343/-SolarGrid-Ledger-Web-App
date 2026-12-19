import Button from '../../../components/common/Button.jsx';
import { SAMPLE_ZONES } from '../../../services/sampleZones.js';
import { LISTING_STATUS_LABEL } from '../services/sampleListings.js';

export default function ListingFilters({ filters, onChange, onReset }) {
  const update = (key) => (event) => onChange({ ...filters, [key]: event.target.value });
  return (
    <form className="filters" role="search" aria-label="Filter listings" onSubmit={(event) => event.preventDefault()}>
      <div className="field">
        <label htmlFor="listing-search">Seller</label>
        <input id="listing-search" type="search" placeholder="Search by seller name" value={filters.search} onChange={update('search')} />
      </div>
      <div className="field">
        <label htmlFor="listing-zone">Zone</label>
        <select id="listing-zone" value={filters.zoneId} onChange={update('zoneId')}>
          <option value="all">All zones</option>
          {SAMPLE_ZONES.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="listing-status">Status</label>
        <select id="listing-status" value={filters.status} onChange={update('status')}>
          <option value="all">All statuses</option>
          {Object.entries(LISTING_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="listing-sort">Sort by</label>
        <select id="listing-sort" value={filters.sort} onChange={update('sort')}>
          <option value="recent">Most recent</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
        </select>
      </div>
      <Button variant="secondary" onClick={onReset}>Clear filters</Button>
    </form>
  );
}
