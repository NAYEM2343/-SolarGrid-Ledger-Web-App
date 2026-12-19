export default function LoadingState({ label = 'content', rows = 4 }) {
  return (
    <div className="skeleton-list" role="status" aria-live="polite">
      <span className="sr-only">Loading {label}…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-row" key={index} aria-hidden="true" />
      ))}
    </div>
  );
}
