import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { ArrowRightIcon } from '../../components/common/AppIcons.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import MicrogridBalancePanel from '../../components/data-display/MicrogridBalancePanel.jsx';
import Street from '../../components/data-display/Street.jsx';

export default function AdminOverviewPage() {
  const { actorId, zones } = useSession();
  const [overview, setOverview] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [zoneBalances, setZoneBalances] = useState([]);
  const [interconnections, setInterconnections] = useState([]);
  const [feedStatus, setFeedStatus] = useState(null);
  const [hour, setHour] = useState(12);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const loadFeedStatus = useCallback(async () => {
    if (typeof api.simulatorStatus !== 'function') return;
    try {
      const st = await api.simulatorStatus(actorId);
      setFeedStatus(st);
    } catch {
      setFeedStatus(null);
    }
  }, [actorId]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [ov, sRes] = await Promise.all([
        api.adminOverview(actorId),
        api.zoneSummary({ status: 'verified' }),
      ]);
      setOverview(ov);
      setSummaries(toList(sRes?.zones ? sRes.zones : sRes));
      setErr('');
      if (typeof api.zoneInterconnections === 'function') {
        void api.zoneInterconnections()
          .then((icRes) => setInterconnections(toList(icRes)))
          .catch(() => {});
      }
      if (typeof api.zoneEnergyBalance === 'function' && zones.length > 0) {
        void Promise.all(
          zones.map((z) => api.zoneEnergyBalance(z.id, { intervalHours: 24 }).catch(() => null)),
        ).then((balances) => setZoneBalances(balances.filter(Boolean)));
      }
    } catch (e) {
      if (!silent) setErr(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [actorId, zones]);

  useEffect(() => {
    load();
    loadFeedStatus();
  }, [load, loadFeedStatus]);

  // Gently refresh KPIs and automatic meter feed status so pending verifications update live.
  useEffect(() => {
    const id = setInterval(() => {
      void load({ silent: true });
      void loadFeedStatus();
    }, 15_000);
    return () => clearInterval(id);
  }, [load, loadFeedStatus]);

  const pending = num(overview?.pendingVerifications);
  const onlineZones = num(overview?.onlineZones);
  const totalZones = num(overview?.totalZones);
  const activeParticipants = num(overview?.activeParticipants);
  const totalParticipants = num(overview?.totalParticipants);

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="System overview & controls" />
          <div className="header-meta-row">
            <span className="header-meta-text">Grid operator command center</span>
            {feedStatus?.running && (
              <span className="live-pill is-running">
                <span className="live-dot" aria-hidden="true" />
                Smart-Meter Feed · Live
              </span>
            )}
            {feedStatus?.lastTickAt && (
              <span className="header-meta-text mono">
                Last synced: {formatUtcDateTime(feedStatus.lastTickAt, true)}
              </span>
            )}
            {pending > 0 && (
              <span className="badge err">{pending} pending verification{pending === 1 ? '' : 's'}</span>
            )}
          </div>
        </div>

        <div className="dial-card">
          <label className="dial">
            <div className="dial-head">
              <span>Grid Solar Curve: <b className="mono">{String(hour).padStart(2, '0')}:00</b></span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={hour}
              aria-label="Inspect grid solar curve by hour"
              onChange={(e) => setHour(Number(e.target.value))}
            />
            <div className="dial-head">
              <span className="dial-note">Illustrative curve — stored totals unchanged.</span>
              {hour !== 12 && (
                <button type="button" className="btn-ghost sm" onClick={() => setHour(12)}>
                  Reset 12:00
                </button>
              )}
            </div>
          </label>
        </div>
      </header>

      {err && <p className="msg-err" role="alert">{err}</p>}

      {loading && !overview ? (
        <div className="loading-bar">Loading platform overview…</div>
      ) : overview ? (
        <section className="admin-overview-groups" aria-label="Grouped operational metrics">
          <SpotlightCard spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <div className="kpi-group">
              <div className="kpi-group__head">
                <h2 className="kpi-group__title">Grid Health</h2>
                <span className={`badge ${onlineZones === totalZones && totalZones > 0 ? 'ok' : 'warn'}`}>
                  {onlineZones}/{totalZones} online
                </span>
              </div>
              <div className="kpi-group__grid">
                <div className="kpi-tile">
                  <span className="kpi-label">Active Zones</span>
                  <div className="kpi-tile__val mono">
                    <CountUp value={totalZones} decimals={0} />
                  </div>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Online Zones</span>
                  <div className="kpi-tile__val emerald mono">
                    <CountUp value={onlineZones} decimals={0} />
                  </div>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Active Participants</span>
                  <div className="kpi-tile__val cyan mono">
                    <CountUp value={activeParticipants} decimals={0} />
                    <span className="kpi-denom"> / {totalParticipants}</span>
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="color-mix(in srgb, var(--emerald) 12%, transparent)">
            <div className="kpi-group">
              <div className="kpi-group__head">
                <h2 className="kpi-group__title">Energy</h2>
                <span className="badge info">Verified only</span>
              </div>
              <div className="kpi-group__grid">
                <div className="kpi-tile">
                  <span className="kpi-label">Verified Net Surplus</span>
                  <div className={`kpi-tile__val mono ${num(overview.totalVerifiedSurplusKwh) >= 0 ? 'emerald' : 'rose'}`}>
                    <CountUp value={num(overview.totalVerifiedSurplusKwh)} decimals={1} suffix=" kWh" />
                  </div>
                  <span className="kpi-sub">Total verified generated minus consumed across all zones.</span>
                </div>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="color-mix(in srgb, var(--amber) 12%, transparent)">
            <div className="kpi-group">
              <div className="kpi-group__head">
                <h2 className="kpi-group__title">Marketplace</h2>
                <span className="badge ok">P2P Exchange</span>
              </div>
              <div className="kpi-group__grid">
                <div className="kpi-tile">
                  <span className="kpi-label">Open Listings</span>
                  <div className="kpi-tile__val amber mono">
                    <CountUp value={num(overview.openListings)} decimals={0} />
                  </div>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Completed Trades</span>
                  <div className="kpi-tile__val emerald mono">
                    <CountUp value={num(overview.completedTrades)} decimals={0} />
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className={pending > 0 ? 'kpi-alert-card' : ''}
            spotlightColor={pending > 0 ? 'color-mix(in srgb, var(--rose) 14%, transparent)' : 'color-mix(in srgb, var(--cyan) 12%, transparent)'}
          >
            <div className="kpi-group">
              <div className="kpi-group__head">
                <h2 className="kpi-group__title">Audit</h2>
                <span className={`badge ${pending > 0 ? 'err' : 'ok'}`}>
                  {pending > 0 ? 'Action needed' : 'Queue clear'}
                </span>
              </div>
              <div className="kpi-group__grid">
                <div className={`kpi-tile ${pending > 0 ? 'is-alert' : ''}`}>
                  <span className="kpi-label">Pending Verifications</span>
                  <div className={`kpi-tile__val mono ${pending > 0 ? 'rose' : 'emerald'}`}>
                    <CountUp value={pending} decimals={0} />
                  </div>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Reversed Trades</span>
                  <div className="kpi-tile__val mono">
                    <CountUp value={num(overview.reversedTrades)} decimals={0} />
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>
        </section>
      ) : null}

      {overview && (
        <section className="ops-kpi-row" aria-label="Grid operations summary">
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <span className="kpi-label">Active Smart Meters</span>
            <div className="kpi-val cyan mono"><CountUp value={num(overview.activeSmartMeters)} decimals={0} /></div>
            <Link to="/admin/operations?tab=meters" className="field-hint cyan" style={{ textDecoration: 'none' }}>Manage meters</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--amber) 12%, transparent)">
            <span className="kpi-label">Open Maintenance</span>
            <div className={`kpi-val mono ${num(overview.openMaintenanceLogs) > 0 ? 'amber' : 'emerald'}`}>
              <CountUp value={num(overview.openMaintenanceLogs)} decimals={0} />
            </div>
            <Link to="/admin/operations?tab=maintenance" className="field-hint cyan" style={{ textDecoration: 'none' }}>View logs</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--rose) 12%, transparent)">
            <span className="kpi-label">Open Disputes</span>
            <div className={`kpi-val mono ${num(overview.openDisputes) > 0 ? 'rose' : 'emerald'}`}>
              <CountUp value={num(overview.openDisputes)} decimals={0} />
            </div>
            <Link to="/admin/disputes" className="field-hint cyan" style={{ textDecoration: 'none' }}>Resolve disputes</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 12%, transparent)">
            <span className="kpi-label">Carbon Certificates</span>
            <div className="kpi-val emerald mono"><CountUp value={num(overview.issuedCertificates)} decimals={0} /></div>
            <Link to="/admin/operations?tab=certificates" className="field-hint cyan" style={{ textDecoration: 'none' }}>Issue certificates</Link>
          </SpotlightCard>
        </section>
      )}

      <SpotlightCard className="street-panel" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <Street hour={hour} onHourChange={setHour} zones={zones} summaries={summaries} />
      </SpotlightCard>

      {zoneBalances.length > 0 && (
        <section className="page-stack" aria-label="Separate microgrid energy balances">
          <h2>Separate microgrid energy balances</h2>
          <p className="field-hint">
            Each demonstration microgrid is balanced independently; electricity is not pooled across zones.
          </p>
          {zoneBalances.map((zb) => (
            <MicrogridBalancePanel key={zb.zoneId} summary={zb} compact />
          ))}
        </section>
      )}

      {interconnections.length > 0 && (
        <SpotlightCard className="section-card">
          <div className="section-head">
            <h2>Interconnections (electrical boundaries)</h2>
            <span className="badge warn">
              {interconnections.filter((ic) => ic.enabled).length} / {interconnections.length} enabled
            </span>
          </div>
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Microgrid interconnection status</caption>
              <thead>
                <tr>
                  <th scope="col">Corridor</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Max Transfer (kW)</th>
                  <th scope="col" className="num">Line Loss</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                {interconnections.map((ic) => (
                  <tr key={ic.id}>
                    <td><strong>{ic.label || `${ic.fromZoneId} ↔ ${ic.toZoneId}`}</strong></td>
                    <td>
                      <span className={`badge ${ic.enabled ? 'ok' : 'err'}`}>
                        {ic.enabled ? 'Enabled' : 'Isolated (disabled)'}
                      </span>
                    </td>
                    <td className="mono num">{num(ic.capacityKw).toFixed(1)} kW</td>
                    <td className="mono num">{(num(ic.lossRate) * 100).toFixed(1)}%</td>
                    <td className="muted-text">{ic.note || 'Cross-zone trading blocked by backend.'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      <div className="quick-links-grid">
        <Link to="/admin/verifications" className="quick-link-card">
          <SpotlightCard spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
            <div className="cell-top">
              <h3>Verification Queue</h3>
              <span className={`badge ${pending > 0 ? 'warn' : 'ok'}`}>{pending} pending</span>
            </div>
            <p>Review, approve, or delete unverified meter readings.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
              Open queue <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
        <Link to="/admin/ledger" className="quick-link-card">
          <SpotlightCard spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
            <div className="cell-top">
              <h3>Audit Ledger</h3>
              <span className="badge ok">Append-only</span>
            </div>
            <p>Inspect every trade and post audit-reasoned REVERSAL rows.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
              Open ledger <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
        <Link to="/admin/directory" className="quick-link-card">
          <SpotlightCard spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
            <div className="cell-top">
              <h3>Zone &amp; User Directory</h3>
              <span className="badge info">Manage</span>
            </div>
            <p>Toggle zone grid statuses and suspend or restore accounts.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
              Open directory <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
      </div>
    </div>
  );
}
