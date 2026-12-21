import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { PlusIcon } from '../../../components/common/Icons.jsx';
import Pagination from '../../../components/common/Pagination.jsx';
import DemoDataNotice from '../../../components/feedback/DemoDataNotice.jsx';
import EmptyState from '../../../components/feedback/EmptyState.jsx';
import ErrorState from '../../../components/feedback/ErrorState.jsx';
import LoadingState from '../../../components/feedback/LoadingState.jsx';
import { useZones } from '../../dashboard/hooks/useZones.js';
import ListingFilters from '../components/ListingFilters.jsx';
import ListingsTable from '../components/ListingsTable.jsx';
import TradeForm from '../TradeForm.jsx';
import { useDemoIdentity } from '../context/DemoIdentityContext.jsx';
import { LISTINGS_PAGE_SIZE, useListings } from '../hooks/useListings.js';
import { useListingFilters } from '../hooks/useListingFilters.js';
import { formatCount } from '../utils/format.js';

export default function MarketplacePage() {
  const { actingParticipantId, actingParticipant } = useDemoIdentity();
  const [buyingListing, setBuyingListing] = useState(null);
  const { filters, apiFilters, applyFilters, setPage, resetFilters, hasActiveFilters } = useListingFilters();
  const zonesState = useZones();
  const { status, listings, meta, error, reload } = useListings(apiFilters, actingParticipantId);

  useEffect(() => {
    document.title = 'Energy marketplace | SolarGrid Ledger';
  }, []);

  let content;
  if (status === 'loading') {
    content = <LoadingState message="Loading listings…" />;
  } else if (status === 'error') {
    content = <ErrorState title="Listings could not be loaded" error={error} onRetry={reload} />;
  } else if (meta.total === 0) {
    content = (
      <EmptyState
        title="No listings match these filters"
        description="Try a different zone, status or price range, or reset the filters to see every listing."
        actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
        onAction={hasActiveFilters ? resetFilters : undefined}
      />
    );
  } else if (listings.length === 0) {
    content = (
      <EmptyState
        title="That page has no listings"
        description={`There are ${formatCount(meta.total)} matching listings, but fewer than this page number needs.`}
        actionLabel="Go to the first page"
        onAction={() => setPage(1)}
      />
    );
  } else {
    content = (
      <>
        <ListingsTable
          listings={listings}
          actingParticipantId={actingParticipantId}
          actingParticipantRole={actingParticipant?.role}
          isDemoData={meta.isDemoData === true}
          onBuy={(listing) => setBuyingListing(listing)}
        />
        {buyingListing ? (
          <TradeForm
            listing={buyingListing}
            onTraded={() => {
              reload();
            }}
            onClose={() => setBuyingListing(null)}
          />
        ) : null}
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} limit={LISTINGS_PAGE_SIZE} onPageChange={setPage} label="Listings pages" />
      </>
    );
  }

  return (
    <div className="marketplace__page">
      <header className="marketplace__header">
        <div>
          <h1>Energy marketplace</h1>
          <p className="marketplace__lead">
            Browse energy that prosumers offer to other participants. Energy is in kilowatt-hours
            (kWh); prices are in demonstration credits per kWh.
          </p>
        </div>
        <Link to="/marketplace/new" className="btn btn--primary">
          <PlusIcon size={16} />
          Create a listing
        </Link>
      </header>

      {status === 'success' && meta.isDemoData ? (
        <DemoDataNotice>
          These listings, sellers and prices are seeded sample data from the mock repository. No real
          energy or money changes hands.
        </DemoDataNotice>
      ) : null}

      <ListingFilters
        filters={filters}
        zones={zonesState.zones}
        zonesUnavailable={zonesState.status === 'error'}
        canReset={hasActiveFilters}
        onApply={applyFilters}
        onReset={resetFilters}
      />

      <motion.section
        aria-labelledby="results-heading"
        aria-busy={status === 'loading'}
        className="marketplace__results"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: 'easeOut' }}
      >
        <h2 id="results-heading">
          Listings
          {status === 'success' ? <span className="marketplace__count"> ({formatCount(meta.total)} found)</span> : null}
        </h2>
        {content}
      </motion.section>
    </div>
  );
}
