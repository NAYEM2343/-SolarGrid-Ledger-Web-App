import { useState } from 'react';
import DemoNotice from '../../../components/common/DemoNotice.jsx';
import StateGate from '../../../components/feedback/StateGate.jsx';
import ViewStateSwitcher from '../../../components/feedback/ViewStateSwitcher.jsx';
import useViewState from '../../../components/feedback/useViewState.js';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import DashboardFilters from '../components/DashboardFilters.jsx';
import EnergySummaryCards from '../components/EnergySummaryCards.jsx';
import RecentReadingsTable from '../components/RecentReadingsTable.jsx';
import RecordReadingPanel from '../components/RecordReadingPanel.jsx';
import ZoneSummaryTable from '../components/ZoneSummaryTable.jsx';
import { computeTotals, filterByZone } from '../services/dashboardMetrics.js';
import { SAMPLE_READINGS, SAMPLE_ZONE_SUMMARY } from '../services/sampleDashboardData.js';

export default function DashboardPage() {
  const viewState = useViewState();
  const [zoneId, setZoneId] = useState('all');

  const zoneRows = viewState === 'empty' ? [] : filterByZone(SAMPLE_ZONE_SUMMARY, zoneId);
  const readingRows = viewState === 'empty' ? [] : filterByZone(SAMPLE_READINGS, zoneId);
  const totals = computeTotals(zoneRows);

  return (
    <div className="stack">
      <PageHeader
        title="Energy dashboard"
        description="Generation, consumption, and net surplus across microgrid zones, with the latest meter readings."
      />
      <DemoNotice />
      <ViewStateSwitcher />
      <DashboardFilters zoneId={zoneId} onZoneChange={setZoneId} />

      <StateGate
        state={viewState}
        isEmpty={zoneRows.length === 0}
        label="energy summary"
        rows={2}
        empty={{
          title: 'No energy data yet',
          description: 'Zone summaries appear here after meter readings are recorded for the selected zone.',
        }}
      >
        <EnergySummaryCards totals={totals} />
        <ZoneSummaryTable rows={zoneRows} />
      </StateGate>

      <div className="grid-two">
        <section aria-labelledby="readings-heading" className="stack">
          <h2 id="readings-heading">Recent readings</h2>
          <StateGate
            state={viewState}
            isEmpty={readingRows.length === 0}
            label="recent readings"
            rows={5}
            empty={{
              title: 'No meter readings',
              description: 'Readings for this zone and period will be listed here.',
            }}
          >
            <RecentReadingsTable rows={readingRows} />
          </StateGate>
        </section>
        <RecordReadingPanel />
      </div>
    </div>
  );
}
