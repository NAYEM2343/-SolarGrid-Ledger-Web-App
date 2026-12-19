import { useEffect } from 'react';
import DemoDataNotice from '../../../components/feedback/DemoDataNotice.jsx';
import EmptyState from '../../../components/feedback/EmptyState.jsx';
import ErrorState from '../../../components/feedback/ErrorState.jsx';
import LoadingState from '../../../components/feedback/LoadingState.jsx';
import DashboardFilters from '../components/DashboardFilters.jsx';
import DashboardSummary from '../components/DashboardSummary.jsx';
import ReadingsTable from '../components/ReadingsTable.jsx';
import ZoneSummaryList from '../components/ZoneSummaryList.jsx';
import { useDashboardData } from '../hooks/useDashboardData.js';
import { useDashboardFilters } from '../hooks/useDashboardFilters.js';
import { useZones } from '../hooks/useZones.js';
import { describePeriod, formatCount } from '../utils/format.js';
import '../dashboard.css';

export default function DashboardPage() {
  const { filters, setFilter, resetFilters, hasActiveFilters, validationError } =
    useDashboardFilters();
  const zonesState = useZones();
  const { status, summary, readings, error, reload } = useDashboardData(
    filters,
    validationError === null,
  );

  useEffect(() => {
    document.title = 'Energy dashboard | SolarGrid Ledger';
  }, []);

  const selectedZone = zonesState.zones.find((zone) => String(zone.id) === filters.zoneId);
  const isEmpty = status === 'success' && summary.data.totals.readingCount === 0;
  const isDemoData = status === 'success' && summary.meta.isDemoData === true;

  let content;
  if (validationError) {
    content = (
      <div className="state">
        <p className="state__text">Fix the date range above to see energy data.</p>
      </div>
    );
  } else if (status === 'loading') {
    content = <LoadingState message="Loading energy data…" />;
  } else if (status === 'error') {
    content = (
      <ErrorState title="Energy data could not be loaded" error={error} onRetry={reload} />
    );
  } else if (isEmpty) {
    content = (
      <EmptyState
        title="No meter readings for these filters"
        description={`No readings were recorded for ${
          selectedZone ? selectedZone.name : 'any zone'
        } in ${describePeriod(summary.data.period)}. Try a wider date range or a different zone.`}
        actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
        onAction={hasActiveFilters ? resetFilters : undefined}
      />
    );
  } else {
    content = (
      <>
        <DashboardSummary
          period={summary.data.period}
          totals={summary.data.totals}
          zoneName={selectedZone?.name}
        />
        <ZoneSummaryList zones={summary.data.zones} />
        <ReadingsTable
          readings={readings.data}
          total={readings.meta.total}
          isDemoData={readings.meta.isDemoData === true}
        />
      </>
    );
  }

  return (
    <div className="dashboard">
      <header className="dashboard__header">
        <h1>Energy dashboard</h1>
        <p className="dashboard__lead">
          Energy generated, consumed and left over as surplus across microgrid zones. All energy
          values are in kilowatt-hours (kWh).
        </p>
      </header>

      {isDemoData ? <DemoDataNotice /> : null}

      <DashboardFilters
        filters={filters}
        zones={zonesState.zones}
        zonesUnavailable={zonesState.status === 'error'}
        validationError={validationError}
        canReset={hasActiveFilters}
        onChange={setFilter}
        onReset={resetFilters}
      />

      <div className="dashboard__results" aria-busy={status === 'loading' && !validationError}>
        {content}
      </div>

      {/* Announces completed loads to screen readers without re-reading the page. */}
      <p className="visually-hidden" role="status">
        {status === 'success' && !validationError
          ? `Energy data loaded: ${formatCount(summary.data.totals.readingCount)} readings.`
          : ''}
      </p>
    </div>
  );
}
