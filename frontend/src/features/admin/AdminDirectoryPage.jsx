import { useState } from 'react';
import { api, money, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

export default function AdminDirectoryPage() {
  const { zones, participants, actorId, refreshSession, zoneName } = useSession();
  const [busyKey, setBusyKey] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const changeZoneStatus = async (zoneId, gridStatus) => {
    setBusyKey(`zone-${zoneId}`);
    setErr('');
    setNote('');
    try {
      await api.updateZoneStatus(zoneId, gridStatus, actorId);
      setNote(`Zone #${zoneId} set to ${gridStatus}.`);
      await refreshSession();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyKey('');
    }
  };

  const toggleParticipant = async (p) => {
    const nextActive = p.isActive === false;
    setBusyKey(`part-${p.id}`);
    setErr('');
    setNote('');
    try {
      await api.updateParticipantStatus(p.id, nextActive, actorId);
      setNote(`${p.name} is now ${nextActive ? 'Active' : 'Suspended'}.`);
      await refreshSession();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Infrastructure &amp; Access Controls</span>
          <BlurText text="Zones & participant directory" />
        </div>
      </div>

      {err && <p className="msg-err" role="alert">{err}</p>}
      {note && <p className="msg-ok" role="status">{note}</p>}

      <SpotlightCard className="section-card" spotlightColor="rgba(56, 189, 248, 0.16)">
        <div className="section-head">
          <h2>Microgrid Zones</h2>
          <span className="badge info">{zones.length} Zones</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Zone Name</th>
                <th>Location</th>
                <th>Capacity</th>
                <th>Status</th>
                <th>Set Grid Status</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id}>
                  <td className="mono">#{z.id}</td>
                  <td><strong>{z.name}</strong></td>
                  <td className="muted-text">{z.location || '—'}</td>
                  <td className="mono">{num(z.capacityKw).toFixed(1)} kW</td>
                  <td>
                    <span className={`badge ${z.gridStatus === 'online' ? 'ok' : z.gridStatus === 'degraded' ? 'warn' : 'err'}`}>
                      {z.gridStatus}
                    </span>
                  </td>
                  <td>
                    <select
                      aria-label={`Grid status for ${z.name}`}
                      value={z.gridStatus}
                      disabled={busyKey === `zone-${z.id}`}
                      onChange={(e) => changeZoneStatus(z.id, e.target.value)}
                    >
                      <option value="online">online</option>
                      <option value="degraded">degraded</option>
                      <option value="offline">offline</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <SpotlightCard className="section-card" spotlightColor="rgba(16, 185, 129, 0.16)">
        <div className="section-head">
          <h2>Participants Directory</h2>
          <span className="badge ok">{participants.length} Accounts</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Zone</th>
                <th>Wallet Balance</th>
                <th>Account Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {participants.map((p) => {
                const isSelf = Number(p.id) === Number(actorId);
                const isOp = p.role === 'operator';
                const active = p.isActive !== false;
                return (
                  <tr key={p.id}>
                    <td className="mono">#{p.id}</td>
                    <td><strong>{p.name}</strong></td>
                    <td>
                      <span className={`badge ${isOp ? 'err' : p.role === 'prosumer' ? 'ok' : 'info'}`}>
                        {p.role}
                      </span>
                    </td>
                    <td>{p.zone?.name ?? zoneName(p.zoneId)}</td>
                    <td className="mono amber">{money(num(p.walletBalance))}</td>
                    <td>
                      <span className={`badge ${active ? 'ok' : 'err'}`}>
                        {active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td>
                      {isOp || isSelf ? (
                        <span className="muted-text mono">{isSelf ? 'Current operator' : 'Protected'}</span>
                      ) : (
                        <button
                          type="button"
                          className={active ? 'btn-danger sm' : 'btn-primary sm'}
                          disabled={busyKey === `part-${p.id}`}
                          onClick={() => toggleParticipant(p)}
                        >
                          {active ? 'Suspend' : 'Restore'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
