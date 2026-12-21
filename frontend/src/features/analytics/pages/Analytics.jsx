import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, money, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';

function AnimatedMeters({ rows, unit }) {
  const top = Math.max(1, ...rows.map((r) => Math.abs(r[1])));
  return (
    <div className="meter-stack">
      {rows.map(([label, v], i) => (
        <div className="meter-row" key={label}>
          <div className="meter-head">
            <span>{label}</span>
            <strong className="mono">{v.toFixed(1)} {unit}</strong>
          </div>
          <div className="meter-track">
            <motion.div
              className="meter-fill"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: Math.max(0.03, Math.abs(v) / top) }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: Math.min(i, 6) * 0.06, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Analytics() {
  const { actorId } = useSession();
  const [groupBy, setGroupBy] = useState('day');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [zoneRows, setZoneRows] = useState([]);
  const [partRows, setPartRows] = useState([]);
  const [activity, setActivity] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const q = { groupBy, from, to };
    try {
      const [z, p, a] = await Promise.all([
        api.analytics('zones', q, actorId),
        api.analytics('participants', { ...q, limit: 15 }, actorId),
        api.analytics('activity', q, actorId),
      ]);
      setZoneRows(toList(z));
      setPartRows(toList(p));
      const tradeStatuses = Array.isArray(a?.tradeStatusSummary) ? a.tradeStatusSummary : [];
      const completedCount =
        tradeStatuses.find((s) => s.status === 'completed')?.tradeCount ??
        num(a?.totals?.completedTrades ?? a?.totals?.tradesCompleted);
      const reversalCount =
        tradeStatuses.find((s) => s.status === 'reversal')?.tradeCount ??
        tradeStatuses.find((s) => s.status === 'reversed')?.tradeCount ??
        num(a?.totals?.reversedTrades ?? a?.totals?.reversals);
      setActivity({
        listingsCreated: num(a?.totals?.listingsCreated ?? a?.summary?.totalListings),
        completedTrades: num(completedCount),
        reversedTrades: num(reversalCount),
      });
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [groupBy, from, to, actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const surplusBars = partRows
    .map((p) => [
      p.participantRef ?? p.displayName ?? p.alias ?? p.fullName ?? `Participant #${p.participantId ?? p.id}`,
      num(p.surplusKwh ?? p.netKwh ?? p.net_kwh ?? num(p.generatedKwh) - num(p.consumedKwh)),
    ])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Relational SQL Aggregations & Reports</span>
          <BlurText text="Microgrid analytics & impact" />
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
      </div>

      <SpotlightCard className="section-card">
        <div className="filter-row">
          <label>
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {err && <p className="msg-err" role="alert">{err}</p>}
      </SpotlightCard>

      {activity && (
        <div className="bento-kpis">
          <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.16)">
            <span className="kpi-label">Listings Created</span>
            <div className="kpi-val cyan"><CountUp value={activity.listingsCreated} decimals={0} /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
            <span className="kpi-label">Completed Trades</span>
            <div className="kpi-val emerald"><CountUp value={activity.completedTrades} decimals={0} /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(244, 63, 94, 0.16)">
            <span className="kpi-label">Reversals</span>
            <div className="kpi-val"><CountUp value={activity.reversedTrades} decimals={0} /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
            <span className="kpi-label">Active Zones</span>
            <div className="kpi-val amber"><CountUp value={zoneRows.length} decimals={0} /></div>
          </SpotlightCard>
        </div>
      )}

      <SpotlightCard className="section-card">
        <h2>Net Surplus Leaders</h2>
        {surplusBars.length ? (
          <AnimatedMeters unit="kWh" rows={surplusBars} />
        ) : (
          <p className="muted-cell">No positive surplus records in this window.</p>
        )}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <h2>Zone Energy & Trading Comparison</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zone</th>
                <th>Generated kWh</th>
                <th>Consumed kWh</th>
                <th>Trades</th>
                <th>Volume kWh</th>
                <th>Settled (৳)</th>
              </tr>
            </thead>
            <tbody>
              {zoneRows.map((z) => (
                <tr key={z.zoneId ?? z.id ?? z.zoneName}>
                  <td><strong>{z.zoneName ?? z.name}</strong></td>
                  <td className="mono">{num(z.generatedKwh ?? z.totalGeneratedKwh).toFixed(1)}</td>
                  <td className="mono">{num(z.consumedKwh ?? z.totalConsumedKwh).toFixed(1)}</td>
                  <td className="mono">{num(z.tradeCount ?? z.completedTrades)}</td>
                  <td className="mono">{num(z.tradedKwh ?? z.volumeKwh).toFixed(1)}</td>
                  <td className="mono amber">{money(z.settlementAmount ?? z.tradedValue ?? z.settledCredits ?? z.totalAmount)}</td>
                </tr>
              ))}
              {!zoneRows.length && (
                <tr><td colSpan="6" className="muted-cell">No zone analytics available for this date range.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
