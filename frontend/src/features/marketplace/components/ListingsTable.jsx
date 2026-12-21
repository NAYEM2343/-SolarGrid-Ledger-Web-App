import { Link } from 'react-router-dom';
import { formatCount, formatDateTimeUtc, formatKwh, formatPrice, PRICE_UNIT } from '../utils/format.js';
import ListingStatusBadge from './ListingStatusBadge.jsx';

export default function ListingsTable({ listings, actingParticipantId, actingParticipantRole, isDemoData, onBuy }) {
  const caption = `Energy listings${isDemoData ? ' (demonstration data)' : ''}`;

  return (
    <div className="table-scroll" role="region" aria-label="Energy listings table" tabIndex={0}>
      {/* Explicit roles keep table semantics when CSS stacks the rows into cards on phones. */}
      <table className="data-table data-table--stack" role="table">
        <caption>{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">Seller</th>
            <th role="columnheader" scope="col">Zone</th>
            <th role="columnheader" scope="col" className="is-numeric">Available (kWh)</th>
            <th role="columnheader" scope="col" className="is-numeric">Price ({PRICE_UNIT}/kWh)</th>
            <th role="columnheader" scope="col" className="is-numeric">Value ({PRICE_UNIT})</th>
            <th role="columnheader" scope="col">Status</th>
            <th role="columnheader" scope="col">Expires (UTC)</th>
            <th role="columnheader" scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {listings.map((listing) => (
            <tr key={listing.id} role="row">
              <td role="cell" data-label="Seller">
                {listing.seller.name}
                {String(listing.seller.id) === actingParticipantId ? (
                  <>
                    {' '}
                    <span className="badge badge--info">Your listing</span>
                  </>
                ) : null}
                <br />
                <span className="table-sub">{listing.seller.role}</span>
              </td>
              <td role="cell" data-label="Zone">{listing.zone.name}</td>
              <td role="cell" className="is-numeric" data-label="Available (kWh)">{formatKwh(listing.remainingKwh)}</td>
              <td role="cell" className="is-numeric" data-label="Price (credits/kWh)">{formatPrice(listing.pricePerKwh)}</td>
              <td role="cell" className="is-numeric" data-label="Value (credits)">{formatPrice(listing.remainingValue)}</td>
              <td role="cell" data-label="Status">
                <ListingStatusBadge status={listing.status} storedStatus={listing.storedStatus} />
              </td>
              <td role="cell" data-label="Expires (UTC)">
                <time dateTime={listing.expiresAt}>{formatDateTimeUtc(listing.expiresAt)}</time>
              </td>
              <td role="cell" data-label="" className="cell-action">
                {onBuy &&
                listing.status === 'open' &&
                String(listing.seller.id) !== actingParticipantId &&
                actingParticipantRole !== 'operator' ? (
                  <button type="button" className="btn btn--primary" onClick={() => onBuy(listing)}>
                    Buy
                  </button>
                ) : null}{' '}
                <Link to={`/marketplace/${listing.id}`} className="btn">
                  View
                  <span className="visually-hidden">
                    {' '}
                    listing {listing.id} from {listing.seller.name}, {formatCount(listing.remainingKwh)} kWh
                  </span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
