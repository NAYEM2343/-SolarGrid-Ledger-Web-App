export default function EmptyState({ title, description, actionLabel, onAction }) {
  return (
    <section className="state" aria-labelledby="empty-state-title">
      <h2 className="state__title" id="empty-state-title">
        {title}
      </h2>
      {description ? <p className="state__text">{description}</p> : null}
      {actionLabel && onAction ? (
        <button type="button" className="btn" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </section>
  );
}
