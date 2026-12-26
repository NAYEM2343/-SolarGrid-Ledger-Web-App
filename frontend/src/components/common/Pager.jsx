import { ChevronLeftIcon, ChevronRightIcon } from './AppIcons.jsx';

export default function Pager({ page = 1, totalPages = 1, total = 0, label = 'items', onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;

  return (
    <nav className="pager" aria-label={`Pagination for ${label}`}>
      <button
        type="button"
        className="btn-ghost sm pager-btn"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        <ChevronLeftIcon size={14} />
        <span>Previous</span>
      </button>
      <span className="pager-status mono">
        Page {page} of {totalPages}
        {total > 0 ? ` · ${total} ${label}` : ''}
      </span>
      <button
        type="button"
        className="btn-ghost sm pager-btn"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        <span>Next</span>
        <ChevronRightIcon size={14} />
      </button>
    </nav>
  );
}
