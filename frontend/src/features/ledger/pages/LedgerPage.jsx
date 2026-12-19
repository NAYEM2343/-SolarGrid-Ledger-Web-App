import { useState } from 'react';
import { ROUTES } from '../../../app/routes.js';
import Button, { LinkButton } from '../../../components/common/Button.jsx';
import DemoNotice from '../../../components/common/DemoNotice.jsx';
import StateGate from '../../../components/feedback/StateGate.jsx';
import ViewStateSwitcher from '../../../components/feedback/ViewStateSwitcher.jsx';
import useViewState from '../../../components/feedback/useViewState.js';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import LedgerFilters from '../components/LedgerFilters.jsx';
import LedgerSummary from '../components/LedgerSummary.jsx';
import LedgerTable from '../components/LedgerTable.jsx';
import { DEFAULT_LEDGER_FILTERS, filterLedger, summarizeLedger } from '../services/ledgerQuery.js';
import { SAMPLE_LEDGER } from '../services/sampleLedger.js';

export default function LedgerPage() {
  const viewState = useViewState();
  const [filters, setFilters] = useState(DEFAULT_LEDGER_FILTERS);
  const resetFilters = () => setFilters(DEFAULT_LEDGER_FILTERS);

  const source = viewState === 'empty' ? [] : SAMPLE_LEDGER;
  const rows = filterLedger(source, filters);
  const filteredToNothing = source.length > 0 && rows.length === 0;

  const emptyProps = filteredToNothing
    ? {
        title: 'No trades match these filters',
        description: 'Try a different status or zone.',
        action: <Button variant="secondary" onClick={resetFilters}>Clear filters</Button>,
      }
    : {
        title: 'No trades recorded yet',
        description: 'Completed peer-to-peer trades are listed here with buyer, seller, quantity, and amount.',
        action: <LinkButton to={ROUTES.marketplace}>Browse marketplace</LinkButton>,
      };

  return (
    <div className="stack">
      <PageHeader
        title="Energy ledger"
        description="A record of peer-to-peer energy trades: who bought from whom, how much, at what price, and whether the trade stands."
      />
      <DemoNotice>
        Ledger entries are fictional sample data. Demo trades are a course exercise, not real financial or physical energy settlement.
      </DemoNotice>
      <ViewStateSwitcher />
      <LedgerFilters filters={filters} onChange={setFilters} onReset={resetFilters} />
      <StateGate state={viewState} isEmpty={rows.length === 0} label="ledger entries" rows={5} empty={emptyProps}>
        <LedgerSummary summary={summarizeLedger(rows)} />
        <LedgerTable rows={rows} />
      </StateGate>
    </div>
  );
}
