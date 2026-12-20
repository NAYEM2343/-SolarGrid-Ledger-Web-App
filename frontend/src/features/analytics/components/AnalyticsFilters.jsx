import { useId, useState } from 'react';
import { defaultRange, validateRange } from '../analyticsFormat.js';

export default function AnalyticsFilters({ value, zones, onApply }) {
  const [draft, setDraft] = useState(value);
  const errorId = useId();
  const error = validateRange(draft.from, draft.to);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const submit = (e) => {
    e.preventDefault();
    if (!error) onApply(draft);
  };
  const preset = (days) => {
    const next = { ...draft, ...defaultRange(days) };
    setDraft(next);
    onApply(next);
  };

  return (
    <form className="sgl-filters sgl-card" onSubmit={submit} aria-label="Report filters">
      <div className="sgl-field">
        <label htmlFor="sgl-from">From (UTC date)</label>
        <input id="sgl-from" type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })}
          aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
      </div>
      <div className="sgl-field">
        <label htmlFor="sgl-to">To (UTC date)</label>
        <input id="sgl-to" type="date" value={draft.to} onChange={(e) => set({ to: e.target.value })}
          aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
      </div>
      <div className="sgl-field">
        <label htmlFor="sgl-group">Group by</label>
        <select id="sgl-group" value={draft.groupBy} onChange={(e) => set({ groupBy: e.target.value })}>
          <option value="day">Day</option>
          <option value="week">Week (Mon–Sun)</option>
          <option value="month">Month</option>
        </select>
      </div>
      <div className="sgl-field">
        <label htmlFor="sgl-zone">Zone</label>
        <select id="sgl-zone" value={draft.zoneId} onChange={(e) => set({ zoneId: e.target.value })}>
          <option value="">All zones</option>
          {zones.map((z) => <option key={z.zoneId} value={z.zoneId}>{z.zoneName}</option>)}
        </select>
      </div>
      <div className="sgl-actions">
        <button type="submit" className="sgl-btn sgl-btn--primary" disabled={Boolean(error)}>Apply</button>
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" className="sgl-btn" onClick={() => preset(d)}>Last {d} days</button>
        ))}
      </div>
      {error && <p id={errorId} role="alert" className="sgl-field-error">{error}</p>}
    </form>
  );
}
