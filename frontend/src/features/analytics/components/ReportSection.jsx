import { useId, useState } from 'react';
import DataTable from './DataTable.jsx';

export default function ReportSection({
  title, description, state, isEmpty, emptyMessage, summary, chart, tables,
}) {
  const headingId = useId();
  const [view, setView] = useState('chart');
  const { status, data, meta, error, reload } = state;

  return (
    <section className="sgl-card" aria-labelledby={headingId} aria-busy={status === 'loading'}>
      <h2 id={headingId}>{title}</h2>
      {description && <p className="sgl-muted">{description}</p>}

      {status === 'loading' && <p role="status" className="sgl-state">Loading {title.toLowerCase()}…</p>}

      {status === 'error' && (
        <div role="alert" className="sgl-state sgl-state--error">
          <p>{error?.message ?? 'Something went wrong while loading this report.'}</p>
          <button type="button" className="sgl-btn" onClick={reload}>Try again</button>
        </div>
      )}

      {status === 'success' && isEmpty(data) && (
        <p role="status" className="sgl-state">{emptyMessage}</p>
      )}

      {status === 'success' && !isEmpty(data) && (
        <>
          <p className="sgl-summary">{summary(data)}</p>
          {chart && (
            <div className="sgl-toggle" role="group" aria-label={`${title} view`}>
              <button type="button" className="sgl-btn" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>Chart</button>
              <button type="button" className="sgl-btn" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
            </div>
          )}
          {chart && view === 'chart'
            ? chart(data)
            : tables(data).map((t) => <DataTable key={t.caption} {...t} />)}
          {meta && (
            <p className="sgl-meta">
              {meta.basis} Energy in {meta.units.energy}; money in {meta.units.money}. Dates and times are UTC.
            </p>
          )}
        </>
      )}
    </section>
  );
}
