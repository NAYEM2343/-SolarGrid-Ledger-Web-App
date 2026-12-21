import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import Street from '../../components/data-display/Street.jsx';

export default function AdminOverviewPage() {
  const { actorId, zones } = useSession();
  const [overview, setOverview] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [hour, setHour] = useState(12);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [ov, sRes] = await Promise.all([
        api.adminOverview(actorId),
        api.zoneSummary({ status: 'verified' }),
      ]);
      setOverview(ov);
      setSummaries(toList(sRes?.zones ? sRes.zones : sRes));
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = num(overview?.pendingVerifications);

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Grid Operator Command Center</span>
          <BlurText text="System overview & controls" />
        </div>
        <div className="dial-card">
          <label className="dial">
            <span>Grid Simulation: <b>{String(hour).padStart(2, '0')}:00</b></span>
            <input type="range" min="0" max="23" value={hour} onChange={(e) => setHour(Number(e.target.value))} />
          </label>
        </div>
      </div>

      {err && <p className="msg-err" role="alert">{err}</p>}

      {overview && (
        <div className="bento-kpis">
          <SpotlightCard
            className={pending > 0 ? 'kpi-alert-card' : ''}
            spotlightColor="rgba(244, 63, 94, 0.22)"
          >
            <div className="cell-top">
              <span className="kpi-label">Pending Verifications</span>
              {pending > 0 && <span className="badge err">Action Needed</span>}
            </div>
            <div className={`kpi-val ${pending > 0 ? 'rose' : 'emerald'}`}>
              <CountUp value={pending} decimals={0} />
            </div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
            <span className="kpi-label">Zones Online</span>
            <div className="kpi-val emerald">
              <CountUp value={num(overview.onlineZones)} decimals={0} />
              <span className="kpi-denom"> / {num(overview.totalZones)}</span>
            </div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.18)">
            <span className="kpi-label">Active Participants</span>
            <div className="kpi-val cyan">
              <CountUp value={num(overview.activeParticipants)} decimals={0} />
              <span className="kpi-denom"> / {num(overview.totalParticipants)}</span>
            </div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
            <span className="kpi-label">Verified Net Surplus</span>
            <div className="kpi-val amber">
              <CountUp value={num(overview.totalVerifiedSurplusKwh)} decimals={1} suffix=" kWh" />
            </div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.16)">
            <span className="kpi-label">Open Listings</span>
            <div className="kpi-val"><CountUp value={num(overview.openListings)} decimals={0} /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
            <span className="kpi-label">Completed Trades</span>
            <div className="kpi-val emerald"><CountUp value={num(overview.completedTrades)} decimals={0} /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(244, 63, 94, 0.16)">
            <span className="kpi-label">Reversed Trades</span>
            <div className="kpi-val"><CountUp value={num(overview.reversedTrades)} decimals={0} /></div>
          </SpotlightCard>
        </div>
      )}

      <SpotlightCard className="street-panel" spotlightColor="rgba(56, 189, 248, 0.14)">
        <Street hour={hour} zones={zones} summaries={summaries} />
      </SpotlightCard>

      <div className="quick-links-grid">
        <Link to="/admin/verifications" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(244, 63, 94, 0.18)">
            <div className="cell-top">
              <h3>Verification Queue</h3>
              <span className="badge warn">{pending} pending</span>
            </div>
            <p className="muted-text">Approve verified meter readings or delete invalid submissions.</p>
          </SpotlightCard>
        </Link>
        <Link to="/admin/ledger" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
            <div className="cell-top">
              <h3>Audit Ledger</h3>
              <span className="badge ok">Append-only</span>
            </div>
            <p className="muted-text">Monitor all trades and post audit-reasoned reversals.</p>
          </SpotlightCard>
        </Link>
        <Link to="/admin/directory" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.18)">
            <div className="cell-top">
              <h3>Zone &amp; User Directory</h3>
              <span className="badge info">Manage</span>
            </div>
            <p className="muted-text">Switch zone grid statuses and suspend or restore participants.</p>
          </SpotlightCard>
        </Link>
      </div>
    </div>
  );
}
