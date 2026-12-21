import { useEffect, useState } from 'react';
import {
  fetchActivity, fetchEnergy, fetchParticipantSummary, fetchTrades, fetchZoneComparison,
} from '../../../services/analyticsReportingApi.js';
import { useAnalyticsReport } from '../hooks/useAnalyticsReport.js';
import { defaultRange, formatNumber, formatPrice } from '../analyticsFormat.js';
import AnalyticsFilters from '../components/AnalyticsFilters.jsx';
import BarChart from '../components/BarChart.jsx';
import ReportSection from '../components/ReportSection.jsx';
import '../analytics-reporting.css';

const KWH = 'kWh';
const CREDITS = 'demo credits';
const n2 = (v) => formatNumber(v, 2);
const shortDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(5) : v);
const noData = 'No data in this period. Try a wider date range or a different zone.';

export default function ReportingAnalyticsPage() {
  const [filters, setFilters] = useState(() => ({ ...defaultRange(30), groupBy: 'day', zoneId: '' }));
  const range = { from: filters.from, to: filters.to };

  useEffect(() => {
    document.title = 'Reports & analytics | SolarGrid Ledger';
  }, []);

  const energy = useAnalyticsReport(fetchEnergy, filters);
  const trades = useAnalyticsReport(fetchTrades, filters);
  const activity = useAnalyticsReport(fetchActivity, filters);
  const zones = useAnalyticsReport(fetchZoneComparison, range);
  const people = useAnalyticsReport(fetchParticipantSummary, { ...range, zoneId: filters.zoneId });

  const demoLabel = energy.meta?.demoLabel ?? zones.meta?.demoLabel ?? 'Demo data: fictional records for course demonstration.';
  const zoneOptions = zones.data?.zones ?? [];
  const e = energy.data?.totals;
  const t = trades.data?.totals;

  return (
    <div className="sgl-analytics">
      <h1>Reports &amp; analytics</h1>
      <p className="sgl-banner" role="note">
        <strong>{demoLabel}</strong> Energy is shown in kWh; money is in demo credits, not real currency.
        Dates and times are UTC.
      </p>

      <AnalyticsFilters value={filters} zones={zoneOptions} onApply={setFilters} />

      {e && t && (
        <dl className="sgl-kpis" aria-label="Key totals for the selected period">
          <div><dt>Generated</dt><dd>{n2(e.generatedKwh)} {KWH}</dd></div>
          <div><dt>Consumed</dt><dd>{n2(e.consumedKwh)} {KWH}</dd></div>
          <div><dt>Net surplus</dt><dd>{n2(e.surplusKwh)} {KWH}</dd></div>
          <div><dt>Traded</dt><dd>{n2(t.tradedKwh)} {KWH}</dd></div>
          <div><dt>Settlement</dt><dd>{n2(t.settlementAmount)} {CREDITS}</dd></div>
        </dl>
      )}

      <ReportSection
        title="Energy generated, consumed and surplus"
        description="Verified meter readings, grouped by the selected period."
        state={energy}
        isEmpty={(d) => d.totals.readingCount === 0}
        emptyMessage={`No verified meter readings. ${noData}`}
        summary={(d) =>
          `From ${filters.from} to ${filters.to}, verified readings total ${n2(d.totals.generatedKwh)} ${KWH} generated and ${n2(d.totals.consumedKwh)} ${KWH} consumed: a net ${d.totals.surplusKwh >= 0 ? 'surplus' : 'deficit'} of ${n2(Math.abs(d.totals.surplusKwh))} ${KWH}, across ${d.periods.length} ${filters.groupBy} period(s).`}
        chart={(d) => (
          <BarChart rows={d.periods} labelKey="periodStart" formatX={shortDate} unit={KWH}
            summary={`Generated, consumed and net surplus in ${KWH} for ${d.periods.length} periods. Totals: ${n2(d.totals.generatedKwh)}, ${n2(d.totals.consumedKwh)}, ${n2(d.totals.surplusKwh)}.`}
            series={[{ key: 'generatedKwh', label: 'Generated' }, { key: 'consumedKwh', label: 'Consumed' }, { key: 'surplusKwh', label: 'Net surplus' }]} />
        )}
        tables={(d) => [{
          caption: 'Energy by period',
          columns: [
            { key: 'periodLabel', label: 'Period' },
            { key: 'generatedKwh', label: 'Generated', unit: KWH, numeric: true, format: n2 },
            { key: 'consumedKwh', label: 'Consumed', unit: KWH, numeric: true, format: n2 },
            { key: 'surplusKwh', label: 'Net surplus', unit: KWH, numeric: true, format: n2 },
            { key: 'readingCount', label: 'Readings', numeric: true },
          ],
          rows: d.periods,
        }]}
      />

      <ReportSection
        title="Energy traded"
        description="Completed peer-to-peer trades only."
        state={trades}
        isEmpty={(d) => d.totals.tradeCount === 0}
        emptyMessage={`No completed trades. ${noData}`}
        summary={(d) =>
          `${d.totals.tradeCount} completed trade(s) moved ${n2(d.totals.tradedKwh)} ${KWH} for ${n2(d.totals.settlementAmount)} ${CREDITS}.`}
        chart={(d) => (
          <BarChart rows={d.periods} labelKey="periodStart" formatX={shortDate} unit={KWH}
            summary={`Energy traded per period in ${KWH}. Total ${n2(d.totals.tradedKwh)} ${KWH}.`}
            series={[{ key: 'tradedKwh', label: 'Energy traded' }]} />
        )}
        tables={(d) => [{
          caption: 'Completed trades by period',
          columns: [
            { key: 'periodLabel', label: 'Period' },
            { key: 'tradedKwh', label: 'Energy traded', unit: KWH, numeric: true, format: n2 },
            { key: 'tradeCount', label: 'Trades', numeric: true },
            { key: 'settlementAmount', label: 'Settlement', unit: CREDITS, numeric: true, format: n2 },
            { key: 'averagePricePerKwh', label: 'Avg price', unit: `${CREDITS}/kWh`, numeric: true, format: formatPrice },
          ],
          rows: d.periods,
        }]}
      />

      <ReportSection
        title="Listing activity and trade status"
        description="Listings created per period, with listing and trade status summaries."
        state={activity}
        isEmpty={(d) => d.totals.listingsCreated === 0 && d.totals.tradesRecorded === 0}
        emptyMessage={`No listings or trades. ${noData}`}
        summary={(d) =>
          `${d.totals.listingsCreated} listing(s) offering ${n2(d.totals.offeredKwh)} ${KWH} were created, and ${d.totals.tradesRecorded} trade(s) were recorded across all statuses.`}
        chart={(d) => (
          <BarChart rows={d.listingPeriods} labelKey="periodStart" formatX={shortDate} unit={KWH}
            summary={`Energy offered in new listings per period, in ${KWH}.`}
            series={[{ key: 'offeredKwh', label: 'Energy offered' }]} />
        )}
        tables={(d) => [
          {
            caption: 'Listings created by period',
            columns: [
              { key: 'periodLabel', label: 'Period' },
              { key: 'listingsCreated', label: 'Listings', numeric: true },
              { key: 'offeredKwh', label: 'Offered', unit: KWH, numeric: true, format: n2 },
            ],
            rows: d.listingPeriods,
          },
          {
            caption: 'Listing status summary',
            columns: [
              { key: 'status', label: 'Status' },
              { key: 'listingCount', label: 'Listings', numeric: true },
              { key: 'offeredKwh', label: 'Offered', unit: KWH, numeric: true, format: n2 },
              { key: 'remainingKwh', label: 'Remaining', unit: KWH, numeric: true, format: n2 },
            ],
            rows: d.listingStatusSummary,
          },
          {
            caption: 'Trade status summary',
            columns: [
              { key: 'status', label: 'Status' },
              { key: 'tradeCount', label: 'Trades', numeric: true },
              { key: 'energyKwh', label: 'Energy', unit: KWH, numeric: true, format: n2 },
              { key: 'settlementAmount', label: 'Settlement', unit: CREDITS, numeric: true, format: n2 },
            ],
            rows: d.tradeStatusSummary,
          },
        ]}
      />

      <ReportSection
        title="Zone comparison"
        description="All zones for the selected dates (the zone filter does not apply here)."
        state={zones}
        isEmpty={(d) => d.totals.generatedKwh === 0 && d.totals.tradeCount === 0 && d.totals.listingsCreated === 0}
        emptyMessage={`No zone activity. ${noData}`}
        summary={(d) => `${d.zones[0].zoneName} generated the most (${n2(d.zones[0].generatedKwh)} ${KWH}) across ${d.zones.length} zones.`}
        chart={(d) => (
          <BarChart rows={d.zones} labelKey="zoneName" unit={KWH}
            summary={`Generated, consumed and traded energy per zone in ${KWH}.`}
            series={[{ key: 'generatedKwh', label: 'Generated' }, { key: 'consumedKwh', label: 'Consumed' }, { key: 'tradedKwh', label: 'Traded' }]} />
        )}
        tables={(d) => [{
          caption: 'Zone comparison',
          columns: [
            { key: 'zoneName', label: 'Zone' },
            { key: 'generatedKwh', label: 'Generated', unit: KWH, numeric: true, format: n2 },
            { key: 'consumedKwh', label: 'Consumed', unit: KWH, numeric: true, format: n2 },
            { key: 'surplusKwh', label: 'Net surplus', unit: KWH, numeric: true, format: n2 },
            { key: 'tradedKwh', label: 'Traded', unit: KWH, numeric: true, format: n2 },
            { key: 'tradeCount', label: 'Trades', numeric: true },
            { key: 'settlementAmount', label: 'Settlement', unit: CREDITS, numeric: true, format: n2 },
            { key: 'listingsCreated', label: 'Listings', numeric: true },
          ],
          rows: d.zones,
        }]}
      />

      <ReportSection
        title="Participant summaries"
        description="Aliases only. Names, contact details and wallet balances are never shown."
        state={people}
        isEmpty={(d) => d.participants.length === 0}
        emptyMessage={`No participant activity you are permitted to view. ${noData}`}
        summary={(d) => `${d.participants.length} participant alias(es) shown${people.meta?.truncated ? ' (list truncated to the top results)' : ''}.`}
        tables={(d) => [{
          caption: 'Participant summaries (aliases)',
          columns: [
            { key: 'participantRef', label: 'Participant' },
            { key: 'generatedKwh', label: 'Generated', unit: KWH, numeric: true, format: n2 },
            { key: 'consumedKwh', label: 'Consumed', unit: KWH, numeric: true, format: n2 },
            { key: 'surplusKwh', label: 'Net surplus', unit: KWH, numeric: true, format: n2 },
            { key: 'soldKwh', label: 'Sold', unit: KWH, numeric: true, format: n2 },
            { key: 'boughtKwh', label: 'Bought', unit: KWH, numeric: true, format: n2 },
            { key: 'completedTrades', label: 'Trades', numeric: true },
            { key: 'listingsCreated', label: 'Listings', numeric: true },
          ],
          rows: d.participants,
        }]}
      />
    </div>
  );
}
