import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

export default function AdminVerificationsPage() {
  const { actorId, zoneName } = useSession();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.readings({ status: 'unverified', limit: 100 });
      setRows(toList(res));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (id) => {
    setBusyId(id);
    setErr('');
    setNote('');
    try {
      await api.verifyReading(id, actorId);
      setNote(`Reading #${id} verified and added to sellable surplus.`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (id) => {
    setBusyId(id);
    setErr('');
    setNote('');
    try {
      await api.deleteReading(id, actorId);
      setNote(`Unverified reading #${id} rejected and deleted.`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Operator Quality Control</span>
          <BlurText text="Meter verification queue" />
        </div>
        <span className={`badge ${rows.length > 0 ? 'warn' : 'ok'}`}>
          {rows.length} Pending Review
        </span>
      </div>

      <SpotlightCard className="section-card">
        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Recorded (UTC)</th>
                <th>Participant</th>
                <th>Zone</th>
                <th>Gen kWh</th>
                <th>Used kWh</th>
                <th>Battery</th>
                <th>Operator Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="8" className="muted-cell">Loading unverified queue…</td></tr>
              )}
              {!loading &&
                rows.map((r, i) => (
                  <motion.tr
                    key={r.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(i, 12) * 0.02 }}
                  >
                    <td className="mono">#{r.id}</td>
                    <td className="mono">{String(r.recordedAt ?? r.recorded_at).slice(0, 16).replace('T', ' ')}</td>
                    <td>{r.participantName ?? `#${r.participantId}`}</td>
                    <td>{r.zoneName ?? zoneName(r.zoneId)}</td>
                    <td className="mono">{num(r.generatedKwh).toFixed(2)}</td>
                    <td className="mono">{num(r.consumedKwh).toFixed(2)}</td>
                    <td className="mono">
                      {r.batteryStateOfChargePct != null ? `${r.batteryStateOfChargePct}%` : '—'}
                    </td>
                    <td className="actions-cell">
                      <button
                        type="button"
                        className="btn-primary sm"
                        disabled={busyId === r.id}
                        onClick={() => approve(r.id)}
                      >
                        Approve &amp; Verify
                      </button>
                      <button
                        type="button"
                        className="btn-danger sm"
                        disabled={busyId === r.id}
                        onClick={() => reject(r.id)}
                      >
                        Reject / Delete
                      </button>
                    </td>
                  </motion.tr>
                ))}
              {!loading && !rows.length && (
                <tr><td colSpan="8" className="muted-cell">Queue is clear — every meter reading is verified.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
