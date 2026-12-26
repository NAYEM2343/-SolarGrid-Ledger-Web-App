import { useMemo, useState } from 'react';
import { api, credits, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

export default function AdminDirectoryPage() {
  const { zones, participants, actorId, refreshSession, zoneName } = useSession();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('');

  const [busyKey, setBusyKey] = useState('');
  const [pendingZoneChange, setPendingZoneChange] = useState(null);
  const [pendingParticipant, setPendingParticipant] = useState(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const filteredParticipants = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return participants.filter((p) => {
      const pZone = p.zone?.id ?? p.zoneId;
      const isActive = p.isActive !== false;
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'suspended' && isActive) return false;
      if (zoneFilter && String(pZone) !== String(zoneFilter)) return false;
      if (needle && !String(p.name || '').toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [participants, search, roleFilter, statusFilter, zoneFilter]);

  const applyZoneStatus = async (zone, nextStatus) => {
    setBusyKey(`zone-${zone.id}`);
    setErr('');
    setNote('');
    try {
      await api.updateZoneStatus(zone.id, nextStatus, actorId);
      setNote(`Zone "${zone.name}" status updated to ${nextStatus}.`);
      setPendingZoneChange(null);
      await refreshSession();
    } catch (e) {
      setErr(e.message);
      setPendingZoneChange(null);
    } finally {
      setBusyKey('');
    }
  };

  const requestZoneChange = (zone, nextStatus) => {
    if (nextStatus === zone.gridStatus) return;
    if (nextStatus === 'online') {
      applyZoneStatus(zone, nextStatus);
    } else {
      setPendingZoneChange({ zone, nextStatus });
    }
  };

  const applyParticipantStatus = async () => {
    if (!pendingParticipant) return;
    const { participant, nextActive } = pendingParticipant;
    setBusyKey(`part-${participant.id}`);
    setErr('');
    setNote('');
    try {
      await api.updateParticipantStatus(participant.id, nextActive, actorId);
      setNote(`${participant.name} is now ${nextActive ? 'Active' : 'Suspended'}.`);
      setPendingParticipant(null);
      await refreshSession();
    } catch (e) {
      setErr(e.message);
      setPendingParticipant(null);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="Zones & participant directory" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Manage microgrid zone operating states and participant account access.
            </span>
          </div>
        </div>
      </header>

      {err && <p className="msg-err" role="alert">{err}</p>}
      {note && <p className="msg-ok" role="status">{note}</p>}

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <h2>Microgrid Zones</h2>
          <span className="badge info">{zones.length} Zones</span>
        </div>
        <p className="table-scroll-hint">Swipe horizontally to view all columns.</p>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Microgrid zones directory</caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Zone Name</th>
                <th scope="col">Location</th>
                <th scope="col" className="num">Capacity</th>
                <th scope="col">Current Status</th>
                <th scope="col">Set Grid Status</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id}>
                  <td className="mono">#{z.id}</td>
                  <td><strong>{z.name}</strong></td>
                  <td className="muted-text">{z.location || '—'}</td>
                  <td className="mono num">{num(z.capacityKw).toFixed(1)} kW</td>
                  <td>
                    <span className={`badge ${z.gridStatus === 'online' ? 'ok' : z.gridStatus === 'degraded' ? 'warn' : 'err'}`}>
                      {z.gridStatus}
                    </span>
                  </td>
                  <td>
                    <select
                      className="inline-select"
                      aria-label={`Grid status for ${z.name}`}
                      value={z.gridStatus}
                      disabled={busyKey === `zone-${z.id}`}
                      onChange={(e) => requestZoneChange(z, e.target.value)}
                    >
                      <option value="online">online</option>
                      <option value="degraded">degraded</option>
                      <option value="offline">offline</option>
                    </select>
                  </td>
                </tr>
              ))}
              {!zones.length && (
                <tr><td colSpan="6" className="empty-state">No microgrid zones found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <h2>Participants Directory</h2>
          <span className="badge ok">
            {filteredParticipants.length} / {participants.length} Accounts
          </span>
        </div>

        <div className="filter-grid">
          <label>
            Search Name
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search participant…"
            />
          </label>
          <label>
            Role
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">All roles</option>
              <option value="prosumer">Prosumer</option>
              <option value="consumer">Consumer</option>
              <option value="operator">Operator</option>
            </select>
          </label>
          <label>
            Account Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>
          <label>
            Zone
            <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
        </div>

        <p className="table-scroll-hint">Swipe horizontally to view all columns.</p>
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Participants access directory</caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Zone</th>
                <th scope="col" className="num">Wallet Balance</th>
                <th scope="col">Account Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredParticipants.map((p) => {
                const isSelf = Number(p.id) === Number(actorId);
                const isOp = p.role === 'operator';
                const active = p.isActive !== false;
                return (
                  <tr key={p.id}>
                    <td className="mono">#{p.id}</td>
                    <td><strong>{p.name}</strong></td>
                    <td>
                      <span className={`badge ${isOp ? 'info' : p.role === 'prosumer' ? 'ok' : 'muted'}`}>
                        {p.role}
                      </span>
                    </td>
                    <td>{p.zone?.name ?? zoneName(p.zoneId)}</td>
                    <td className="mono num amber">{credits(num(p.walletBalance))}</td>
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
                          onClick={() => setPendingParticipant({ participant: p, nextActive: !active })}
                        >
                          {active ? 'Suspend' : 'Restore'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!filteredParticipants.length && (
                <tr>
                  <td colSpan="7">
                    <div className="empty-state">
                      <strong>No participants match your filters</strong>
                      <span>Clear the search or status filters to see all accounts.</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      <ConfirmDialog
        open={Boolean(pendingZoneChange)}
        tone={pendingZoneChange?.nextStatus === 'offline' ? 'danger' : 'warning'}
        title={`Set ${pendingZoneChange?.zone?.name ?? 'zone'} to ${pendingZoneChange?.nextStatus ?? ''}?`}
        description="Changing a zone's grid status updates live topology views across both portals."
        details={
          pendingZoneChange
            ? [
                ['Current Status', pendingZoneChange.zone.gridStatus],
                ['New Status', pendingZoneChange.nextStatus],
                ['Capacity', `${num(pendingZoneChange.zone.capacityKw).toFixed(1)} kW`],
              ]
            : []
        }
        confirmLabel={`Set ${pendingZoneChange?.nextStatus ?? ''}`}
        busy={Boolean(pendingZoneChange && busyKey === `zone-${pendingZoneChange.zone.id}`)}
        onCancel={() => setPendingZoneChange(null)}
        onConfirm={() => applyZoneStatus(pendingZoneChange.zone, pendingZoneChange.nextStatus)}
      />

      <ConfirmDialog
        open={Boolean(pendingParticipant)}
        tone={pendingParticipant?.nextActive ? 'primary' : 'danger'}
        title={
          pendingParticipant?.nextActive
            ? `Restore ${pendingParticipant.participant.name}?`
            : `Suspend ${pendingParticipant?.participant?.name ?? 'participant'}?`
        }
        description={
          pendingParticipant?.nextActive
            ? 'Restoring allows this participant to sign in and access protected API operations again.'
            : 'Suspended participants are blocked from login and protected API operations until restored.'
        }
        details={
          pendingParticipant
            ? [
                ['Participant ID', `#${pendingParticipant.participant.id}`],
                ['Role', pendingParticipant.participant.role],
                ['New Status', pendingParticipant.nextActive ? 'Active' : 'Suspended'],
              ]
            : []
        }
        confirmLabel={pendingParticipant?.nextActive ? 'Restore Account' : 'Suspend Account'}
        busy={Boolean(pendingParticipant && busyKey === `part-${pendingParticipant.participant.id}`)}
        onCancel={() => setPendingParticipant(null)}
        onConfirm={applyParticipantStatus}
      />
    </div>
  );
}
