// Marketplace formatting. Energy and date helpers are shared with the
// dashboard feature; prices and statuses are specific to listings.
export { formatCount, formatDateTimeUtc, formatKwh } from '../../dashboard/utils/format.js';

const priceFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const PRICE_UNIT = 'credits';

export function formatPrice(value) {
  return priceFormat.format(value);
}

export const STATUS_DISPLAY = {
  open: { tone: 'positive', label: 'Open' },
  filled: { tone: 'info', label: 'Filled' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
  expired: { tone: 'warning', label: 'Expired' },
};

export function describeUnavailable(status) {
  return {
    filled: 'This listing is filled: all of its energy has been sold.',
    cancelled: 'This listing was cancelled by the seller.',
    expired: 'This listing has expired.',
  }[status];
}
