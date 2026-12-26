import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import {
  ArrowRightIcon,
  CloudSunIcon,
  PlayIcon,
  RadioIcon,
  SquareIcon,
} from '../../components/common/AppIcons.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import Street from '../../components/data-display/Street.jsx';

const WEATHER_LABELS = {
  sunny: 'Sunny',
  partly_cloudy: 'Partly Cloudy',
  overcast: 'Overcast',
};

const INTERVAL_OPTIONS = [5, 10, 15, 30];

export default function AdminOverviewPage() {
  const { actorId, zones } = useSession();
  const [overview, setOverview] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [hour, setHour] = useState(12);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // Virtual smart-meter auto-telemetry state
  const [simStatus, setSimStatus] = useState(null);
  const [simWeather, setSimWeather] = useState('sunny');
  const [simIntervalSec, setSimIntervalSec] = useState(15);
  const [simAutoAdvance, setSimAutoAdvance] = useState(true);
  const [simBusy, setSimBusy] = useState('');
  const [simNote, setSimNote] = useState('');
  const [simErr, setSimErr] = useState('');
  const [simInitialized, setSimInitialized] = useState(false);

  const loadSimStatus = useCallback(async () => {
    if (typeof api.simulatorStatus !== 'function') return null;
    try {
      const st = await api.simulatorStatus(actorId);
      setSimStatus(st);
      if (st && !simInitialized) {
        setSimWeather(st.weather ?? 'sunny');
        setSimIntervalSec(INTERVAL_OPTIONS.includes(st.intervalSec) ? st.intervalSec : 15);
        setSimAutoAdvance(st.autoAdvanceHour !== false);
        if (typeof st.solarHour === 'number') setHour(st.solarHour);
        setSimInitialized(true);
      }
      return st;
    } catch {
      return null;
    }
  }, [actorId, simInitialized]);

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
    } catch (e) {
      if (!silent) setErr(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [actorId]);

  useEffect(() => {
    load();
    loadSimStatus();
  }, [load, loadSimStatus]);

  // Softly poll KPIs and simulator status while grid auto-telemetry is running.
  useEffect(() => {
    if (!simStatus?.running) return undefined;
    const pollMs = Math.max(4, Math.min(10, Number(simStatus.intervalSec) || 5)) * 1000;
    const id = setInterval(async () => {
      const [, st] = await Promise.all([load({ silent: true }), loadSimStatus()]);
      if (st && typeof st.solarHour === 'number' && st.autoAdvanceHour) {
        setHour(st.solarHour);
      }
    }, pollMs);
    return () => clearInterval(id);
  }, [simStatus?.running, simStatus?.intervalSec, load, loadSimStatus]);

  const handleStartSim = async () => {
    if (simBusy) return;
    setSimBusy('start');
    setSimErr('');
    setSimNote('');
    try {
      const st = await api.simulatorStart(
        {
          intervalSec: Number(simIntervalSec),
          weather: simWeather,
          solarHour: Number(hour),
          autoAdvanceHour: Boolean(simAutoAdvance),
          runImmediately: true,
        },
        actorId,
      );
      setSimStatus(st);
      if (typeof st?.solarHour === 'number') setHour(st.solarHour);
      setSimNote(
        `Auto-telemetry started (${simIntervalSec}s interval, ${WEATHER_LABELS[simWeather] ?? simWeather}). First batch generated as unverified.`,
      );
      await load({ silent: true });
    } catch (e) {
      setSimErr(e.message);
    } finally {
      setSimBusy('');
    }
  };

  const handleStopSim = async () => {
    if (simBusy) return;
    setSimBusy('stop');
    setSimErr('');
    setSimNote('');
    try {
      const st = await api.simulatorStop(actorId);
      setSimStatus(st);
      setSimNote('Auto-telemetry paused. No new simulated readings will be generated.');
    } catch (e) {
      setSimErr(e.message);
    } finally {
      setSimBusy('');
    }
  };

  const handleManualTick = async () => {
    if (simBusy) return;
    setSimBusy('tick');
    setSimErr('');
    setSimNote('');
    try {
      const res = await api.simulatorTick(
        { weather: simWeather, solarHour: Number(hour) },
        actorId,
      );
      if (typeof res?.nextSolarHour === 'number') {
        setHour(res.nextSolarHour);
      }
      setSimNote(
        `Generated ${res?.createdCount ?? 0} unverified reading${res?.createdCount === 1 ? '' : 's'} for ${String(res?.solarHour ?? hour).padStart(2, '0')}:00 (${WEATHER_LABELS[res?.weather ?? simWeather] ?? simWeather})${res?.skippedCount ? ` · ${res.skippedCount} skipped` : ''}.`,
      );
      await Promise.all([load({ silent: true }), loadSimStatus()]);
    } catch (e) {
      setSimErr(e.message);
    } finally {
      setSimBusy('');
    }
  };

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
            {pending > 0 && (
              <span className="badge err">{pending} pending verification{pending === 1 ? '' : 's'}</span>
            )}
          </div>
        </div>

        <div className="dial-card">
          <label className="dial">
            <div className="dial-head">
              <span>Grid Solar Curve: <b className="mono">{String(hour).padStart(2, '0')}:00</b></span>
              <span className="sim-tag">Simulation</span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={hour}
              aria-label="Simulate grid solar time of day"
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
          <SpotlightCard spotlightColor="rgba(34, 211, 238, 0.12)">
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

          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.12)">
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

          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.12)">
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
            spotlightColor={pending > 0 ? 'rgba(244, 63, 94, 0.14)' : 'rgba(34, 211, 238, 0.12)'}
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
          <SpotlightCard className="kpi-card" spotlightColor="rgba(34, 211, 238, 0.12)">
            <span className="kpi-label">Active Smart Meters</span>
            <div className="kpi-val cyan mono"><CountUp value={num(overview.activeSmartMeters)} decimals={0} /></div>
            <Link to="/admin/operations" className="field-hint cyan" style={{ textDecoration: 'none' }}>Manage meters →</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="rgba(245, 158, 11, 0.12)">
            <span className="kpi-label">Open Maintenance</span>
            <div className={`kpi-val mono ${num(overview.openMaintenanceLogs) > 0 ? 'amber' : 'emerald'}`}>
              <CountUp value={num(overview.openMaintenanceLogs)} decimals={0} />
            </div>
            <Link to="/admin/operations" className="field-hint cyan" style={{ textDecoration: 'none' }}>View logs →</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="rgba(244, 63, 94, 0.12)">
            <span className="kpi-label">Open Disputes</span>
            <div className={`kpi-val mono ${num(overview.openDisputes) > 0 ? 'rose' : 'emerald'}`}>
              <CountUp value={num(overview.openDisputes)} decimals={0} />
            </div>
            <Link to="/admin/disputes" className="field-hint cyan" style={{ textDecoration: 'none' }}>Resolve disputes →</Link>
          </SpotlightCard>
          <SpotlightCard className="kpi-card" spotlightColor="rgba(16, 185, 129, 0.12)">
            <span className="kpi-label">Carbon Certificates</span>
            <div className="kpi-val emerald mono"><CountUp value={num(overview.issuedCertificates)} decimals={0} /></div>
            <Link to="/admin/operations" className="field-hint cyan" style={{ textDecoration: 'none' }}>Issue certificates →</Link>
          </SpotlightCard>
        </section>
      )}

      <SpotlightCard className="street-panel" spotlightColor="rgba(34, 211, 238, 0.12)">
        <Street hour={hour} zones={zones} summaries={summaries} />
      </SpotlightCard>

      <SpotlightCard className="sim-panel-card" spotlightColor="rgba(34, 211, 238, 0.14)">
        <div className="section-head" style={{ marginBottom: '0.85rem' }}>
          <div>
            <h2 className="btn-with-icon">
              <RadioIcon size={17} />
              <span>Virtual Smart-Meter Auto-Telemetry (Simulation)</span>
            </h2>
            <p>
              Stream realistic household generation, demand, and battery readings across active residents without physical hardware.
            </p>
          </div>
          <span className={`live-pill ${simStatus?.running ? 'is-running' : 'is-paused'}`}>
            <span className="live-dot" aria-hidden="true" />
            {simStatus?.running ? 'AUTO-TELEMETRY RUNNING' : 'PAUSED'}
          </span>
        </div>

        <div className="sim-controls-grid">
          <label>
            <span className="btn-with-icon"><CloudSunIcon size={14} /> Weather</span>
            <select
              aria-label="Simulated weather"
              value={simWeather}
              onChange={(e) => setSimWeather(e.target.value)}
              disabled={simStatus?.running}
            >
              <option value="sunny">Sunny</option>
              <option value="partly_cloudy">Partly Cloudy</option>
              <option value="overcast">Overcast</option>
            </select>
          </label>

          <label>
            Interval
            <select
              aria-label="Auto-telemetry interval"
              value={simIntervalSec}
              onChange={(e) => setSimIntervalSec(Number(e.target.value))}
              disabled={simStatus?.running}
            >
              {INTERVAL_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>{sec}s</option>
              ))}
            </select>
          </label>

          <div className="sim-hour-control">
            <div className="sim-hour-control__head">
              <label htmlFor="admin-sim-hour">Simulated Solar Hour</label>
              <span className="mono cyan"><b>{String(hour).padStart(2, '0')}:00</b></span>
            </div>
            <input
              id="admin-sim-hour"
              type="range"
              min="0"
              max="23"
              value={hour}
              aria-label="Simulated solar hour for grid ticks"
              onChange={(e) => setHour(Number(e.target.value))}
            />
          </div>

          <label className="sim-check">
            <input
              type="checkbox"
              checked={simAutoAdvance}
              onChange={(e) => setSimAutoAdvance(e.target.checked)}
              disabled={simStatus?.running}
            />
            <span>Auto-advance hour per tick</span>
          </label>
        </div>

        <div className="sim-actions-row">
          {simStatus?.running ? (
            <button
              type="button"
              className="btn-danger btn-with-icon"
              disabled={Boolean(simBusy)}
              onClick={handleStopSim}
            >
              <SquareIcon size={13} />
              <span>{simBusy === 'stop' ? 'Stopping…' : 'Stop Auto-Telemetry'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary btn-with-icon"
              disabled={Boolean(simBusy)}
              onClick={handleStartSim}
            >
              <PlayIcon size={14} />
              <span>{simBusy === 'start' ? 'Starting…' : 'Start Auto-Telemetry'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-ghost btn-with-icon"
            disabled={Boolean(simBusy)}
            onClick={handleManualTick}
          >
            <span>{simBusy === 'tick' ? 'Generating Tick…' : 'Generate 1 Grid Tick Now'}</span>
          </button>
        </div>

        {simErr && <p className="msg-err" role="alert">{simErr}</p>}
        {simNote && <p className="msg-ok" role="status">{simNote}</p>}

        <div className="sim-readout-grid" aria-label="Telemetry simulator counters">
          <div className="sim-readout-tile">
            <span>Ticks Completed</span>
            <strong className="mono">
              {num(simStatus?.ticksCompleted)}
              {simStatus?.maxTicks ? <span className="kpi-denom"> / {simStatus.maxTicks}</span> : null}
            </strong>
          </div>
          <div className="sim-readout-tile">
            <span>Readings Generated</span>
            <strong className="mono cyan">{num(simStatus?.totalReadingsGenerated)}</strong>
          </div>
          <div className="sim-readout-tile">
            <span>Last Tick (UTC)</span>
            <strong className="mono" style={{ fontSize: '0.86rem' }}>
              {simStatus?.lastTickAt ? formatUtcDateTime(simStatus.lastTickAt, true) : '—'}
            </strong>
          </div>
          <div className="sim-readout-tile">
            <span>Next Solar Hour</span>
            <strong className="mono">{String(simStatus?.solarHour ?? hour).padStart(2, '0')}:00</strong>
          </div>
        </div>

        {Array.isArray(simStatus?.recentEvents) && simStatus.recentEvents.length > 0 && (
          <div className="sim-events-strip" aria-label="Recent telemetry ticks">
            {simStatus.recentEvents.slice(0, 5).map((ev, idx) => (
              <span key={`${ev.tickAt}-${idx}`} className="sim-event-chip mono">
                {String(ev.solarHour).padStart(2, '0')}:00 · {WEATHER_LABELS[ev.weather] ?? ev.weather} · +{ev.createdCount}
              </span>
            ))}
          </div>
        )}

        <div className="sim-note-row">
          <span>
            Generated readings enter as <code>unverified</code> and appear in Verifications to preserve verified-surplus integrity.
          </span>
          <Link to="/admin/verifications" className="cyan" style={{ fontWeight: 600, textDecoration: 'none' }}>
            Review queue →
          </Link>
        </div>
      </SpotlightCard>

      <div className="quick-links-grid">
        <Link to="/admin/verifications" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(34, 211, 238, 0.14)">
            <div className="cell-top">
              <h3>Verification Queue</h3>
              <span className={`badge ${pending > 0 ? 'warn' : 'ok'}`}>{pending} pending</span>
            </div>
            <p>Review, approve, or delete unverified meter readings.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Open queue <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
        <Link to="/admin/ledger" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(34, 211, 238, 0.14)">
            <div className="cell-top">
              <h3>Audit Ledger</h3>
              <span className="badge ok">Append-only</span>
            </div>
            <p>Inspect every trade and post audit-reasoned REVERSAL rows.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Open ledger <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
        <Link to="/admin/directory" className="quick-link-card">
          <SpotlightCard spotlightColor="rgba(34, 211, 238, 0.14)">
            <div className="cell-top">
              <h3>Zone &amp; User Directory</h3>
              <span className="badge info">Manage</span>
            </div>
            <p>Toggle zone grid statuses and suspend or restore accounts.</p>
            <span className="header-meta-row cyan" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Open directory <ArrowRightIcon size={14} />
            </span>
          </SpotlightCard>
        </Link>
      </div>
    </div>
  );
}
