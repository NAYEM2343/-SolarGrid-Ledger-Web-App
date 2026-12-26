import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchAllParticipantReadings,
  formatUtcDateTime,
  api,
  nowUtcInput,
  num,
  toList,
} from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import {
  ActivityIcon,
  BatteryIcon,
  CloudSunIcon,
  CpuIcon,
  LeafIcon,
  PlayIcon,
  RadioIcon,
  SquareIcon,
  SunIcon,
  TrashIcon,
  TrendingUpIcon,
} from '../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Pager from '../../components/common/Pager.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import Street from '../../components/data-display/Street.jsx';

const PAGE_SIZE = 10;
const MAX_SELF_AUTO_TICKS = 15;
const WEATHER_LABELS = {
  sunny: 'Sunny',
  partly_cloudy: 'Partly Cloudy',
  overcast: 'Overcast',
};

function toUtcIso(localValue) {
  const raw = String(localValue || '').trim();
  if (!raw) return '';
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return new Date(raw).toISOString();
  const normalized = raw.length === 16 ? `${raw}:00Z` : `${raw}Z`;
  return new Date(normalized).toISOString();
}

export default function UserDashboardPage() {
  const { zones, actor, actorId, refreshCapacity, zoneName } = useSession();
  const [hour, setHour] = useState(12);
  const [pickedZoneId, setPickedZoneId] = useState('');
  const [status, setStatus] = useState('');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);

  const [summaries, setSummaries] = useState([]);
  const [verifiedReadings, setVerifiedReadings] = useState([]);
  const [tableReadings, setTableReadings] = useState([]);
  const [tableMeta, setTableMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [recordedAt, setRecordedAt] = useState(nowUtcInput);
  const [genInput, setGenInput] = useState('');
  const [useInput, setUseInput] = useState('');
  const [socInput, setSocInput] = useState('');

  // Personal smart-meter emulator state
  const [simWeather, setSimWeather] = useState('sunny');
  const [streamIntervalSec, setStreamIntervalSec] = useState(10);
  const [autoStreaming, setAutoStreaming] = useState(false);
  const [autoTickCount, setAutoTickCount] = useState(0);
  const [simGenerating, setSimGenerating] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simErr, setSimErr] = useState('');
  const [gridSimRunning, setGridSimRunning] = useState(false);
  const [myMeter, setMyMeter] = useState(null);
  const [myTariff, setMyTariff] = useState(null);

  const hourRef = useRef(hour);
  const weatherRef = useRef(simWeather);
  hourRef.current = hour;
  weatherRef.current = simWeather;
  const autoTickCountRef = useRef(0);
  autoTickCountRef.current = autoTickCount;

  const isConsumer = actor?.role === 'consumer';
  const actorZoneId = actor?.zone?.id ?? actor?.zoneId;
  const actorZoneName = actor?.zone?.name ?? zoneName(actorZoneId);
  const myZone = zones.find((z) => Number(z.id) === Number(actorZoneId));

  const loadOverview = useCallback(async () => {
    if (!actorId) return;
    const [sRes, allVerified] = await Promise.all([
      api.zoneSummary({ status: 'verified' }),
      fetchAllParticipantReadings(actorId, { status: 'verified' }),
    ]);
    setSummaries(toList(sRes?.zones ? sRes.zones : sRes));
    setVerifiedReadings(allVerified);
  }, [actorId]);

  const loadTable = useCallback(async () => {
    if (!actorId) return;
    const res = await api.readings(
      { participantId: actorId, status, page, limit: PAGE_SIZE },
      { includeMeta: true },
    );
    setTableReadings(toList(res?.data ?? res));
    setTableMeta({
      page: Number(res?.meta?.page ?? page),
      totalPages: Number(res?.meta?.totalPages ?? 1),
      total: Number(res?.meta?.total ?? 0),
    });
  }, [actorId, status, page]);

  const loadAll = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadTable()]);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, loadOverview, loadTable]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Fetch resident's assigned smart meter and active zone tariff plan.
  useEffect(() => {
    if (!actorId) return undefined;
    let active = true;
    const loadAssets = async () => {
      const tasks = [];
      if (typeof api.meters === 'function') {
        tasks.push(
          api.meters({ participantId: actorId }, actorId)
            .then((res) => { if (active) setMyMeter(toList(res)[0] ?? null); })
            .catch(() => { if (active) setMyMeter(null); }),
        );
      }
      if (typeof api.tariffs === 'function' && actorZoneId) {
        tasks.push(
          api.tariffs({ zoneId: actorZoneId, activeOnly: true }, actorId)
            .then((res) => { if (active) setMyTariff(toList(res)[0] ?? null); })
            .catch(() => { if (active) setMyTariff(null); }),
        );
      }
      await Promise.all(tasks);
    };
    loadAssets();
    return () => { active = false; };
  }, [actorId, actorZoneId]);

  // Gently check whether Admin grid-wide auto-telemetry is currently active.
  useEffect(() => {
    if (!actorId || typeof api.simulatorStatus !== 'function') return undefined;
    let active = true;
    const check = async () => {
      try {
        const st = await api.simulatorStatus(actorId);
        if (active) setGridSimRunning(Boolean(st?.running));
      } catch {
        if (active) setGridSimRunning(false);
      }
    };
    check();
    const id = setInterval(check, 15_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [actorId]);

  const generateSmartReading = useCallback(async ({ fromAuto = false } = {}) => {
    if (!actorId || typeof api.simulatorGenerateSelf !== 'function') return;
    setSimGenerating(true);
    setSimErr('');
    try {
      const res = await api.simulatorGenerateSelf(
        { weather: weatherRef.current, solarHour: hourRef.current },
        actorId,
      );
      const reading = res?.reading;
      setSimResult({
        reading,
        solarHour: res?.simulation?.solarHour ?? hourRef.current,
        weather: res?.simulation?.weather ?? weatherRef.current,
      });
      if (fromAuto) {
        const nextCount = autoTickCountRef.current + 1;
        setAutoTickCount(nextCount);
        if (nextCount >= MAX_SELF_AUTO_TICKS) {
          setAutoStreaming(false);
        }
      }
      setPage(1);
      await Promise.all([loadOverview(), loadTable()]);
    } catch (e) {
      setSimErr(e.message);
      if (fromAuto) setAutoStreaming(false);
    } finally {
      setSimGenerating(false);
    }
  }, [actorId, loadOverview, loadTable]);

  // Stop auto-stream cleanly on actor change, unmount, or cap reached.
  useEffect(() => {
    setAutoStreaming(false);
    setAutoTickCount(0);
    setSimResult(null);
  }, [actorId]);

  useEffect(() => {
    if (!autoStreaming) return undefined;
    const id = setInterval(() => {
      if (autoTickCountRef.current >= MAX_SELF_AUTO_TICKS) {
        setAutoStreaming(false);
        return;
      }
      void generateSmartReading({ fromAuto: true });
    }, Number(streamIntervalSec) * 1000);
    return () => clearInterval(id);
  }, [autoStreaming, streamIntervalSec, generateSmartReading]);

  const toggleAutoStream = () => {
    if (autoStreaming) {
      setAutoStreaming(false);
      return;
    }
    setSimErr('');
    setAutoTickCount(0);
    setAutoStreaming(true);
    void generateSmartReading({ fromAuto: true });
  };

  // Verified-only totals from the FULL unpaginated dataset (consistent with Impact & backend surplus).
  const kpis = useMemo(() => {
    const gen = verifiedReadings.reduce((a, r) => a + num(r.generatedKwh ?? r.generated_kwh), 0);
    const use = verifiedReadings.reduce((a, r) => a + num(r.consumedKwh ?? r.consumed_kwh), 0);
    const latest = verifiedReadings[0]?.recordedAt ?? null;
    return {
      gen,
      use,
      surplus: gen - use,
      co2: gen * 0.45,
      count: verifiedReadings.length,
      latest,
    };
  }, [verifiedReadings]);

  const displayedReadings = useMemo(() => {
    const copy = [...tableReadings];
    copy.sort((a, b) => {
      const ta = String(a.recordedAt ?? '');
      const tb = String(b.recordedAt ?? '');
      return sortDir === 'desc' ? tb.localeCompare(ta) : ta.localeCompare(tb);
    });
    return copy;
  }, [tableReadings, sortDir]);

  const handleStatusChange = (next) => {
    setStatus(next);
    setPage(1);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const genVal = isConsumer ? 0 : Number(genInput);
    const useVal = Number(useInput);
    const socVal = socInput.trim() === '' ? null : Number(socInput);

    if (!recordedAt) return setError('Provide a UTC timestamp for the meter reading.');
    if (!Number.isFinite(genVal) || genVal < 0 || genVal > 10000) {
      return setError('Generated energy must be between 0 and 10,000 kWh.');
    }
    if (!Number.isFinite(useVal) || useVal < 0 || useVal > 10000) {
      return setError('Consumed energy must be between 0 and 10,000 kWh.');
    }
    if (socVal !== null && (!Number.isFinite(socVal) || socVal < 0 || socVal > 100)) {
      return setError('Battery state of charge must be between 0% and 100%.');
    }

    setSubmitting(true);
    setError('');
    setNote('');
    try {
      await api.createReading(
        {
          participantId: Number(actorId),
          recordedAt: toUtcIso(recordedAt),
          generatedKwh: genVal,
          consumedKwh: useVal,
          ...(socVal !== null ? { batteryStateOfChargePct: socVal } : {}),
        },
        actorId,
      );
      setNote('Meter reading submitted as unverified. An operator must verify it before it counts toward surplus.');
      setRecordedAt(nowUtcInput());
      setGenInput('');
      setUseInput('');
      setSocInput('');
      setPage(1);
      await Promise.all([loadAll(), refreshCapacity()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmRemove = async () => {
    if (!confirmDelete || deletingId !== null) return;
    setDeletingId(confirmDelete.id);
    setError('');
    setNote('');
    try {
      await api.deleteReading(confirmDelete.id, actorId);
      setNote(`Deleted your unverified reading #${confirmDelete.id}.`);
      setConfirmDelete(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
      setConfirmDelete(null);
    } finally {
      setDeletingId(null);
    }
  };

  const zoneStatus = myZone?.gridStatus ?? 'online';

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text={`Welcome back, ${actor?.name?.split(' ')[0] || 'Resident'}`} />
          <div className="header-meta-row">
            <span className="header-meta-text">
              {actor ? `${actor.name} · ${actorZoneName}` : 'Resident Portal'}
            </span>
            <span className={`badge ${zoneStatus === 'online' ? 'ok' : zoneStatus === 'degraded' ? 'warn' : 'err'}`}>
              Zone {zoneStatus}
            </span>
            <span className="header-meta-text mono">
              {kpis.latest ? `Last verified: ${formatUtcDateTime(kpis.latest)}` : 'No verified readings yet'}
            </span>
            {gridSimRunning && (
              <span className="live-pill is-running">
                <span className="live-dot" aria-hidden="true" />
                Grid Telemetry Live
              </span>
            )}
          </div>
        </div>

        <div className="dial-card">
          <label className="dial">
            <div className="dial-head">
              <span>Solar Time: <b className="mono">{String(hour).padStart(2, '0')}:00</b></span>
              <span className="sim-tag">Simulation</span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={hour}
              aria-label="Simulate solar time of day (illustrative curve, not live readings)"
              onChange={(e) => setHour(Number(e.target.value))}
            />
            <div className="dial-head">
              <span className="dial-note">Illustrative curve only — does not change stored readings.</span>
              {hour !== 12 && (
                <button type="button" className="btn-ghost sm" onClick={() => setHour(12)}>
                  Reset 12:00
                </button>
              )}
            </div>
          </label>
        </div>
      </header>

      <section className="bento-kpis" aria-label="Verified energy metrics">
        <SpotlightCard className="kpi-card" spotlightColor="rgba(245, 158, 11, 0.14)">
          <div className="kpi-head">
            <span className="kpi-label">Generated Energy</span>
            <span className="kpi-icon is-amber"><SunIcon size={16} /></span>
          </div>
          <div className="kpi-val amber"><CountUp value={kpis.gen} decimals={1} suffix=" kWh" /></div>
          <span className="kpi-sub">All {kpis.count} verified readings</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="rgba(34, 211, 238, 0.14)">
          <div className="kpi-head">
            <span className="kpi-label">Consumed Energy</span>
            <span className="kpi-icon is-cyan"><ActivityIcon size={16} /></span>
          </div>
          <div className="kpi-val cyan"><CountUp value={kpis.use} decimals={1} suffix=" kWh" /></div>
          <span className="kpi-sub">Verified household demand</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="rgba(16, 185, 129, 0.14)">
          <div className="kpi-head">
            <span className="kpi-label">Net Surplus</span>
            <span className="kpi-icon is-emerald"><TrendingUpIcon size={16} /></span>
          </div>
          <div className={`kpi-val ${kpis.surplus >= 0 ? 'emerald' : 'rose'}`}>
            <CountUp value={kpis.surplus} decimals={1} suffix=" kWh" />
          </div>
          <span className="kpi-sub">Generated minus consumed</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="rgba(16, 185, 129, 0.14)">
          <div className="kpi-head">
            <span className="kpi-label">CO₂ Offset (Estimate)</span>
            <span className="kpi-icon is-emerald"><LeafIcon size={16} /></span>
          </div>
          <div className="kpi-val"><CountUp value={kpis.co2} decimals={1} suffix=" kg" /></div>
          <span className="kpi-sub">Est. 0.45 kg CO₂ / verified kWh</span>
        </SpotlightCard>
      </section>

      <SpotlightCard className="street-panel" spotlightColor="rgba(34, 211, 238, 0.12)">
        <Street
          hour={hour}
          zones={zones}
          summaries={summaries}
          pickedZoneId={pickedZoneId || String(actorZoneId || '')}
          onPick={setPickedZoneId}
        />
      </SpotlightCard>

      {(myMeter || myTariff) && (
        <section className="hardware-strip" aria-label="Assigned smart meter and active zone tariff">
          {myMeter && (
            <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.12)">
              <div className="hardware-card-row">
                <strong className="btn-with-icon">
                  <CpuIcon size={15} />
                  <span>Smart Meter {myMeter.serialNumber}</span>
                </strong>
                <span className={`badge ${myMeter.meterStatus === 'active' ? 'ok' : myMeter.meterStatus === 'maintenance' ? 'warn' : 'err'}`}>
                  {myMeter.meterStatus}
                </span>
              </div>
              <div className="hardware-meta mono">
                <span>Model: {myMeter.inverterModel}</span>
                <span>Rated: {num(myMeter.ratedCapacityKw).toFixed(2)} kW</span>
              </div>
            </SpotlightCard>
          )}
          {myTariff && (
            <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.12)">
              <div className="hardware-card-row">
                <strong>{myTariff.planName}</strong>
                <span className="badge ok">Active Tariff</span>
              </div>
              <div className="hardware-meta mono">
                <span>Range: {num(myTariff.minPricePerKwh).toFixed(2)}–{num(myTariff.maxPricePerKwh).toFixed(2)} SC/kWh</span>
                <span>CO₂: {num(myTariff.co2FactorKgPerKwh).toFixed(3)} kg/kWh</span>
              </div>
            </SpotlightCard>
          )}
        </section>
      )}

      <SpotlightCard className="sim-panel-card" spotlightColor="rgba(245, 158, 11, 0.14)">
        <div className="section-head" style={{ marginBottom: '0.85rem' }}>
          <div>
            <h2 className="btn-with-icon">
              <RadioIcon size={17} />
              <span>Smart Meter Mode</span>
            </h2>
            <p>
              Automatically generate realistic unverified readings using the Solar Time Simulator ({String(hour).padStart(2, '0')}:00) and weather profile.
            </p>
          </div>
          <div className="header-meta-row" style={{ marginTop: 0 }}>
            <span className="sim-tag">Virtual Sensor</span>
            {autoStreaming && (
              <span className="live-pill is-running">
                <span className="live-dot" aria-hidden="true" />
                Streaming ({autoTickCount}/{MAX_SELF_AUTO_TICKS})
              </span>
            )}
          </div>
        </div>

        <div className="smart-meter-bar">
          <label>
            <span className="btn-with-icon"><CloudSunIcon size={14} /> Weather Profile</span>
            <select
              aria-label="Smart meter weather"
              value={simWeather}
              onChange={(e) => setSimWeather(e.target.value)}
            >
              <option value="sunny">Sunny</option>
              <option value="partly_cloudy">Partly Cloudy</option>
              <option value="overcast">Overcast</option>
            </select>
          </label>

          <label>
            Stream Interval
            <select
              aria-label="Auto-stream interval"
              value={streamIntervalSec}
              onChange={(e) => setStreamIntervalSec(Number(e.target.value))}
              disabled={autoStreaming}
            >
              <option value={10}>10s</option>
              <option value={20}>20s</option>
              <option value={30}>30s</option>
            </select>
          </label>

          <button
            type="button"
            className="btn-primary btn-with-icon"
            disabled={simGenerating}
            onClick={() => generateSmartReading({ fromAuto: false })}
          >
            <span>{simGenerating ? 'Generating…' : 'Auto-Generate 1 Reading'}</span>
          </button>

          <button
            type="button"
            className={`${autoStreaming ? 'btn-danger' : 'btn-ghost'} btn-with-icon`}
            onClick={toggleAutoStream}
          >
            {autoStreaming ? <SquareIcon size={13} /> : <PlayIcon size={13} />}
            <span>{autoStreaming ? 'Stop Auto-Stream' : 'Auto-Stream My Meter'}</span>
          </button>
        </div>

        {simErr && <p className="msg-err" role="alert">{simErr}</p>}

        {simResult?.reading && (
          <div className="smart-meter-result" role="status">
            <div className="smart-meter-result__vals">
              <span>
                <strong className="mono amber">+{num(simResult.reading.generatedKwh).toFixed(3)} kWh</strong> gen
              </span>
              <span>
                <strong className="mono cyan">{num(simResult.reading.consumedKwh).toFixed(3)} kWh</strong> used
              </span>
              {simResult.reading.batteryStateOfChargePct != null && (
                <span>
                  <strong className="mono emerald">{Number(simResult.reading.batteryStateOfChargePct).toFixed(2)}%</strong> SoC
                </span>
              )}
              <span className="muted-text mono">
                {String(simResult.solarHour).padStart(2, '0')}:00 · {WEATHER_LABELS[simResult.weather] ?? simResult.weather}
              </span>
            </div>
            <span className="badge warn">Pending Operator Verification</span>
          </div>
        )}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2>Submit Meter Reading</h2>
            <p>New readings start as unverified until approved by a grid operator.</p>
          </div>
          <span className={`badge ${isConsumer ? 'info' : 'ok'}`}>
            {actor?.name} ({actor?.role})
          </span>
        </div>

        <form className="reading-form-grid" onSubmit={submit} noValidate={false}>
          <label>
            Timestamp (UTC)
            <input
              type="datetime-local"
              name="recordedAt"
              value={recordedAt}
              onChange={(e) => setRecordedAt(e.target.value)}
              required
            />
          </label>
          <label>
            Generated (kWh)
            <input
              type="number"
              step="0.001"
              min="0"
              max="10000"
              name="gen"
              value={isConsumer ? '0' : genInput}
              onChange={(e) => setGenInput(e.target.value)}
              placeholder="0.000"
              disabled={isConsumer}
              required
            />
            {isConsumer && <span className="field-hint">Consumers record 0 generation.</span>}
          </label>
          <label>
            Consumed (kWh)
            <input
              type="number"
              step="0.001"
              min="0"
              max="10000"
              name="use"
              value={useInput}
              onChange={(e) => setUseInput(e.target.value)}
              placeholder="0.000"
              required
            />
          </label>
          <label>
            Battery SoC (%)
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              name="soc"
              value={socInput}
              onChange={(e) => setSocInput(e.target.value)}
              placeholder="Optional (0–100)"
            />
          </label>
          <button className="btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit Reading'}
          </button>
        </form>

        {error && <p className="msg-err" role="alert">{error}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2>Recent Meter Readings</h2>
            <p>{tableMeta.total} matching readings across your account history.</p>
          </div>
          <div className="filter-row">
            <MagneticTabs
              layoutId="my-reading-status"
              value={status}
              onChange={handleStatusChange}
              items={[
                { value: '', label: 'All' },
                { value: 'verified', label: 'Verified' },
                { value: 'unverified', label: 'Unverified' },
              ]}
            />
            <button
              type="button"
              className="btn-ghost sm"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
            >
              Date: {sortDir === 'desc' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </div>

        <p className="table-scroll-hint">Swipe horizontally to inspect all columns.</p>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Personal meter reading history</caption>
            <thead>
              <tr>
                <th scope="col">Recorded (UTC)</th>
                <th scope="col" className="num">Generated (kWh)</th>
                <th scope="col" className="num">Consumed (kWh)</th>
                <th scope="col" className="num">Net (kWh)</th>
                <th scope="col" className="num">Battery SoC</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="7" className="loading-bar">Loading meter readings…</td></tr>
              )}
              {!loading &&
                displayedReadings.map((r) => {
                  const st = r.verificationStatus ?? r.verification_status;
                  const gen = num(r.generatedKwh ?? r.generated_kwh);
                  const use = num(r.consumedKwh ?? r.consumed_kwh);
                  const soc = r.batteryStateOfChargePct ?? r.battery_soc_pct;
                  return (
                    <tr key={r.id}>
                      <td className="mono">{formatUtcDateTime(r.recordedAt ?? r.recorded_at)}</td>
                      <td className="mono num">{gen.toFixed(3)}</td>
                      <td className="mono num">{use.toFixed(3)}</td>
                      <td className={`mono num ${gen - use >= 0 ? 'emerald' : 'rose'}`}>
                        {gen - use >= 0 ? '+' : ''}{(gen - use).toFixed(3)}
                      </td>
                      <td className="mono num">
                        {soc != null ? (
                          <span className="btn-with-icon" style={{ justifyContent: 'flex-end' }}>
                            <BatteryIcon size={13} />
                            {Number(soc).toFixed(1)}%
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        <span className={`badge ${st === 'verified' ? 'ok' : 'warn'}`}>{st}</span>
                      </td>
                      <td className="actions-cell">
                        {st === 'unverified' ? (
                          <button
                            type="button"
                            className="btn-danger sm btn-with-icon"
                            disabled={deletingId === r.id}
                            onClick={() => setConfirmDelete(r)}
                          >
                            <TrashIcon size={13} />
                            <span>Delete</span>
                          </button>
                        ) : (
                          <span className="muted-text mono">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {!loading && !displayedReadings.length && (
                <tr>
                  <td colSpan="7">
                    <div className="empty-state">
                      <strong>No readings found</strong>
                      <span>
                        {status ? 'Try switching the verification filter to All.' : 'Submit your first meter reading above.'}
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager
          page={tableMeta.page}
          totalPages={tableMeta.totalPages}
          total={tableMeta.total}
          label="readings"
          onPageChange={setPage}
        />
      </SpotlightCard>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        tone="danger"
        title="Delete unverified reading?"
        description="This permanently removes the unverified reading from your history. Verified readings cannot be deleted."
        details={
          confirmDelete
            ? [
                ['Reading ID', `#${confirmDelete.id}`],
                ['Recorded', formatUtcDateTime(confirmDelete.recordedAt)],
                ['Generated', `${num(confirmDelete.generatedKwh).toFixed(3)} kWh`],
                ['Consumed', `${num(confirmDelete.consumedKwh).toFixed(3)} kWh`],
              ]
            : []
        }
        confirmLabel="Delete Reading"
        busy={deletingId !== null}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={confirmRemove}
      />
    </div>
  );
}
