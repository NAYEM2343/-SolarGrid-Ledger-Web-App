import { useEffect, useState } from 'react';
import { SORT_OPTIONS, STATUS_OPTIONS, validateFilterDraft } from '../hooks/useListingFilters.js';

const FIELDS = ['zoneId', 'status', 'q', 'minKwh', 'maxKwh', 'minPrice', 'maxPrice', 'sort'];
const pick = (filters) => Object.fromEntries(FIELDS.map((key) => [key, filters[key]]));

// A real form: nothing is applied until "Apply filters" is pressed.
export default function ListingFilters({ filters, zones, zonesUnavailable, canReset, onApply, onReset }) {
  const [draft, setDraft] = useState(() => pick(filters));
  const [errors, setErrors] = useState({});

  // Follow the URL when it changes elsewhere (for example "Reset filters").
  useEffect(() => {
    setDraft(pick(filters));
    setErrors({});
  }, [filters]);

  const update = (key) => (event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }));

  function submit(event) {
    event.preventDefault();
    const found = validateFilterDraft(draft);
    setErrors(found);
    if (Object.keys(found).length === 0) onApply({ ...draft, q: draft.q.trim() });
  }

  const field = (key, label, props = {}) => (
    <div className="field">
      <label className="field__label" htmlFor={`listing-${key}`}>
        {label}
      </label>
      <input
        id={`listing-${key}`}
        className="field__control"
        value={draft[key]}
        onChange={update(key)}
        aria-invalid={errors[key] ? 'true' : undefined}
        aria-describedby={errors[key] ? `listing-${key}-error` : undefined}
        {...props}
      />
      {errors[key] ? (
        <p className="field__error" id={`listing-${key}-error`}>
          {errors[key]}
        </p>
      ) : null}
    </div>
  );

  return (
    <form className="filters card" aria-label="Listing filters" onSubmit={submit} noValidate>
      <div className="filters__grid">
        <div className="field">
          <label className="field__label" htmlFor="listing-zoneId">
            Microgrid zone
          </label>
          <select id="listing-zoneId" className="field__control" value={draft.zoneId} onChange={update('zoneId')}>
            <option value="">All zones</option>
            {draft.zoneId && !zones.some((zone) => String(zone.id) === draft.zoneId) ? (
              <option value={draft.zoneId}>Zone {draft.zoneId}</option>
            ) : null}
            {zones.map((zone) => (
              <option key={zone.id} value={String(zone.id)}>
                {zone.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="listing-status">
            Status
          </label>
          <select id="listing-status" className="field__control" value={draft.status} onChange={update('status')}>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {field('q', 'Seller name', { type: 'search', maxLength: 100, autoComplete: 'off' })}
        {field('minKwh', 'Minimum available (kWh)', { inputMode: 'decimal' })}
        {field('maxKwh', 'Maximum available (kWh)', { inputMode: 'decimal' })}
        {field('minPrice', 'Minimum price (credits per kWh)', { inputMode: 'decimal' })}
        {field('maxPrice', 'Maximum price (credits per kWh)', { inputMode: 'decimal' })}

        <div className="field">
          <label className="field__label" htmlFor="listing-sort">
            Sort by
          </label>
          <select id="listing-sort" className="field__control" value={draft.sort} onChange={update('sort')}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {zonesUnavailable ? (
        <p className="filters__hint">The zone list could not be loaded, so zone names are missing.</p>
      ) : null}

      <div className="filters__actions">
        <button type="submit" className="btn btn--primary">
          Apply filters
        </button>
        <button type="button" className="btn" onClick={onReset} disabled={!canReset}>
          Reset filters
        </button>
      </div>
    </form>
  );
}
