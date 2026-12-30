import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, credits, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import { EnergyTimeChart, TradeVolumeChart } from '../components/AnalyticsCharts.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';

function AnimatedMeters({ rows, unit }) {
  const top = Math.max(1, ...rows.map((r) => Math.abs(r[1])));
  return (
    <div className="meter-stack">
      {rows.map(([label, v], i) => (
        <div className="meter-row" key={label}>
          <div className="meter-head">
            <span className="mono">{label}</span>
            <strong className="mono">{v.toFixed(1)} {unit}</strong>
          </div>
          <div className="meter-track">
            <motion.div
              className="meter-fill"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: Math.max(0.02, Math.abs(v) / top) }}
              viewport={{ once: true }}
              transition={{ duration: 0.55, delay: Math.min(i, 6) * 0.04, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Analytics() {
  const { actorId, zones } = useSession();
  const [groupBy, setGroupBy] = useState('day');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [zoneId, setZoneId] = useState('');

  const [energyData, setEnergyData] = useState(null);
  const [tradesData, setTradesData] = useState(null);
  const [zoneRows, setZoneRows] = useState([]);
  const [partRows, setPartRows] = useState([]);
  const [activity, setActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const q = { groupBy, from, to, zoneId };
    try {
      const [e, t, z, p, a] = await Promise.all([
        api.analytics('energy', q, actorId),
        api.analytics('trades', q, actorId),
        api.analytics('zones', { from, to }, actorId),
        api.analytics('participants', { from, to, zoneId, limit: 15 }, actorId),
        api.analytics('activity', q, actorId),
      ]);
      setEnergyData(e);
      setTradesData(t);
      setZoneRows(toList(z));
      setPartRows(toList(p));

      const tradeStatuses = Array.isArray(a?.tradeStatusSummary) ? a.tradeStatusSummary : [];
      const countOf = (st) => num(tradeStatuses.find((s) => s.status === st)?.tradeCount);
      setActivity({
        listingsCreated: num(a?.totals?.listingsCreated),
        completedTrades: countOf('completed'),
        reversedTrades: countOf('reversed'),
        reversalRows: countOf('reversal'),
        disputedTrades: countOf('disputed'),
      });
      setErr('');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setLoading(false);
    }
  }, [groupBy, from, to, zoneId, actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const surplusBars = partRows
    .map((p) => [
      p.participantRef ?? p.alias ?? `Participant #${p.participantId ?? p.id}`,
      num(p.surplusKwh ?? num(p.generatedKwh) - num(p.consumedKwh)),
    ])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  const totalCompare = Math.max(
    1,
    (activity?.completedTrades ?? 0) + (activity?.reversedTrades ?? 0) + (activity?.disputedTrades ?? 0),
  );

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="Microgrid analytics & reports" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Grouped by <strong className="cyan">{groupBy}</strong> · Dhaka time window
              {from || to ? ` (${from || 'auto'} to ${to || 'today'})` : ' (default last 30 days)'}
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="analytics-group"
          value={groupBy}
          onChange={setGroupBy}
          items={[
            { value: 'day', label: 'Daily' },
            { value: 'week', label: 'Weekly' },
            { value: 'month', label: 'Monthly' },
          ]}
        />
      </header>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="filter-grid">
          <label>
            From (Dhaka time)
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To (Dhaka time)
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            Zone Filter
            <select value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => { setFrom(''); setTo(''); setZoneId(''); setGroupBy('day'); }}
          >
            Reset Filters
          </button>
        </div>
        {err && <p className="msg-err" role="alert">{err}</p>}
      </SpotlightCard>

      {activity && (
        <section className="bento-kpis" aria-label="Analytics totals">
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <span className="kpi-label">Verified Generation</span>
            <div className="kpi-val amber">
              <CountUp value={num(energyData?.totals?.generatedKwh)} decimals={1} suffix=" kWh" />
            </div>
            <span className="kpi-sub">{num(energyData?.totals?.readingCount)} verified readings</span>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 12%, transparent)">
            <span className="kpi-label">Completed Traded Volume</span>
            <div className="kpi-val emerald">
              <CountUp value={num(tradesData?.totals?.tradedKwh)} decimals={1} suffix=" kWh" />
            </div>
            <span className="kpi-sub">
              {tradesData?.totals?.averagePricePerKwh != null
                ? `Avg ${credits(tradesData.totals.averagePricePerKwh)} / kWh`
                : 'No completed trades'}
            </span>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--amber) 12%, transparent)">
            <span className="kpi-label">Listings Created</span>
            <div className="kpi-val cyan">
              <CountUp value={activity.listingsCreated} decimals={0} />
            </div>
            <span className="kpi-sub">{activity.completedTrades} completed trade{activity.completedTrades === 1 ? '' : 's'}</span>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--rose) 12%, transparent)">
            <span className="kpi-label">Reversed Trades</span>
            <div className="kpi-val">
              <CountUp value={activity.reversedTrades} decimals={0} />
            </div>
            <span className="kpi-sub">{activity.reversalRows} REVERSAL ledger row{activity.reversalRows === 1 ? '' : 's'}</span>
          </SpotlightCard>
        </section>
      )}

      <section className="charts-grid" aria-label="Time-series analytics charts">
        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--amber) 10%, transparent)">
          <div className="section-head">
            <div>
              <h2>Energy Generation vs Consumption</h2>
              <p>Verified readings grouped by {groupBy} ({energyData?.periods?.length ?? 0} periods).</p>
            </div>
          </div>
          {loading ? (
            <div className="loading-bar">Loading energy series…</div>
          ) : (
            <EnergyTimeChart periods={energyData?.periods ?? []} />
          )}
        </SpotlightCard>

        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--emerald) 10%, transparent)">
          <div className="section-head">
            <div>
              <h2>Trading Volume Over Time</h2>
              <p>Completed P2P trades grouped by {groupBy} ({tradesData?.periods?.length ?? 0} periods).</p>
            </div>
          </div>
          {loading ? (
            <div className="loading-bar">Loading trade series…</div>
          ) : (
            <TradeVolumeChart periods={tradesData?.periods ?? []} />
          )}
        </SpotlightCard>
      </section>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <div>
            <h2>Completed vs Reversed Trades</h2>
            <p>Counts across all ledger entries executed in the selected window.</p>
          </div>
        </div>
        {activity ? (
          <div className="meter-stack">
            {[
              ['Completed P2P Trades', activity.completedTrades, 'var(--emerald)'],
              ['Reversed P2P Trades', activity.reversedTrades, 'var(--rose)'],
              ['Disputed Trades', activity.disputedTrades, 'var(--amber)'],
            ].map(([label, val, color]) => (
              <div className="meter-row" key={label}>
                <div className="meter-head">
                  <span>{label}</span>
                  <strong className="mono">{val}</strong>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{
                      width: `${val > 0 ? Math.max(2, (val / totalCompare) * 100) : 0}%`,
                      background: color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : err ? (
          <div className="empty-state"><strong>Trade breakdown unavailable</strong><span>{err}</span></div>
        ) : (
          <div className="loading-bar">Loading trade status breakdown…</div>
        )}
      </SpotlightCard>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <div>
            <h2>Zone Energy &amp; Trading Comparison</h2>
            <p>Subquery-first aggregation prevents cross-table double counting.</p>
          </div>
        </div>
        <p className="table-scroll-hint">Swipe horizontally to view all columns.</p>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Zone-wise energy and P2P trading comparison</caption>
            <thead>
              <tr>
                <th scope="col">Zone</th>
                <th scope="col" className="num">Generated (kWh)</th>
                <th scope="col" className="num">Consumed (kWh)</th>
                <th scope="col" className="num">Surplus (kWh)</th>
                <th scope="col" className="num">Trades</th>
                <th scope="col" className="num">Volume (kWh)</th>
                <th scope="col" className="num">Settled (৳, demo)</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="7" className="loading-bar">Loading zone comparison…</td></tr>
              )}
              {!loading &&
                zoneRows.map((z) => (
                  <tr key={z.zoneId ?? z.id ?? z.zoneName}>
                    <td><strong>{z.zoneName ?? z.name}</strong></td>
                    <td className="mono num">{num(z.generatedKwh).toFixed(1)}</td>
                    <td className="mono num">{num(z.consumedKwh).toFixed(1)}</td>
                    <td className={`mono num ${num(z.surplusKwh) >= 0 ? 'emerald' : 'rose'}`}>
                      {num(z.surplusKwh).toFixed(1)}
                    </td>
                    <td className="mono num">{num(z.tradeCount)}</td>
                    <td className="mono num">{num(z.tradedKwh).toFixed(1)}</td>
                    <td className="mono num amber">{credits(z.settlementAmount)}</td>
                  </tr>
                ))}
              {!loading && !zoneRows.length && (
                <tr><td colSpan="7" className="empty-state">No zone analytics available for this date range.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <div>
            <h2>Participant Contribution Ranking</h2>
            <p>Privacy-preserving hashed aliases (no names, emails, or wallet balances exposed).</p>
          </div>
          <span className="badge info">Aliased</span>
        </div>
        {loading ? (
          <div className="loading-bar">Loading participant ranking…</div>
        ) : surplusBars.length ? (
          <AnimatedMeters unit="kWh" rows={surplusBars} />
        ) : (
          <div className="empty-state">
            <strong>No positive surplus records in this window</strong>
            <span>Try extending the date range or clearing the zone filter.</span>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
