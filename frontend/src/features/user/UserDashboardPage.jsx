import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BD_SIMULATION_DISCLAIMER,
  CO2_FACTOR_KG_PER_KWH,
  credits,
  dhakaInputToUtcIso,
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
  CpuIcon,
  LeafIcon,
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
import MicrogridBalancePanel from '../../components/data-display/MicrogridBalancePanel.jsx';
import Street from '../../components/data-display/Street.jsx';

const PAGE_SIZE = 10;

function toUtcIso(localValue) {
  return dhakaInputToUtcIso(localValue);
}

export default function UserDashboardPage() {
  const { zones, actor, actorId, capacity, refreshCapacity, zoneName } = useSession();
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
  const [loadError, setLoadError] = useState('');
  const [recordedAt, setRecordedAt] = useState(nowUtcInput);
  const [genInput, setGenInput] = useState('');
  const [useInput, setUseInput] = useState('');
  const [socInput, setSocInput] = useState('');

  const [feedStatus, setFeedStatus] = useState(null);
  const [myMeter, setMyMeter] = useState(null);
  const [myTariff, setMyTariff] = useState(null);
  const [zoneBalance, setZoneBalance] = useState(null);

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
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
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
      if (typeof api.zoneEnergyBalance === 'function' && actorZoneId) {
        tasks.push(
          api.zoneEnergyBalance(actorZoneId, { intervalHours: 24 })
            .then((res) => { if (active) setZoneBalance(res ?? null); })
            .catch(() => { if (active) setZoneBalance(null); }),
        );
      }
      await Promise.all(tasks);
    };
    loadAssets();
    return () => { active = false; };
  }, [actorId, actorZoneId]);

  // Periodically check the automatic backend smart-meter feed and gently refresh readings.
  useEffect(() => {
    if (!actorId) return undefined;
    let active = true;
    const checkFeed = async () => {
      if (typeof api.simulatorStatus !== 'function') return;
      try {
        const st = await api.simulatorStatus(actorId);
        if (active) setFeedStatus(st);
      } catch {
        if (active) setFeedStatus(null);
      }
    };
    checkFeed();
    const id = setInterval(() => {
      void checkFeed();
      void loadTable().catch(() => {});
    }, 15_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [actorId, loadTable]);

  // Verified-only totals from the FULL unpaginated dataset (consistent with Impact & backend surplus).
  const kpis = useMemo(() => {
    const gen = verifiedReadings.reduce((a, r) => a + num(r.generatedKwh ?? r.generated_kwh), 0);
    const use = verifiedReadings.reduce((a, r) => a + num(r.consumedKwh ?? r.consumed_kwh), 0);
    const latest = verifiedReadings[0]?.recordedAt ?? null;
    return {
      gen,
      use,
      surplus: gen - use,
      co2: gen * CO2_FACTOR_KG_PER_KWH,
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

    if (!recordedAt) return setError('Provide a Dhaka time timestamp for the meter reading.');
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
            <span className={`live-pill ${feedStatus?.running ? 'is-running' : ''}`}>
              <span className="live-dot" aria-hidden="true" />
              {feedStatus?.running ? 'Smart Meter · Auto-Syncing' : 'Smart Meter · Paused / Offline'}
            </span>
            {feedStatus?.lastTickAt && (
              <span className="header-meta-text mono">
                Synced: {formatUtcDateTime(feedStatus.lastTickAt, true)}
              </span>
            )}
          </div>
        </div>

        <div className="dial-card">
          <label className="dial">
            <div className="dial-head">
              <span>Solar Time: <b className="mono">{String(hour).padStart(2, '0')}:00</b></span>
            </div>
            <input
              type="range"
              min="0"
              max="23"
              value={hour}
              aria-label="Inspect solar time curve by hour"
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

      {loadError && <p className="msg-err" role="alert">{loadError}</p>}

      <section className="bento-kpis" aria-label="Verified energy metrics">
        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--amber) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">Generated Energy</span>
            <span className="kpi-icon is-amber"><SunIcon size={16} /></span>
          </div>
          <div className="kpi-val amber"><CountUp value={kpis.gen} decimals={1} suffix=" kWh" /></div>
          <span className="kpi-sub">All {kpis.count} verified readings</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">Consumed Energy</span>
            <span className="kpi-icon is-cyan"><ActivityIcon size={16} /></span>
          </div>
          <div className="kpi-val cyan"><CountUp value={kpis.use} decimals={1} suffix=" kWh" /></div>
          <span className="kpi-sub">Verified household demand</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">Net Surplus</span>
            <span className="kpi-icon is-emerald"><TrendingUpIcon size={16} /></span>
          </div>
          <div className={`kpi-val ${kpis.surplus >= 0 ? 'emerald' : 'rose'}`}>
            <CountUp value={kpis.surplus} decimals={1} suffix=" kWh" />
          </div>
          <span className="kpi-sub">Generated minus consumed</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 14%, transparent)">
          <div className="kpi-head">
            <span className="kpi-label">CO₂ Offset (Estimate)</span>
            <span className="kpi-icon is-emerald"><LeafIcon size={16} /></span>
          </div>
          <div className="kpi-val"><CountUp value={kpis.co2} decimals={1} suffix=" kg" /></div>
          <span className="kpi-sub">Est. {CO2_FACTOR_KG_PER_KWH.toFixed(2)} kg CO₂ / verified kWh</span>
        </SpotlightCard>
      </section>

      <SpotlightCard className="street-panel" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <Street
          hour={hour}
          onHourChange={setHour}
          zones={zones}
          summaries={summaries}
          pickedZoneId={pickedZoneId || String(actorZoneId || '')}
          onPick={(id) => setPickedZoneId((prev) => (String(prev) === String(id) ? '' : String(id)))}
        />
      </SpotlightCard>

      {zoneBalance && (
        <section aria-label="Local microgrid energy balance">
          <MicrogridBalancePanel
            summary={zoneBalance}
            capacity={actor?.role === 'prosumer' ? capacity : null}
          />
          <p className="field-hint" style={{ marginTop: '0.4rem' }}>{BD_SIMULATION_DISCLAIMER}</p>
        </section>
      )}

      {(myMeter || myTariff) && (
        <section className="hardware-strip" aria-label="Assigned smart meter and active zone tariff">
          {myMeter && (
            <SpotlightCard spotlightColor="color-mix(in srgb, var(--amber) 12%, transparent)">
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
            <SpotlightCard spotlightColor="color-mix(in srgb, var(--emerald) 12%, transparent)">
              <div className="hardware-card-row">
                <strong>{myTariff.planName}</strong>
                <span className="badge ok">Active Tariff</span>
              </div>
              <div className="hardware-meta mono">
                <span>Range: {credits(num(myTariff.minPricePerKwh))}–{credits(num(myTariff.maxPricePerKwh))}/kWh</span>
                <span>CO₂: {num(myTariff.co2FactorKgPerKwh).toFixed(3)} kg/kWh</span>
              </div>
            </SpotlightCard>
          )}
        </section>
      )}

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
            Timestamp (Dhaka time)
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
                <th scope="col">Recorded (Dhaka time)</th>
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
