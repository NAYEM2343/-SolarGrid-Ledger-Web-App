// Previous/next paging for any list that returns meta { page, totalPages, total, limit }.
export default function Pagination({ page, totalPages, total, limit, onPageChange, label = 'Pagination' }) {
  if (totalPages <= 1) return null;
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);

  return (
    <nav className="pagination" aria-label={label}>
      <button type="button" className="btn" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>
        Previous
      </button>
      <p className="pagination__status" aria-live="polite">
        Page {page} of {totalPages}
        <span className="pagination__range">
          {' '}
          (items {first} to {last} of {total})
        </span>
      </p>
      <button
        type="button"
        className="btn"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
      >
        Next
      </button>
    </nav>
  );
}
