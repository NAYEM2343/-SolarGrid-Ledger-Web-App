const STATUS_OPTIONS = [
  { value: '', label: 'All readings' },
  { value: 'verified', label: 'Verified only' },
  { value: 'unverified', label: 'Unverified only' },
];

export default function DashboardFilters({
  filters,
  zones,
  zonesUnavailable,
  validationError,
  canReset,
  onChange,
  onReset,
}) {
  const zoneKnown = zones.some((zone) => String(zone.id) === filters.zoneId);
  const rangeErrorId = validationError ? 'filter-range-error' : undefined;

  return (
    <form
      className="filters card"
      aria-label="Dashboard filters"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="filters__grid">
        <div className="field">
          <label className="field__label" htmlFor="filter-zone">
            Microgrid zone
          </label>
          <select
            id="filter-zone"
            className="field__control"
            value={filters.zoneId}
            onChange={(event) => onChange('zoneId', event.target.value)}
          >
            <option value="">All zones</option>
            {filters.zoneId && !zoneKnown ? (
              <option value={filters.zoneId}>Zone {filters.zoneId}</option>
            ) : null}
            {zones.map((zone) => (
              <option key={zone.id} value={String(zone.id)}>
                {zone.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-from">
            From date
          </label>
          <input
            id="filter-from"
            className="field__control"
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            aria-invalid={validationError ? 'true' : undefined}
            aria-describedby={rangeErrorId}
            onChange={(event) => onChange('from', event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-to">
            To date
          </label>
          <input
            id="filter-to"
            className="field__control"
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            aria-invalid={validationError ? 'true' : undefined}
            aria-describedby={rangeErrorId}
            onChange={(event) => onChange('to', event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-status">
            Verification status
          </label>
          <select
            id="filter-status"
            className="field__control"
            value={filters.status}
            onChange={(event) => onChange('status', event.target.value)}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="filters__hint">
        Dates are UTC calendar days and include both end dates. Leave a date empty for no limit.
      </p>
      {zonesUnavailable ? (
        <p className="filters__hint">The zone list could not be loaded, so zone names are missing.</p>
      ) : null}
      {validationError ? (
        <p className="filters__error" id="filter-range-error" role="alert">
          {validationError}
        </p>
      ) : null}

      <div>
        <button type="button" className="btn" onClick={onReset} disabled={!canReset}>
          Reset filters
        </button>
      </div>
    </form>
  );
}
