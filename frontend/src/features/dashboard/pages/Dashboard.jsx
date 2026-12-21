import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, nowUtcInput, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';
import Street from '../../../components/data-display/Street.jsx';

function toUtcIso(localValue) {
  const raw = String(localValue || '').trim();
  if (!raw) return '';
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return new Date(raw).toISOString();
  const normalized = raw.length === 16 ? `${raw}:00Z` : `${raw}Z`;
  return new Date(normalized).toISOString();
}

export default function Dashboard() {
  const { zones, participants, actor, actorId, refreshCapacity, zoneName } = useSession();
  const [hour, setHour] = useState(12);
  const [zoneId, setZoneId] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [summaries, setSummaries] = useState([]);
  const [readings, setReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteSupported, setDeleteSupported] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [recordedAt, setRecordedAt] = useState(nowUtcInput);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Backend parseDateRange requires YYYY-MM-DD (no time suffix).
      const [sRes, rRes] = await Promise.all([
        api.zoneSummary({
          zoneId,
          from,
          to,
          status: status || 'verified',
        }),
        api.readings({
          zoneId,
          status,
          from,
          to,
          limit: 50,
        }),
      ]);
      setSummaries(toList(sRes?.zones ? sRes.zones : sRes));
      setReadings(toList(rRes));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [zoneId, status, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const gen = summaries.reduce((a, s) => a + num(s.generatedKwh ?? s.totalGeneratedKwh ?? s.generated_kwh), 0);
  const use = summaries.reduce((a, s) => a + num(s.consumedKwh ?? s.totalConsumedKwh ?? s.consumed_kwh), 0);
  const co2 = summaries.reduce(
    (a, s) =>
      a +
      num(
        s.co2OffsetKgEstimate ?? s.co2_offset_kg_estimate,
        num(s.generatedKwh ?? s.totalGeneratedKwh ?? s.generated_kwh) * 0.45,
      ),
    0,
  );

  const submit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (f.gen === '' || f.use === '' || Number(f.gen) < 0 || Number(f.use) < 0 || !f.recordedAt) {
      return setError('Enter timestamp and non-negative kWh values.');
    }
    try {
      setError('');
      setNote('');
      await api.createReading(
        {
          participantId: Number(f.pid),
          recordedAt: toUtcIso(f.recordedAt),
          generatedKwh: Number(f.gen),
          consumedKwh: Number(f.use),
          ...(f.soc !== '' ? { batteryStateOfChargePct: Number(f.soc) } : {}),
        },
        actorId,
      );
      setNote('Meter reading saved as unverified.');
      setRecordedAt(nowUtcInput());
      e.target.reset();
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const verify = async (id) => {
    try {
      setError('');
      await api.verifyReading(id, actorId);
      setNote(`Reading #${id} verified.`);
      await Promise.all([load(), refreshCapacity()]);
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    try {
      setError('');
      await api.deleteReading(id, actorId);
      setNote(`Unverified reading #${id} deleted.`);
      await load();
    } catch (err) {
      if (err?.status === 404 && String(err.message).includes('No route matches DELETE')) {
        setDeleteSupported(false);
        return;
      }
      setError(err.message);
    }
  };

  const nonOperators = participants.filter((p) => p.role !== 'operator');

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Live Rooftop Microgrid Telemetry</span>
          <BlurText text="Power on your microgrid" />
        </div>
        <div className="dial-card">
          <label className="dial">
            <span>Solar Time Simulator: <b>{String(hour).padStart(2, '0')}:00</b></span>
            <input type="range" min="0" max="23" value={hour} onChange={(e) => setHour(Number(e.target.value))} />
          </label>
        </div>
      </div>

      <SpotlightCard className="street-panel" spotlightColor="rgba(56, 189, 248, 0.14)">
        <Street hour={hour} zones={zones} summaries={summaries} pickedZoneId={zoneId} onPick={setZoneId} />
      </SpotlightCard>

      <div className="bento-kpis">
        <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
          <span className="kpi-label">Solar Generated</span>
          <div className="kpi-val amber"><CountUp value={gen} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.16)">
          <span className="kpi-label">Neighborhood Demand</span>
          <div className="kpi-val cyan"><CountUp value={use} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
          <span className="kpi-label">Net Surplus</span>
          <div className="kpi-val emerald"><CountUp value={gen - use} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
          <span className="kpi-label">CO₂ Offset (Est.)</span>
          <div className="kpi-val"><CountUp value={co2} decimals={1} suffix=" kg" /></div>
        </SpotlightCard>
      </div>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <h2>Meter Readings{zoneId ? ` · ${zoneName(zoneId)}` : ''}</h2>
          <MagneticTabs
            layoutId="reading-status"
            value={status}
            onChange={setStatus}
            items={[
              { value: '', label: 'All' },
              { value: 'verified', label: 'Verified' },
              { value: 'unverified', label: 'Unverified' },
            ]}
          />
        </div>

        <div className="filter-row">
          <label>
            Zone
            <select value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>

        {error && <p className="msg-err" role="alert">{error}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Recorded (UTC)</th>
                <th>Participant</th>
                <th>Zone</th>
                <th>Gen kWh</th>
                <th>Used kWh</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="7" className="muted-cell">Loading telemetry from backend...</td></tr>
              )}
              {!loading &&
                readings.map((r, i) => {
                  const st = r.verificationStatus ?? r.verification_status;
                  const ownerId = Number(r.participantId ?? r.participant_id);
                  const canVerify = st === 'unverified' && actor?.role === 'operator';
                  const canDelete =
                    deleteSupported &&
                    st === 'unverified' &&
                    (actor?.role === 'operator' || Number(actor?.id) === ownerId);
                  return (
                    <motion.tr
                      key={r.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(i, 10) * 0.02 }}
                    >
                      <td className="mono">{String(r.recordedAt ?? r.recorded_at).slice(0, 16).replace('T', ' ')}</td>
                      <td>{r.participantName ?? r.full_name ?? `#${ownerId}`}</td>
                      <td>{r.zoneName ?? r.zone_name ?? zoneName(r.zoneId ?? r.zone_id)}</td>
                      <td className="mono">{num(r.generatedKwh ?? r.generated_kwh).toFixed(2)}</td>
                      <td className="mono">{num(r.consumedKwh ?? r.consumed_kwh).toFixed(2)}</td>
                      <td><span className={`badge ${st === 'verified' ? 'ok' : 'warn'}`}>{st}</span></td>
                      <td className="actions-cell">
                        {canVerify && (
                          <button type="button" className="btn-primary sm" onClick={() => verify(r.id)}>Verify</button>
                        )}
                        {canDelete && (
                          <button type="button" className="btn-danger sm" onClick={() => remove(r.id)}>Delete</button>
                        )}
                      </td>
                    </motion.tr>
                  );
                })}
              {!loading && !readings.length && (
                <tr><td colSpan="7" className="muted-cell">No readings match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <h2>Log Smart Meter Reading</h2>
        <form className="filter-row" onSubmit={submit}>
          <label>
            Participant
            <select name="pid" defaultValue={nonOperators[0]?.id || ''}>
              {nonOperators.map((p) => (
                <option key={p.id} value={p.id}>{p.name ?? p.fullName ?? p.full_name}</option>
              ))}
            </select>
          </label>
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
            Generated kWh
            <input type="number" step="0.001" min="0" max="10000" name="gen" required />
          </label>
          <label>
            Used kWh
            <input type="number" step="0.001" min="0" max="10000" name="use" required />
          </label>
          <label>
            Battery SoC %
            <input type="number" step="1" min="0" max="100" name="soc" placeholder="optional" />
          </label>
          <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="btn-primary" type="submit">
            Record Reading
          </motion.button>
        </form>
      </SpotlightCard>
    </div>
  );
}
