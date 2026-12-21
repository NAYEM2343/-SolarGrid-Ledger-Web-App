import { formatDateTimeUtc, formatKwh, formatPrice, PRICE_UNIT } from '../utils/format.js';
import ListingStatusBadge from './ListingStatusBadge.jsx';

// Every figure is exactly what the API returned; nothing is recalculated here.
export default function ListingDetails({ listing }) {
  const rows = [
    ['Seller', `${listing.seller.name} (${listing.seller.role})`],
    ['Microgrid zone', listing.zone.name],
    ['Status', <ListingStatusBadge key="status" status={listing.status} storedStatus={listing.storedStatus} />],
    ['Total offered', `${formatKwh(listing.quantityKwh)} kWh`],
    ['Already sold', `${formatKwh(listing.soldKwh)} kWh`],
    ['Available now', `${formatKwh(listing.remainingKwh)} kWh`],
    ['Price', `${formatPrice(listing.pricePerKwh)} ${PRICE_UNIT} per kWh`],
    ['Value of the available energy', `${formatPrice(listing.remainingValue)} ${PRICE_UNIT}`],
    ['Listed', <time key="c" dateTime={listing.createdAt}>{formatDateTimeUtc(listing.createdAt)}</time>],
    ['Expires', <time key="e" dateTime={listing.expiresAt}>{formatDateTimeUtc(listing.expiresAt)}</time>],
    ['Last updated', <time key="u" dateTime={listing.updatedAt}>{formatDateTimeUtc(listing.updatedAt)}</time>],
  ];

  return (
    <dl className="details card">
      {rows.map(([label, value]) => (
        <div key={label} className="details__row">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
