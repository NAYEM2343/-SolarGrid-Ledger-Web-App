import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { api, credits, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import {
  AwardIcon,
  CheckIcon,
  CloseIcon,
  CpuIcon,
  EditIcon,
  WrenchIcon,
} from '../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const METER_BADGE = { active: 'ok', maintenance: 'warn', faulty: 'err' };
const SEV_BADGE = { low: 'muted', medium: 'warn', high: 'err' };
const VALID_TABS = new Set(['meters', 'maintenance', 'tariffs', 'certificates']);

export default function AdminOperationsPage() {
  const { actorId, zones, participants } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTabState] = useState(VALID_TABS.has(initialTab) ? initialTab : 'meters');
  const setTab = (next) => {
    setTabState(next);
    setSearchParams({ tab: next }, { replace: true });
  };
  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) setTabState(q);
  }, [searchParams, tab]);

  // Data
  const [meters, setMeters] = useState([]);
  const [models, setModels] = useState([]);
  const [tariffs, setTariffs] = useState([]);
  const [logs, setLogs] = useState([]);
  const [certs, setCerts] = useState([]);
  const [certSummary, setCertSummary] = useState([]);

  // Filters
  const [meterModel, setMeterModel] = useState('');
  const [meterStatusFilter, setMeterStatusFilter] = useState('');
  const [openLogsOnly, setOpenLogsOnly] = useState(false);
  const [minOffsetKg, setMinOffsetKg] = useState('0');

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Confirm meter status change
  const [pendingMeterChange, setPendingMeterChange] = useState(null);

  // Log maintenance modal
  const [showLogModal, setShowLogModal] = useState(false);
  const [logZoneId, setLogZoneId] = useState('');
  const [logMeterId, setLogMeterId] = useState('');
  const [logType, setLogType] = useState('INSPECTION');
  const [logSeverity, setLogSeverity] = useState('medium');
  const [logNotes, setLogNotes] = useState('');
  const [logErr, setLogErr] = useState('');

  // Edit tariff modal
  const [editingTariff, setEditingTariff] = useState(null);
  const [tariffErr, setTariffErr] = useState('');
  const [tariffForm, setTariffForm] = useState({
    planName: '',
    minPricePerKwh: '',
    maxPricePerKwh: '',
    utilityFeedInRate: '',
    co2FactorKgPerKwh: '',
  });

  useEffect(() => {
    if (!showLogModal && !editingTariff) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) {
        setShowLogModal(false);
        setEditingTariff(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLogModal, editingTariff, busy]);

  // Issue certificate form
  const [certPid, setCertPid] = useState('1');
  const [certStart, setCertStart] = useState('2026-12-01');
  const [certEnd, setCertEnd] = useState('2026-12-15');

  const prosumers = participants.filter((p) => p.role === 'prosumer');

  const loadAll = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const [mRes, modRes, tRes, lRes, cRes, csRes] = await Promise.all([
        api.meters(
          {
            ...(meterModel ? { inverterModel: meterModel } : {}),
            ...(meterStatusFilter ? { status: meterStatusFilter } : {}),
          },
          actorId,
        ),
        api.meterModels(actorId),
        api.tariffs({}, actorId),
        api.maintenanceLogs(openLogsOnly ? { openOnly: true } : {}, actorId),
        api.certificates({}, actorId),
        api.certificateSummary({ minOffsetKg: Number(minOffsetKg) || 0 }, actorId),
      ]);
      setMeters(toList(mRes));
      setModels(toList(modRes));
      setTariffs(toList(tRes));
      setLogs(toList(lRes));
      setCerts(toList(cRes));
      setCertSummary(toList(csRes));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, meterModel, meterStatusFilter, openLogsOnly, minOffsetKg]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const applyMeterStatus = async () => {
    if (!pendingMeterChange || busy) return;
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const { meter, nextStatus } = pendingMeterChange;
      await api.updateMeterStatus(meter.id, nextStatus, actorId);
      setNote(`Meter ${meter.serialNumber} set to ${nextStatus} and maintenance log appended.`);
      setPendingMeterChange(null);
      await loadAll();
    } catch (e) {
      setErr(e.message);
      setPendingMeterChange(null);
    } finally {
      setBusy(false);
    }
  };

  const submitMaintenanceLog = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setLogErr('');
    setErr('');
    setNote('');
    try {
      await api.createMaintenanceLog(
        {
          zoneId: Number(logZoneId || zones[0]?.id || 1),
          meterId: logMeterId ? Number(logMeterId) : null,
          eventType: logType,
          severity: logSeverity,
          notes: logNotes.trim(),
        },
        actorId,
      );
      setNote('Grid maintenance event logged.');
      setShowLogModal(false);
      setLogNotes('');
      setLogMeterId('');
      await loadAll();
    } catch (e2) {
      setLogErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const markResolved = async (id) => {
    if (busy) return;
    setBusy(true);
    setErr('');
    setNote('');
    try {
      await api.resolveMaintenanceLog(id, actorId);
      setNote(`Maintenance log #${id} marked resolved.`);
      await loadAll();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const openTariffEdit = (t) => {
    setEditingTariff(t);
    setTariffErr('');
    setTariffForm({
      planName: t.planName,
      minPricePerKwh: String(t.minPricePerKwh),
      maxPricePerKwh: String(t.maxPricePerKwh),
      utilityFeedInRate: String(t.utilityFeedInRate),
      co2FactorKgPerKwh: String(t.co2FactorKgPerKwh),
    });
  };

  const saveTariff = async (e) => {
    e.preventDefault();
    if (!editingTariff || busy) return;
    setBusy(true);
    setTariffErr('');
    setErr('');
    setNote('');
    try {
      await api.updateTariff(
        editingTariff.id,
        {
          planName: tariffForm.planName.trim(),
          minPricePerKwh: Number(tariffForm.minPricePerKwh),
          maxPricePerKwh: Number(tariffForm.maxPricePerKwh),
          utilityFeedInRate: Number(tariffForm.utilityFeedInRate),
          co2FactorKgPerKwh: Number(tariffForm.co2FactorKgPerKwh),
        },
        actorId,
      );
      setNote(`Updated tariff plan "${tariffForm.planName.trim()}".`);
      setEditingTariff(null);
      await loadAll();
    } catch (e2) {
      setTariffErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const submitIssueCert = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const issued = await api.issueCertificate(
        { participantId: Number(certPid), periodStart: certStart, periodEnd: certEnd },
        actorId,
      );
      setNote(
        `Issued certificate ${issued.certificateCode} (${num(issued.co2OffsetKg).toFixed(3)} kg CO₂ offset).`,
      );
      await loadAll();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="Grid operations & assets" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Manage smart meters, maintenance events, zone tariff plans, and verified carbon certificates.
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="admin-ops-tabs"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'meters', label: 'Smart Meters' },
            { value: 'maintenance', label: 'Maintenance Logs' },
            { value: 'tariffs', label: 'Tariff Plans' },
            { value: 'certificates', label: 'Carbon Certificates' },
          ]}
        />
      </header>

      {err && <p className="msg-err" role="alert">{err}</p>}
      {note && <p className="msg-ok" role="status">{note}</p>}

      {tab === 'meters' && (
        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
          <div className="section-head">
            <div>
              <h2 className="btn-with-icon"><CpuIcon size={17} /> <span>Smart Meters Registry</span></h2>
              <p>Setting a meter to maintenance or faulty halts simulated solar generation and appends a maintenance log.</p>
            </div>
            <span className="badge info">{meters.length} Meters</span>
          </div>

          <div className="filter-grid">
            <label>
              Inverter Model (DISTINCT)
              <select
                aria-label="Filter by inverter model"
                value={meterModel}
                onChange={(e) => setMeterModel(e.target.value)}
              >
                <option value="">All models</option>
                {models.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              Meter Status
              <select
                aria-label="Filter by meter status"
                value={meterStatusFilter}
                onChange={(e) => setMeterStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">active</option>
                <option value="maintenance">maintenance</option>
                <option value="faulty">faulty</option>
              </select>
            </label>
          </div>

          <div className="table-scroll">
            <table>
              <caption className="sr-only">Smart meters inventory</caption>
              <thead>
                <tr>
                  <th scope="col">Serial</th>
                  <th scope="col">Resident</th>
                  <th scope="col">Zone</th>
                  <th scope="col">Inverter Model</th>
                  <th scope="col" className="num">Rated kW</th>
                  <th scope="col">Status</th>
                  <th scope="col">Set Status</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan="7" className="loading-bar">Loading smart meters…</td></tr>}
                {!loading &&
                  meters.map((m) => (
                    <tr key={m.id}>
                      <td className="mono"><strong>{m.serialNumber}</strong></td>
                      <td>
                        {m.participantName}
                        <div className="field-hint">{m.participantRole}</div>
                      </td>
                      <td>{m.zoneName}</td>
                      <td>{m.inverterModel}</td>
                      <td className="mono num">{num(m.ratedCapacityKw).toFixed(2)} kW</td>
                      <td><span className={`badge ${METER_BADGE[m.meterStatus] ?? 'muted'}`}>{m.meterStatus}</span></td>
                      <td>
                        <select
                          className="inline-select"
                          aria-label={`Meter status for ${m.serialNumber}`}
                          value={m.meterStatus}
                          disabled={busy}
                          onChange={(e) => {
                            const nextStatus = e.target.value;
                            if (nextStatus !== m.meterStatus) {
                              setPendingMeterChange({ meter: m, nextStatus });
                            }
                          }}
                        >
                          <option value="active">active</option>
                          <option value="maintenance">maintenance</option>
                          <option value="faulty">faulty</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                {!loading && !meters.length && (
                  <tr><td colSpan="7" className="empty-state">No meters match the selected filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      {tab === 'maintenance' && (
        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
          <div className="section-head">
            <div>
              <h2 className="btn-with-icon"><WrenchIcon size={17} /> <span>Grid Maintenance Logs</span></h2>
              <p>Includes auto-logged zone status transitions and smart meter faults.</p>
            </div>
            <div className="filter-row">
              <label className="sim-check">
                <input
                  type="checkbox"
                  checked={openLogsOnly}
                  onChange={(e) => setOpenLogsOnly(e.target.checked)}
                />
                <span>Open only</span>
              </label>
              <button
                type="button"
                className="btn-primary sm"
                onClick={() => {
                  setLogZoneId(String(zones[0]?.id ?? 1));
                  setShowLogModal(true);
                }}
              >
                Log Maintenance Event
              </button>
            </div>
          </div>

          <div className="table-scroll">
            <table>
              <caption className="sr-only">Grid maintenance logs</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Event</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Zone / Meter</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Started (Dhaka time)</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan="8" className="loading-bar">Loading maintenance logs…</td></tr>}
                {!loading &&
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="mono">#{l.id}</td>
                      <td><span className="badge info">{l.eventType}</span></td>
                      <td><span className={`badge ${SEV_BADGE[l.severity] ?? 'muted'}`}>{l.severity}</span></td>
                      <td>
                        {l.zoneName}
                        {l.meterSerial && <div className="field-hint mono">{l.meterSerial}</div>}
                      </td>
                      <td>{l.notes}</td>
                      <td className="mono">{formatUtcDateTime(l.startedAt)}</td>
                      <td>
                        <span className={`badge ${l.resolvedAt ? 'ok' : 'warn'}`}>
                          {l.resolvedAt ? 'Resolved' : 'Open'}
                        </span>
                      </td>
                      <td>
                        {!l.resolvedAt ? (
                          <button
                            type="button"
                            className="btn-primary sm btn-with-icon"
                            disabled={busy}
                            onClick={() => markResolved(l.id)}
                          >
                            <CheckIcon size={13} />
                            <span>Mark Resolved</span>
                          </button>
                        ) : (
                          <span className="muted-text mono">{formatUtcDateTime(l.resolvedAt)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                {!loading && !logs.length && (
                  <tr><td colSpan="8" className="empty-state">No maintenance logs found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      {tab === 'tariffs' && (
        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
          <div className="section-head">
            <div>
              <h2>Zone Tariff Plans</h2>
              <p>Listing prices are strictly validated server-side against the seller&apos;s active zone tariff range.</p>
            </div>
            <span className="badge info">{tariffs.length} Plans</span>
          </div>

          <div className="tariff-grid">
            {loading && <p className="loading-bar">Loading tariff plans…</p>}
            {!loading && tariffs.map((t) => (
              <div key={t.id} className="tariff-card">
                <div className="cell-top">
                  <span className="badge info">{t.zoneName}</span>
                  <span className={`badge ${t.isActive ? 'ok' : 'muted'}`}>{t.isActive ? 'Active' : 'Inactive'}</span>
                </div>
                <h3>{t.planName}</h3>
                <div className="cert-card__meta mono">
                  <div>Price Floor<strong>{credits(t.minPricePerKwh)}/kWh</strong></div>
                  <div>Price Cap<strong>{credits(t.maxPricePerKwh)}/kWh</strong></div>
                  <div>Feed-In Rate<strong>{credits(t.utilityFeedInRate)}/kWh</strong></div>
                  <div>CO₂ Factor<strong>{num(t.co2FactorKgPerKwh).toFixed(3)} kg/kWh</strong></div>
                </div>
                <button type="button" className="btn-ghost sm btn-with-icon" onClick={() => openTariffEdit(t)}>
                  <EditIcon size={13} />
                  <span>Edit Tariff Plan</span>
                </button>
              </div>
            ))}
          </div>
        </SpotlightCard>
      )}

      {tab === 'certificates' && (
        <>
          <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <div className="section-head">
              <div>
                <h2 className="btn-with-icon"><AwardIcon size={17} /> <span>Issue Carbon Certificate</span></h2>
                <p>Computes verified solar generation inside the Dhaka time date window multiplied by the zone&apos;s tariff CO₂ factor.</p>
              </div>
            </div>
            <form className="reading-form-grid" onSubmit={submitIssueCert}>
              <label>
                Prosumer
                <select value={certPid} onChange={(e) => setCertPid(e.target.value)}>
                  {prosumers.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (#{p.id})</option>
                  ))}
                </select>
              </label>
              <label>
                Period Start (Dhaka time)
                <input type="date" value={certStart} onChange={(e) => setCertStart(e.target.value)} required />
              </label>
              <label>
                Period End (Dhaka time)
                <input type="date" value={certEnd} onChange={(e) => setCertEnd(e.target.value)} required />
              </label>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Issuing…' : 'Issue Certificate'}
              </button>
            </form>
          </SpotlightCard>

          <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <div className="section-head">
              <div>
                <h2>Zone Summary (GROUP BY … HAVING)</h2>
                <p>Filter zones meeting a minimum total issued CO₂ offset threshold.</p>
              </div>
              <label style={{ width: '190px' }}>
                Min CO₂ Offset (kg)
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={minOffsetKg}
                  onChange={(e) => setMinOffsetKg(e.target.value)}
                />
              </label>
            </div>
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Zone carbon certificate summary</caption>
                <thead>
                  <tr>
                    <th scope="col">Zone</th>
                    <th scope="col" className="num">Certificates</th>
                    <th scope="col" className="num">Verified Gen (kWh)</th>
                    <th scope="col" className="num">Total CO₂ Offset (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {certSummary.map((z) => (
                    <tr key={z.zoneId}>
                      <td><strong>{z.zoneName}</strong></td>
                      <td className="mono num">{z.certificateCount}</td>
                      <td className="mono num">{num(z.verifiedGeneratedKwh).toFixed(3)}</td>
                      <td className="mono num emerald">{num(z.co2OffsetKg).toFixed(3)} kg</td>
                    </tr>
                  ))}
                  {!certSummary.length && (
                    <tr><td colSpan="4" className="empty-state">No zones meet the {minOffsetKg || 0} kg threshold.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </SpotlightCard>

          <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
            <div className="section-head">
              <h2>Issued Carbon Certificates</h2>
              <span className="badge ok">{certs.length} Issued</span>
            </div>
            <div className="table-scroll">
              <table>
                <caption className="sr-only">All issued carbon certificates</caption>
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">Prosumer</th>
                    <th scope="col">Zone</th>
                    <th scope="col">Period (Dhaka time)</th>
                    <th scope="col" className="num">Verified kWh</th>
                    <th scope="col" className="num">Factor</th>
                    <th scope="col" className="num">CO₂ Offset</th>
                    <th scope="col">Issued</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && <tr><td colSpan="8" className="loading-bar">Loading carbon certificates…</td></tr>}
                {!loading && certs.map((c) => (
                    <tr key={c.id}>
                      <td className="mono emerald"><strong>{c.certificateCode}</strong></td>
                      <td>{c.participantName}</td>
                      <td>{c.zoneName}</td>
                      <td className="mono">{String(c.periodStart).slice(0, 10)} → {String(c.periodEnd).slice(0, 10)}</td>
                      <td className="mono num">{num(c.verifiedGeneratedKwh).toFixed(3)}</td>
                      <td className="mono num">{num(c.co2FactorKgPerKwh).toFixed(3)}</td>
                      <td className="mono num emerald">{num(c.co2OffsetKg).toFixed(3)} kg</td>
                      <td className="mono">{formatUtcDateTime(c.issuedAt)}</td>
                    </tr>
                  ))}
                  {!certs.length && (
                    <tr><td colSpan="8" className="empty-state">No carbon certificates issued yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </SpotlightCard>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingMeterChange)}
        tone={pendingMeterChange?.nextStatus === 'faulty' ? 'danger' : 'warning'}
        title={`Set ${pendingMeterChange?.meter?.serialNumber ?? 'meter'} to ${pendingMeterChange?.nextStatus ?? ''}?`}
        description="This updates smart meter health and automatically appends a matching grid maintenance log entry."
        details={
          pendingMeterChange
            ? [
                ['Resident', pendingMeterChange.meter.participantName],
                ['Current Status', pendingMeterChange.meter.meterStatus],
                ['New Status', pendingMeterChange.nextStatus],
              ]
            : []
        }
        confirmLabel={`Set ${pendingMeterChange?.nextStatus ?? ''}`}
        busy={busy}
        onCancel={() => setPendingMeterChange(null)}
        onConfirm={applyMeterStatus}
      />

      {/* Log Maintenance Modal */}
      <AnimatePresence>
        {showLogModal && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form role="dialog" aria-modal="true" className="modal-card" onSubmit={submitMaintenanceLog}>
              <div className="modal-head">
                <h3>Log Maintenance Event</h3>
                <button type="button" className="icon-btn" aria-label="Close modal" onClick={() => setShowLogModal(false)}>
                  <CloseIcon size={16} />
                </button>
              </div>
              <label>
                Zone
                <select
                  value={logZoneId}
                  onChange={(e) => {
                    setLogZoneId(e.target.value);
                    setLogMeterId('');
                  }}
                  required
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>{z.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Smart Meter (optional)
                <select value={logMeterId} onChange={(e) => setLogMeterId(e.target.value)}>
                  <option value="">Zone-wide event</option>
                  {meters
                    .filter((m) => !logZoneId || m.zoneId == null || Number(m.zoneId) === Number(logZoneId))
                    .map((m) => (
                      <option key={m.id} value={m.id}>{m.serialNumber} — {m.participantName}</option>
                    ))}
                </select>
              </label>
              <label>
                Event Type
                <select value={logType} onChange={(e) => setLogType(e.target.value)}>
                  <option value="INSPECTION">INSPECTION</option>
                  <option value="DEGRADATION">DEGRADATION</option>
                  <option value="OUTAGE">OUTAGE</option>
                  <option value="METER_FAULT">METER_FAULT</option>
                  <option value="RESTORED">RESTORED</option>
                </select>
              </label>
              <label>
                Severity
                <select value={logSeverity} onChange={(e) => setLogSeverity(e.target.value)}>
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                </select>
              </label>
              <label>
                Notes
                <textarea rows={3} maxLength={255} value={logNotes} onChange={(e) => setLogNotes(e.target.value)} required />
              </label>
              {logErr && <p className="msg-err" role="alert" style={{ margin: 0 }}>{logErr}</p>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setShowLogModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save Log'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Tariff Modal */}
      <AnimatePresence>
        {editingTariff && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form role="dialog" aria-modal="true" className="modal-card" onSubmit={saveTariff}>
              <div className="modal-head">
                <h3>Edit Tariff · {editingTariff.zoneName}</h3>
                <button type="button" className="icon-btn" aria-label="Close modal" onClick={() => setEditingTariff(null)}>
                  <CloseIcon size={16} />
                </button>
              </div>
              <label>
                Plan Name
                <input
                  value={tariffForm.planName}
                  onChange={(e) => setTariffForm((f) => ({ ...f, planName: e.target.value }))}
                  required
                />
              </label>
              <label>
                Min Price (৳ / kWh)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="1000"
                  value={tariffForm.minPricePerKwh}
                  onChange={(e) => setTariffForm((f) => ({ ...f, minPricePerKwh: e.target.value }))}
                  required
                />
              </label>
              <label>
                Max Price (৳ / kWh)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="1000"
                  value={tariffForm.maxPricePerKwh}
                  onChange={(e) => setTariffForm((f) => ({ ...f, maxPricePerKwh: e.target.value }))}
                  required
                />
              </label>
              <label>
                Utility Feed-In Rate (৳ / kWh)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1000"
                  value={tariffForm.utilityFeedInRate}
                  onChange={(e) => setTariffForm((f) => ({ ...f, utilityFeedInRate: e.target.value }))}
                  required
                />
              </label>
              <label>
                CO₂ Factor (kg / kWh)
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="5"
                  value={tariffForm.co2FactorKgPerKwh}
                  onChange={(e) => setTariffForm((f) => ({ ...f, co2FactorKgPerKwh: e.target.value }))}
                  required
                />
              </label>
              {tariffErr && <p className="msg-err" role="alert" style={{ margin: 0 }}>{tariffErr}</p>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setEditingTariff(null)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save Tariff'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
