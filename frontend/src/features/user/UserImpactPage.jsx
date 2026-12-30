import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  BD_SIMULATION_DISCLAIMER,
  CO2_FACTOR_KG_PER_KWH,
  api,
  credits,
  fetchAllParticipantReadings,
  formatUtcDateTime,
  num,
  toList,
} from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { ActivityIcon, AwardIcon, LeafIcon, SunIcon, TrendingUpIcon } from '../../components/common/AppIcons.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

export default function UserImpactPage() {
  const { actor, actorId, zoneName } = useSession();
  const [myReadings, setMyReadings] = useState([]);
  const [zoneRows, setZoneRows] = useState([]);
  const [certs, setCerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const [allVerified, zRes, cRes] = await Promise.all([
        fetchAllParticipantReadings(actorId, { status: 'verified' }),
        api.analytics('zones', {}, actorId),
        typeof api.certificates === 'function'
          ? api.certificates({}, actorId).catch(() => [])
          : Promise.resolve([]),
      ]);
      setMyReadings(allVerified);
      setZoneRows(toList(zRes));
      setCerts(toList(cRes));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const actorZoneId = actor?.zone?.id ?? actor?.zoneId;
  const actorZoneName = actor?.zone?.name ?? zoneName(actorZoneId);
  const myGen = myReadings.reduce((a, r) => a + num(r.generatedKwh), 0);
  const myCo2 = myGen * CO2_FACTOR_KG_PER_KWH;
  const thirtyDaysAgoMs = Date.now() - 30 * 86_400_000;
  const my30DayGen = myReadings
    .filter((r) => Date.parse(r.recordedAt ?? r.recorded_at) >= thirtyDaysAgoMs)
    .reduce((a, r) => a + num(r.generatedKwh), 0);
  const gridGen = zoneRows.reduce((a, z) => a + num(z.generatedKwh), 0);
  const gridCo2 = gridGen * CO2_FACTOR_KG_PER_KWH;
  // Match numerator and denominator to the same 30-day window so sharePct cannot exceed 100%.
  const sharePct = gridGen > 0 ? Math.min(100, (my30DayGen / gridGen) * 100) : 0;
  const topZoneGen = Math.max(1, ...zoneRows.map((z) => num(z.generatedKwh)));

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="Clean energy & carbon impact" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              {actor ? `${actor.name} · ${actorZoneName}` : 'Resident Portal'}
            </span>
            <span className="header-meta-text">
              All figures use verified readings only · CO₂ offset is an estimate ({CO2_FACTOR_KG_PER_KWH.toFixed(2)} kg / kWh, demo assumption; issued certificates preserve their original factor) · {BD_SIMULATION_DISCLAIMER}
            </span>
          </div>
        </div>
      </header>

      {err && <p className="msg-err" role="alert">{err}</p>}

      <section className="bento-kpis" aria-label="Environmental impact summary">
        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">My CO₂ Offset (Est.)</span>
            <span className="kpi-icon is-emerald"><LeafIcon size={16} /></span>
          </div>
          <div className="kpi-val emerald">
            {err ? '—' : <CountUp value={myCo2} decimals={1} suffix=" kg" />}
          </div>
          <span className="kpi-sub">All {myReadings.length} verified readings</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--amber) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">My Verified Generation</span>
            <span className="kpi-icon is-amber"><SunIcon size={16} /></span>
          </div>
          <div className="kpi-val amber"><CountUp value={myGen} decimals={1} suffix=" kWh" /></div>
          <span className="kpi-sub">Lifetime verified output</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">Neighborhood CO₂ Offset</span>
            <span className="kpi-icon is-cyan"><ActivityIcon size={16} /></span>
          </div>
          <div className="kpi-val cyan"><CountUp value={gridCo2} decimals={1} suffix=" kg" /></div>
          <span className="kpi-sub">Default 30-day window</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">My Share of Grid Solar</span>
            <span className="kpi-icon is-emerald"><TrendingUpIcon size={16} /></span>
          </div>
          <div className="kpi-val"><CountUp value={sharePct} decimals={1} suffix="%" /></div>
          <span className="kpi-sub">Personal verified ÷ 30-day grid</span>
        </SpotlightCard>
      </section>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2>Neighborhood Solar Generation</h2>
            <p>Verified output by zone in the default 30-day Dhaka time reporting window.</p>
          </div>
          <span className="badge info">{CO2_FACTOR_KG_PER_KWH.toFixed(2)} kg CO₂ / kWh est.</span>
        </div>

        {loading ? (
          <div className="loading-bar">Loading zone impact…</div>
        ) : !zoneRows.length ? (
          <div className="empty-state">
            <strong>No zone generation recorded</strong>
            <span>Verified readings in the last 30 days (Dhaka time) will appear here.</span>
          </div>
        ) : (
          <div className="meter-stack">
            {zoneRows.map((z, i) => {
              const g = num(z.generatedKwh);
              const isMine = Number(z.zoneId) === Number(actorZoneId);
              return (
                <div className="meter-row" key={z.zoneId ?? z.zoneName}>
                  <div className="meter-head">
                    <span>
                      <strong>{z.zoneName}</strong>{' '}
                      {isMine && <span className="badge info">Your Zone</span>}
                    </span>
                    <strong className="mono">
                      {g.toFixed(1)} kWh · {(g * CO2_FACTOR_KG_PER_KWH).toFixed(1)} kg CO₂
                    </strong>
                  </div>
                  <div className="meter-track">
                    <motion.div
                      className="meter-fill"
                      initial={{ scaleX: 0 }}
                      whileInView={{ scaleX: Math.max(0.02, g / topZoneGen) }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.55, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2 className="btn-with-icon"><AwardIcon size={17} /> <span>Verified Carbon Certificates</span></h2>
            <p>Official course-demo CO₂ offset certificates issued by the grid operator.</p>
          </div>
          <span className="badge ok">{certs.length} Issued</span>
        </div>
        {loading ? (
          <div className="loading-bar">Loading carbon certificates…</div>
        ) : !certs.length ? (
          <div className="empty-state">
            <strong>No certificates issued yet</strong>
            <span>Verified prosumer solar output can be certified by a grid operator.</span>
          </div>
        ) : (
          <div className="cert-grid">
            {certs.map((c) => (
              <article key={c.id} className="cert-card">
                <div className="cell-top">
                  <span className="cert-card__code mono">{c.certificateCode}</span>
                  <span className="badge ok">Verified</span>
                </div>
                <div className="cert-card__metric mono">{num(c.co2OffsetKg).toFixed(3)} kg CO₂</div>
                <div className="cert-card__meta mono">
                  <div>Verified Gen<strong>{num(c.verifiedGeneratedKwh).toFixed(3)} kWh</strong></div>
                  <div>CO₂ Factor<strong>{num(c.co2FactorKgPerKwh).toFixed(3)} kg/kWh</strong></div>
                  <div>Period<strong>{String(c.periodStart).slice(0, 10)} → {String(c.periodEnd).slice(0, 10)}</strong></div>
                  <div>Issued<strong>{formatUtcDateTime(c.issuedAt)}</strong></div>
                </div>
              </article>
            ))}
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <h2>Neighborhood Trading Snapshot</h2>
        </div>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Neighborhood trading snapshot by zone</caption>
            <thead>
              <tr>
                <th scope="col">Zone</th>
                <th scope="col" className="num">Generated (kWh)</th>
                <th scope="col" className="num">Surplus (kWh)</th>
                <th scope="col" className="num">Trades</th>
                <th scope="col" className="num">Settled (৳, demo)</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="5" className="loading-bar">Loading trading snapshot…</td></tr>
              )}
              {!loading &&
                zoneRows.map((z) => (
                  <tr key={z.zoneId}>
                    <td><strong>{z.zoneName}</strong></td>
                    <td className="mono num">{num(z.generatedKwh).toFixed(1)}</td>
                    <td className={`mono num ${num(z.surplusKwh) >= 0 ? 'emerald' : 'rose'}`}>
                      {num(z.surplusKwh).toFixed(1)}
                    </td>
                    <td className="mono num">{num(z.tradeCount)}</td>
                    <td className="mono num amber">{credits(z.settlementAmount)}</td>
                  </tr>
                ))}
              {!loading && !zoneRows.length && (
                <tr><td colSpan="5" className="empty-state">No neighborhood trading data in this window.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
