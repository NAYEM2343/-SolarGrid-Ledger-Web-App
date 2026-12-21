import { STATUS_DISPLAY } from '../utils/format.js';

// Always text, never colour alone.
// Shows "Expired (query-derived)" when stored status is 'open' but expires_at <= now.
export default function ListingStatusBadge({ status, storedStatus }) {
  const display = STATUS_DISPLAY[status] ?? { tone: 'neutral', label: status };
  const isDerivedExpired = status === 'expired' && storedStatus === 'open';
  const label = isDerivedExpired ? 'Expired (query-derived)' : display.label;
  return (
    <span
      className={`badge badge--${display.tone}`}
      title={
        isDerivedExpired
          ? "Stored status is 'open' in the database; effective status is derived from expires_at <= UTC NOW."
          : undefined
      }
    >
      {label}
    </span>
  );
}
