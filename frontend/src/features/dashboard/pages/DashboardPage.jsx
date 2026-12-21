import { useEffect, useState } from 'react';
import { PlusIcon } from '../../../components/common/Icons.jsx';
import Street from '../../../components/data-display/Street.jsx';
import DemoDataNotice from '../../../components/feedback/DemoDataNotice.jsx';
import EmptyState from '../../../components/feedback/EmptyState.jsx';
import ErrorState from '../../../components/feedback/ErrorState.jsx';
import LoadingState from '../../../components/feedback/LoadingState.jsx';
import Notice from '../../../components/feedback/Notice.jsx';
import { formatDomainError } from '../../../services/errorMessages.js';
import { submitReading, verifyReading } from '../../../services/tradesApi.js';
import { useDemoIdentity } from '../../marketplace/context/DemoIdentityContext.jsx';
import DashboardFilters from '../components/DashboardFilters.jsx';
import DashboardSummary from '../components/DashboardSummary.jsx';
import ReadingsTable from '../components/ReadingsTable.jsx';
import ZoneSummaryList from '../components/ZoneSummaryList.jsx';
import { useDashboardData } from '../hooks/useDashboardData.js';
import { useDashboardFilters } from '../hooks/useDashboardFilters.js';
import { useZones } from '../hooks/useZones.js';
import { deleteReading } from '../services/dashboardService.js';
import { describePeriod, formatCount } from '../utils/format.js';
import '../dashboard.css';

export function currentUtcTimestamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function useDemoIdentityOptional() {
  try {
    return useDemoIdentity();
  } catch {
    return null;
  }
}

