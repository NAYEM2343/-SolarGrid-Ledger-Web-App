import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import ErrorState from '../../../components/feedback/ErrorState.jsx';
import LoadingState from '../../../components/feedback/LoadingState.jsx';
import Notice from '../../../components/feedback/Notice.jsx';
import CancelListingPanel from '../components/CancelListingPanel.jsx';
import ListingDetails from '../components/ListingDetails.jsx';
import { useDemoIdentity } from '../context/DemoIdentityContext.jsx';
import { useListing } from '../hooks/useListing.js';
import { cancelListing } from '../services/marketplaceService.js';
import { describeUnavailable } from '../utils/format.js';

export default function ListingDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { actingParticipantId, actingParticipant } = useDemoIdentity();
  const { status, listing, error, reload } = useListing(id, actingParticipantId);
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  useEffect(() => {
    document.title = `Listing ${id} | SolarGrid Ledger`;
  }, [id]);

  async function handleCancel() {
    await cancelListing(id, { actingParticipantId });
    setNotice('The listing was cancelled.');
    reload();
  }

  let body;
  if (status === 'loading' && !listing) {
    body = <LoadingState message="Loading listing…" />;
  } else if (status === 'error') {
    body = <ErrorState title="This listing could not be loaded" error={error} onRetry={reload} />;
  } else {
    let permission;
    if (listing.actions.canEdit || listing.actions.canCancel) {
      permission = (
        <div className="listing-actions">
          {listing.actions.canEdit ? (
            <Link to={`/marketplace/${listing.id}/edit`} className="btn btn--primary">
              Edit listing
            </Link>
          ) : null}
          {listing.actions.canCancel ? <CancelListingPanel onConfirm={handleCancel} /> : null}
        </div>
      );
    } else if (listing.status !== 'open') {
      permission = <p className="listing-note">{describeUnavailable(listing.status)} It can no longer be edited or cancelled.</p>;
    } else if (!actingParticipant) {
      permission = <p className="listing-note">Choose a demo participant above to manage your own listings.</p>;
    } else {
      permission = (
        <p className="listing-note">
          Only the seller, {listing.seller.name}, can edit or cancel this listing. You are acting as{' '}
          {actingParticipant.name}.
        </p>
      );
    }

    body = (
      <>
        <ListingDetails listing={listing} />
        {permission}
        <p className="listing-note">Buying from listings is not part of this release; this page shows the offer only.</p>
      </>
    );
  }

  return (
    <div className="marketplace__page">
      <p>
        <Link to="/marketplace">&larr; Back to all listings</Link>
      </p>
      <h1>Listing {id}</h1>
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {body}
    </div>
  );
}
