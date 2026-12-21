import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, money, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import CountUp from '../../components/motion/CountUp.jsx';

export default function UserImpactPage() {
  const { actor, actorId, zoneName } = useSession();
  const [myReadings, setMyReadings] = useState([]);
  const [zoneRows, setZoneRows] = useState([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!actorId) return;
    try {
      const [rRes, zRes] = await Promise.all([
        api.readings({ participantId: actorId, status: 'verified', limit: 100 }),
        api.analytics('zones', {}, actorId),
      ]);
      setMyReadings(toList(rRes));
      setZoneRows(toList(zRes));
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const myGen = myReadings.reduce((a, r) => a + num(r.generatedKwh), 0);
  const myCo2 = myGen * 0.45;
  const gridGen = zoneRows.reduce((a, z) => a + num(z.generatedKwh), 0);
  const gridCo2 = gridGen * 0.45;
  const sharePct = gridGen > 0 ? (myGen / gridGen) * 100 : 0;
  const topZoneGen = Math.max(1, ...zoneRows.map((z) => num(z.generatedKwh)));

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">
            {actor ? `${zoneName(actor.zoneId)} · Clean Energy Impact` : 'Clean Energy Impact'}
          </span>
          <BlurText text="Your carbon & neighborhood impact" />
        </div>
      </div>

      {err && <p className="msg-err" role="alert">{err}</p>}

      <div className="bento-kpis">
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.2)">
          <span className="kpi-label">My CO₂ Offset (Est.)</span>
          <div className="kpi-val emerald"><CountUp value={myCo2} decimals={1} suffix=" kg" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
          <span className="kpi-label">My Verified Generation</span>
          <div className="kpi-val amber"><CountUp value={myGen} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.16)">
          <span className="kpi-label">Neighborhood CO₂ Offset</span>
          <div className="kpi-val cyan"><CountUp value={gridCo2} decimals={1} suffix=" kg" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.16)">
          <span className="kpi-label">My Share of Grid Solar</span>
          <div className="kpi-val"><CountUp value={sharePct} decimals={1} suffix="%" /></div>
        </SpotlightCard>
      </div>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <h2>Neighborhood Solar Generation</h2>
          <span className="muted-text mono">Est. 0.45 kg CO₂ offset / kWh</span>
        </div>
        <div className="meter-stack">
          {zoneRows.map((z, i) => {
            const g = num(z.generatedKwh);
            const isMine = Number(z.zoneId) === Number(actor?.zoneId);
            return (
              <div className="meter-row" key={z.zoneId ?? z.zoneName}>
                <div className="meter-head">
                  <span>
                    {z.zoneName}{' '}
                    {isMine && <span className="badge info">Your Zone</span>}
                  </span>
                  <strong className="mono">
                    {g.toFixed(1)} kWh · {(g * 0.45).toFixed(1)} kg CO₂
                  </strong>
                </div>
                <div className="meter-track">
                  <motion.div
                    className="meter-fill"
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: Math.max(0.03, g / topZoneGen) }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.65, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
            );
          })}
          {!zoneRows.length && (
            <p className="muted-cell">No verified zone generation recorded in the default 30-day window.</p>
          )}
        </div>
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <h2>Neighborhood Trading Snapshot</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zone</th>
                <th>Generated kWh</th>
                <th>Surplus kWh</th>
                <th>Trades</th>
                <th>Settled (৳)</th>
              </tr>
            </thead>
            <tbody>
              {zoneRows.map((z) => (
                <tr key={z.zoneId}>
                  <td><strong>{z.zoneName}</strong></td>
                  <td className="mono">{num(z.generatedKwh).toFixed(1)}</td>
                  <td className="mono">{num(z.surplusKwh).toFixed(1)}</td>
                  <td className="mono">{num(z.tradeCount)}</td>
                  <td className="mono amber">{money(z.settlementAmount)}</td>
                </tr>
              ))}
              {!zoneRows.length && (
                <tr><td colSpan="5" className="muted-cell">No neighborhood trading data in this window.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
