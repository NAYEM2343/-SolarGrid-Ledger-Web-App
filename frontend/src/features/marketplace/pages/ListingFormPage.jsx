import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ErrorState from '../../../components/feedback/ErrorState.jsx';
import LoadingState from '../../../components/feedback/LoadingState.jsx';
import Notice from '../../../components/feedback/Notice.jsx';
import ListingDetails from '../components/ListingDetails.jsx';
import ListingForm from '../components/ListingForm.jsx';
import { useDemoIdentity } from '../context/DemoIdentityContext.jsx';
import { useListing } from '../hooks/useListing.js';
import { useListingCapacity } from '../hooks/useListingCapacity.js';
import { createListing, updateListing } from '../services/marketplaceService.js';
import { describeUnavailable, formatKwh } from '../utils/format.js';
import { initialValuesFor } from '../utils/listingForm.js';

const EMPTY_VALUES = { quantityKwh: '', pricePerKwh: '', expiresOn: '' };

// Create mode: /marketplace/new. Edit mode: /marketplace/:id/edit.
export default function ListingFormPage({ mode }) {
  const isEdit = mode === 'edit';
  const { id } = useParams();
  const navigate = useNavigate();
  const { actingParticipantId, actingParticipant, participantsStatus } = useDemoIdentity();

  useEffect(() => {
    document.title = `${isEdit ? 'Edit' : 'Create'} listing | SolarGrid Ledger`;
  }, [isEdit]);

  return (
    <div className="marketplace__page">
      <p>
        <Link to={isEdit ? `/marketplace/${id}` : '/marketplace'}>
          &larr; {isEdit ? 'Back to the listing' : 'Back to all listings'}
        </Link>
      </p>
      <h1>{isEdit ? `Edit listing ${id}` : 'Create a listing'}</h1>
      {isEdit ? (
        <EditBody id={id} navigate={navigate} actingParticipantId={actingParticipantId} />
      ) : (
        <CreateBody
          navigate={navigate}
          actingParticipantId={actingParticipantId}
          actingParticipant={actingParticipant}
          directoryLoading={participantsStatus === 'loading'}
        />
      )}
    </div>
  );
}

function CreateBody({ navigate, actingParticipantId, actingParticipant, directoryLoading }) {
  const isProsumer = actingParticipant?.role === 'prosumer';
  const { status, capacity, error, reload } = useListingCapacity(isProsumer ? actingParticipantId : '');

  if (directoryLoading) return <LoadingState message="Loading participants…" />;
  if (!actingParticipant) {
    return <Notice tone="info">Choose a demo participant above to create a listing. Only prosumers can offer energy.</Notice>;
  }
  if (!isProsumer) {
    return (
      <Notice tone="warning">
        {actingParticipant.name} is a {actingParticipant.role}. Only prosumers can create listings, so choose a prosumer above.
      </Notice>
    );
  }
  if (status === 'loading') return <LoadingState message="Checking how much energy you can offer…" />;
  if (status === 'error') return <ErrorState title="Your listing capacity could not be loaded" error={error} onRetry={reload} />;

  if (capacity.availableKwh <= 0) {
    return (
      <Notice tone="warning" title="No energy available to list">
        <p>
          {actingParticipant.name} has {formatKwh(capacity.verifiedSurplusKwh)} kWh of verified surplus and{' '}
          {formatKwh(capacity.committedKwh)} kWh already listed or sold, so there is nothing left to offer.
        </p>
      </Notice>
    );
  }

  return (
    <>
      <Notice tone="info">
        <p>
          Listing as <strong>{actingParticipant.name}</strong> in {actingParticipant.zone.name} (demo participant). The
          server sets the seller, zone and value. You can offer up to{' '}
          <strong>{formatKwh(capacity.availableKwh)} kWh</strong>: verified surplus {formatKwh(capacity.verifiedSurplusKwh)}{' '}
          kWh minus {formatKwh(capacity.committedKwh)} kWh already listed or sold.
        </p>
      </Notice>
      <ListingForm
        mode="create"
        initialValues={EMPTY_VALUES}
        availableKwh={capacity.availableKwh}
        backTo="/marketplace"
        onSubmit={async (body) => {
          const { data } = await createListing(body, { actingParticipantId });
          navigate(`/marketplace/${data.id}`, { state: { notice: 'Your listing was created.' } });
        }}
      />
    </>
  );
}

function EditBody({ id, navigate, actingParticipantId }) {
  const { status, listing, error, reload } = useListing(id, actingParticipantId);

  if (status === 'loading' && !listing) return <LoadingState message="Loading listing…" />;
  if (status === 'error') return <ErrorState title="This listing could not be loaded" error={error} onRetry={reload} />;

  if (!listing.actions.canEdit) {
    return (
      <>
        <Notice tone="warning" title="This listing cannot be edited">
          <p>
            {listing.status !== 'open'
              ? describeUnavailable(listing.status)
              : actingParticipantId
                ? `Only the seller, ${listing.seller.name}, can edit it. Choose that participant above.`
                : 'Choose the seller as your demo participant above to edit it.'}
          </p>
        </Notice>
        <ListingDetails listing={listing} />
      </>
    );
  }

  return (
    <>
      <ListingDetails listing={listing} />
      <ListingForm
        mode="edit"
        initialValues={initialValuesFor(listing)}
        backTo={`/marketplace/${id}`}
        onSubmit={async (body) => {
          await updateListing(id, body, { actingParticipantId });
          navigate(`/marketplace/${id}`, { state: { notice: 'Your changes were saved.' } });
        }}
      />
    </>
  );
}
