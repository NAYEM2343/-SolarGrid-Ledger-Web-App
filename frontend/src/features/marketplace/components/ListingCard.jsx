import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import { formatDate, formatKwh, formatMoney } from '../../../services/format.js';
import { zoneName } from '../../../services/sampleZones.js';
import { LISTING_STATUS_LABEL, LISTING_STATUS_TONE } from '../services/sampleListings.js';

export default function ListingCard({ listing, actionNoteId }) {
  return (
    <article className="card listing-card" aria-label={`Listing ${listing.id} from ${listing.sellerName}`}>
      <header>
        <h3>{listing.sellerName}</h3>
        <Badge tone={LISTING_STATUS_TONE[listing.status]}>{LISTING_STATUS_LABEL[listing.status]}</Badge>
      </header>
      <dl className="listing-meta">
        <dt>Zone</dt><dd>{zoneName(listing.zoneId)}</dd>
        <dt>Available</dt><dd>{formatKwh(listing.remainingKwh)}</dd>
        <dt>Price</dt><dd>{formatMoney(listing.pricePerKwh)} per kWh</dd>
        <dt>Listed</dt><dd>{formatDate(listing.createdAt)}</dd>
        <dt>Expires</dt><dd>{formatDate(listing.expiresAt)}</dd>
      </dl>
      <Button variant="secondary" size="small" disabled describedBy={actionNoteId}>
        Preview trade
      </Button>
    </article>
  );
}
