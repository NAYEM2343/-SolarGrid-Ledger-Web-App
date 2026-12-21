import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, nowUtcInput, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';
import CountUp from '../../components/motion/CountUp.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import Street from '../../components/data-display/Street.jsx';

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
  const [summaries, setSummaries] = useState([]);
  const [myReadings, setMyReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [recordedAt, setRecordedAt] = useState(nowUtcInput);

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const [sRes, rRes] = await Promise.all([
        api.zoneSummary({ status: 'verified' }),
        api.readings({ participantId: actorId, status, limit: 50 }),
      ]);
      setSummaries(toList(sRes?.zones ? sRes.zones : sRes));
      setMyReadings(toList(rRes));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, status]);

  useEffect(() => {
    load();
  }, [load]);

  const myGen = myReadings.reduce((a, r) => a + num(r.generatedKwh ?? r.generated_kwh), 0);
  const myUse = myReadings.reduce((a, r) => a + num(r.consumedKwh ?? r.consumed_kwh), 0);
  const myCo2 = myGen * 0.45;
  const isConsumer = actor?.role === 'consumer';

  const submit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const genVal = isConsumer ? 0 : Number(f.gen);
    const useVal = Number(f.use);
    if (Number.isNaN(genVal) || Number.isNaN(useVal) || genVal < 0 || useVal < 0 || !f.recordedAt) {
      return setError('Enter timestamp and non-negative kWh values.');
    }
    try {
      setError('');
      setNote('');
      await api.createReading(
        {
          participantId: Number(actorId),
          recordedAt: toUtcIso(f.recordedAt),
          generatedKwh: genVal,
          consumedKwh: useVal,
          ...(f.soc !== '' ? { batteryStateOfChargePct: Number(f.soc) } : {}),
        },
        actorId,
      );
      setNote('Your reading was submitted as unverified. An operator will review it.');
      setRecordedAt(nowUtcInput());
      e.target.reset();
      await Promise.all([load(), refreshCapacity()]);
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    try {
      setError('');
      await api.deleteReading(id, actorId);
      setNote(`Deleted your unverified reading #${id}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">
            {actor ? `${zoneName(actor.zoneId)} · Resident Portal` : 'Resident Portal'}
          </span>
          <BlurText text={`Welcome back, ${actor?.name?.split(' ')[0] || 'Resident'}`} />
        </div>
        <div className="dial-card">
          <label className="dial">
            <span>Solar Time Simulator: <b>{String(hour).padStart(2, '0')}:00</b></span>
            <input type="range" min="0" max="23" value={hour} onChange={(e) => setHour(Number(e.target.value))} />
          </label>
        </div>
      </div>

      <SpotlightCard className="street-panel" spotlightColor="rgba(56, 189, 248, 0.14)">
        <Street
          hour={hour}
          zones={zones}
          summaries={summaries}
          pickedZoneId={pickedZoneId || String(actor?.zoneId || '')}
          onPick={setPickedZoneId}
        />
      </SpotlightCard>

      <div className="bento-kpis">
        <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
          <span className="kpi-label">My Solar Generated</span>
          <div className="kpi-val amber"><CountUp value={myGen} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.16)">
          <span className="kpi-label">My Consumption</span>
          <div className="kpi-val cyan"><CountUp value={myUse} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
          <span className="kpi-label">My Net Surplus</span>
          <div className="kpi-val emerald"><CountUp value={myGen - myUse} decimals={1} suffix=" kWh" /></div>
        </SpotlightCard>
        <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
          <span className="kpi-label">My CO₂ Offset (Est.)</span>
          <div className="kpi-val"><CountUp value={myCo2} decimals={1} suffix=" kg" /></div>
        </SpotlightCard>
      </div>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <h2>Submit My Meter Reading</h2>
          <span className={`badge ${isConsumer ? 'info' : 'ok'}`}>
            Locked to {actor?.name} ({actor?.role})
          </span>
        </div>
        <form className="filter-row" onSubmit={submit}>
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
            <input
              type="number"
              step="0.001"
              min="0"
              max="10000"
              name="gen"
              defaultValue={isConsumer ? '0' : ''}
              disabled={isConsumer}
              required
            />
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
            Submit Reading
          </motion.button>
        </form>
        {error && <p className="msg-err" role="alert">{error}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}
      </SpotlightCard>

      <SpotlightCard className="section-card">
        <div className="section-head">
          <h2>My Meter Readings</h2>
          <MagneticTabs
            layoutId="my-reading-status"
            value={status}
            onChange={setStatus}
            items={[
              { value: '', label: 'All' },
              { value: 'verified', label: 'Verified' },
              { value: 'unverified', label: 'Unverified' },
            ]}
          />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Recorded (UTC)</th>
                <th>Zone</th>
                <th>Gen kWh</th>
                <th>Used kWh</th>
                <th>Net kWh</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="7" className="muted-cell">Loading your readings…</td></tr>
              )}
              {!loading &&
                myReadings.map((r, i) => {
                  const st = r.verificationStatus ?? r.verification_status;
                  const gen = num(r.generatedKwh ?? r.generated_kwh);
                  const use = num(r.consumedKwh ?? r.consumed_kwh);
                  return (
                    <motion.tr
                      key={r.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(i, 10) * 0.02 }}
                    >
                      <td className="mono">{String(r.recordedAt ?? r.recorded_at).slice(0, 16).replace('T', ' ')}</td>
                      <td>{r.zoneName ?? r.zone_name ?? zoneName(r.zoneId ?? r.zone_id)}</td>
                      <td className="mono">{gen.toFixed(2)}</td>
                      <td className="mono">{use.toFixed(2)}</td>
                      <td className="mono">{(gen - use).toFixed(2)}</td>
                      <td><span className={`badge ${st === 'verified' ? 'ok' : 'warn'}`}>{st}</span></td>
                      <td className="actions-cell">
                        {st === 'unverified' ? (
                          <button type="button" className="btn-danger sm" onClick={() => remove(r.id)}>
                            Delete
                          </button>
                        ) : (
                          <span className="muted-text mono">—</span>
                        )}
                      </td>
                    </motion.tr>
                  );
                })}
              {!loading && !myReadings.length && (
                <tr><td colSpan="7" className="muted-cell">No readings logged yet for your account.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