export default function DashboardPage() {
  const identity = useDemoIdentityOptional();
  const actingParticipant = identity?.actingParticipant ?? null;
  const isOperator = actingParticipant?.role === 'operator';
  const canSubmitReading =
    actingParticipant &&
    (actingParticipant.role === 'prosumer' || actingParticipant.role === 'consumer');

  const { filters, setFilter, resetFilters, hasActiveFilters, validationError } =
    useDashboardFilters();
  const zonesState = useZones();
  const { status, summary, readings, error, reload } = useDashboardData(
    filters,
    validationError === null,
  );

  const [showSubmit, setShowSubmit] = useState(false);
  const [formState, setFormState] = useState(() => ({
    recordedAt: currentUtcTimestamp(),
    generatedKwh: '0',
    consumedKwh: '10',
    batteryStateOfChargePct: '',
  }));
  const [submitBusy, setSubmitBusy] = useState(false);
  const [verifyingId, setVerifyingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [actionNotice, setActionNotice] = useState(null); // { tone, text }

  useEffect(() => {
    document.title = 'Energy dashboard | SolarGrid Ledger';
  }, []);

  async function handleSubmitReading(event) {
    event.preventDefault();
    if (!actingParticipant) return;
    setSubmitBusy(true);
    setActionNotice(null);
    try {
      const payload = {
        participantId: actingParticipant.id,
        recordedAt: formState.recordedAt.trim(),
        generatedKwh:
          actingParticipant.role === 'consumer' ? 0 : Number(formState.generatedKwh),
        consumedKwh: Number(formState.consumedKwh),
        ...(formState.batteryStateOfChargePct.trim() !== ''
          ? { batteryStateOfChargePct: Number(formState.batteryStateOfChargePct) }
          : {}),
      };
      await submitReading(payload);
      setActionNotice({
        tone: 'success',
        text: 'Meter reading submitted as unverified. An operator must verify it before it counts toward sellable surplus.',
      });
      setShowSubmit(false);
      setFormState((s) => ({ ...s, recordedAt: currentUtcTimestamp() }));
      reload();
      identity?.refreshActorMetrics?.();
    } catch (err) {
      setActionNotice({ tone: 'error', text: formatDomainError(err) });
    } finally {
      setSubmitBusy(false);
    }
  }

  async function handleVerify(readingId) {
    setVerifyingId(readingId);
    setActionNotice(null);
    try {
      await verifyReading(readingId);
      setActionNotice({
        tone: 'success',
        text: `Reading #${readingId} verified. Verified surplus and listing capacity updated.`,
      });
      reload();
      identity?.refreshActorMetrics?.();
    } catch (err) {
      setActionNotice({ tone: 'error', text: formatDomainError(err) });
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleDelete(readingId) {
    if (!actingParticipant) return;
    setDeletingId(readingId);
    setActionNotice(null);
    try {
      await deleteReading(readingId, actingParticipant.id);
      setActionNotice({
        tone: 'success',
        text: `Unverified reading #${readingId} deleted.`,
      });
      reload();
      identity?.refreshActorMetrics?.();
    } catch (err) {
      setActionNotice({ tone: 'error', text: formatDomainError(err) });
    } finally {
      setDeletingId(null);
    }
  }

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
          actingParticipant={actingParticipant}
          isOperator={isOperator}
          verifyingId={verifyingId}
          deletingId={deletingId}
          onVerify={handleVerify}
          onDelete={handleDelete}
        />
      </>
    );
  }

  return (
    <div className="dashboard">
      <header className="dashboard__header">
        <div>
          <h1>Energy dashboard</h1>
          <p className="dashboard__lead">
            Energy generated, consumed and left over as surplus across microgrid zones. All energy
            values are in kilowatt-hours (kWh).
          </p>
        </div>
        {canSubmitReading ? (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() =>
              setShowSubmit((open) => {
                if (!open) setFormState((s) => ({ ...s, recordedAt: currentUtcTimestamp() }));
                return !open;
              })
            }
          >
            <PlusIcon size={16} />
            {showSubmit ? 'Close form' : 'Submit Meter Reading'}
          </button>
        ) : null}
      </header>

      {actionNotice ? <Notice tone={actionNotice.tone}>{actionNotice.text}</Notice> : null}

      <Street
        zones={zonesState.zones}
        zoneSummaries={summary?.data?.zones ?? []}
        selectedZoneId={filters.zoneId}
        onSelectZone={(zoneId) => setFilter('zoneId', zoneId)}
      />

      {showSubmit && canSubmitReading ? (
        <form
          className="filters card"
          aria-label="Submit meter reading"
          onSubmit={handleSubmitReading}
        >
          <h2>Submit meter reading for {actingParticipant.name}</h2>
          <p className="filters__hint">
            New readings default to <strong>unverified</strong> until a grid operator verifies them.
            {actingParticipant.role === 'consumer'
              ? ' Consumers are constrained to 0 kWh generated.'
              : ''}
          </p>
          <div className="filters__grid">
            <div className="field">
              <label className="field__label" htmlFor="reading-recorded-at">
                Recorded at (UTC ISO 8601)
              </label>
              <input
                id="reading-recorded-at"
                className="field__control"
                value={formState.recordedAt}
                onChange={(e) => setFormState((s) => ({ ...s, recordedAt: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="reading-generated">
                Generated (kWh)
              </label>
              <input
                id="reading-generated"
                className="field__control"
                type="number"
                step="0.001"
                min="0"
                max="10000"
                disabled={actingParticipant.role === 'consumer'}
                value={actingParticipant.role === 'consumer' ? '0' : formState.generatedKwh}
                onChange={(e) => setFormState((s) => ({ ...s, generatedKwh: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="reading-consumed">
                Consumed (kWh)
              </label>
              <input
                id="reading-consumed"
                className="field__control"
                type="number"
                step="0.001"
                min="0"
                max="10000"
                value={formState.consumedKwh}
                onChange={(e) => setFormState((s) => ({ ...s, consumedKwh: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="reading-battery">
                Battery SoC (%, optional)
              </label>
              <input
                id="reading-battery"
                className="field__control"
                type="number"
                step="1"
                min="0"
                max="100"
                value={formState.batteryStateOfChargePct}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, batteryStateOfChargePct: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="filters__actions">
            <button type="submit" className="btn btn--primary" disabled={submitBusy}>
              {submitBusy ? 'Submitting…' : 'Submit reading'}
            </button>
            <button type="button" className="btn" onClick={() => setShowSubmit(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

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
