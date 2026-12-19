import { useState } from 'react';
import { ROUTES } from '../../../app/routes.js';
import Button, { LinkButton } from '../../../components/common/Button.jsx';
import DemoNotice from '../../../components/common/DemoNotice.jsx';
import StateGate from '../../../components/feedback/StateGate.jsx';
import ViewStateSwitcher from '../../../components/feedback/ViewStateSwitcher.jsx';
import useViewState from '../../../components/feedback/useViewState.js';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import ListingCard from '../components/ListingCard.jsx';
import ListingFilters from '../components/ListingFilters.jsx';
import { DEFAULT_LISTING_FILTERS, queryListings } from '../services/listingQuery.js';
import { SAMPLE_LISTINGS } from '../services/sampleListings.js';

const ACTION_NOTE_ID = 'listing-action-note';

export default function MarketplacePage() {
  const viewState = useViewState();
  const [filters, setFilters] = useState(DEFAULT_LISTING_FILTERS);

  const source = viewState === 'empty' ? [] : SAMPLE_LISTINGS;
  const listings = queryListings(source, filters);
  const filteredToNothing = source.length > 0 && listings.length === 0;
  const resetFilters = () => setFilters(DEFAULT_LISTING_FILTERS);

  const emptyProps = filteredToNothing
    ? {
        title: 'No listings match these filters',
        description: 'Try a different seller, zone, or status.',
        action: <Button variant="secondary" onClick={resetFilters}>Clear filters</Button>,
      }
    : {
        title: 'No energy listings yet',
        description: 'When a prosumer offers surplus energy, the listing appears here.',
        action: <LinkButton to={ROUTES.marketplaceNew}>Create the first listing</LinkButton>,
      };

  return (
    <div className="stack">
      <PageHeader
        title="Energy marketplace"
        description="Browse surplus solar energy offered by prosumers in the microgrid. Compare price, zone, and availability."
        actions={<LinkButton to={ROUTES.marketplaceNew}>Create listing</LinkButton>}
      />
      <DemoNotice>
        Listings are fictional sample data. Search, filters, and sorting run in your browser only. Trading is not available yet.
      </DemoNotice>
      <ViewStateSwitcher />
      <ListingFilters filters={filters} onChange={setFilters} onReset={resetFilters} />
      <p id={ACTION_NOTE_ID} className="field-hint">
        “Preview trade” is unavailable until the trade preview API is connected.
      </p>
      <p className="text-muted" role="status" aria-live="polite">
        {viewState === 'ready' ? `${listings.length} of ${source.length} listings shown` : null}
      </p>
      <StateGate
        state={viewState}
        isEmpty={listings.length === 0}
        label="energy listings"
        rows={3}
        empty={emptyProps}
      >
        <div className="grid-cards">
          {listings.map((listing) => (
            <ListingCard key={listing.id} listing={listing} actionNoteId={ACTION_NOTE_ID} />
          ))}
        </div>
      </StateGate>
    </div>
  );
}
