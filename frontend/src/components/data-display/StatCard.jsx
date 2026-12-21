// One labelled figure. Rendered inside a <dl class="stat-grid">.
// `tone` is "positive" | "negative" | "amber" | "cyan"; meaning is always
// repeated in `hint` text so it never depends on colour alone.
export default function StatCard({ label, value, unit, hint, tone }) {
  return (
    <div className={`stat-card${tone ? ` stat-card--${tone}` : ''}`}>
      <dt className="stat-card__label">{label}</dt>
      <dd className="stat-card__value">
        {value}
        {unit ? <span className="stat-card__unit"> {unit}</span> : null}
      </dd>
      {hint ? <dd className="stat-card__hint">{hint}</dd> : null}
    </div>
  );
}
