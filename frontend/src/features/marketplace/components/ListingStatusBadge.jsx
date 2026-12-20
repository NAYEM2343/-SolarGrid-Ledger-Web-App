import { STATUS_DISPLAY } from '../utils/format.js';

// Always text, never colour alone.
export default function ListingStatusBadge({ status }) {
  const display = STATUS_DISPLAY[status] ?? { tone: 'neutral', label: status };
  return <span className={`badge badge--${display.tone}`}>{display.label}</span>;
}
