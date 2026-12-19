export default function StatCard({ label, value, unit, hint, tone }) {
  const toneClass = tone ? ` stat-card--${tone}` : '';
  return (
    <div className={`card stat-card${toneClass}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value">
        {value}
        {unit ? <span className="stat-unit">{unit}</span> : null}
      </p>
      {hint ? <p className="stat-hint">{hint}</p> : null}
    </div>
  );
}
