import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { api, credits, num } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { CloseIcon } from '../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateNewUser({ name, email, role, zoneId }) {
  const errors = {};
  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedName) errors.name = 'Full name is required.';
  else if (trimmedName.length > 100) errors.name = 'Full name must be at most 100 characters.';

  if (!trimmedEmail) errors.email = 'Email address is required.';
  else if (trimmedEmail.length > 120) errors.email = 'Email address must be at most 120 characters.';
  else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = 'Enter a valid email address.';

  if (role !== 'prosumer' && role !== 'consumer') {
    errors.role = 'Choose prosumer or consumer.';
  }

  if (!zoneId || !/^[1-9]\d*$/.test(String(zoneId))) {
    errors.zoneId = 'Select a microgrid zone.';
  }
  return errors;
}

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
  const [accessCodesById, setAccessCodesById] = useState({});

  const loadAccessCodes = async () => {
    if (typeof api.authAccounts !== 'function') return;
    try {
      const res = await api.authAccounts();
      const all = [...(Array.isArray(res?.users) ? res.users : []), ...(Array.isArray(res?.admins) ? res.admins : [])];
      const map = {};
      for (const acc of all) {
        if (acc?.id != null && acc?.accessCode) map[acc.id] = acc.accessCode;
      }
      setAccessCodesById(map);
    } catch {
      // Leave codes blank if accounts lookup is unavailable.
    }
  };

  useEffect(() => {
    void loadAccessCodes();
  }, []);

  const [addOpen, setAddOpen] = useState(false);
  const [createdUser, setCreatedUser] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [form, setForm] = useState({ name: '', email: '', role: 'prosumer', zoneId: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formErr, setFormErr] = useState('');
  const [submittingUser, setSubmittingUser] = useState(false);
  const submittingRef = useRef(false);
  const nameInputRef = useRef(null);
  const doneBtnRef = useRef(null);
  const addTriggerRef = useRef(null);
  const addTitleId = useId();
  const addDescId = useId();
  const nameFieldId = useId();
  const emailFieldId = useId();
  const roleFieldId = useId();
  const zoneFieldId = useId();

  useEffect(() => {
    if (!addOpen) return undefined;
    if (createdUser) doneBtnRef.current?.focus();
    else nameInputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        setAddOpen(false);
        setCreatedUser(null);
        setCopiedKey('');
        addTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [addOpen, createdUser]);

  const resetAddForm = () => {
    setForm({
      name: '',
      email: '',
      role: 'prosumer',
      zoneId: zones[0]?.id ? String(zones[0].id) : '',
    });
    setFieldErrors({});
    setFormErr('');
    setCreatedUser(null);
    setCopiedKey('');
  };

  const openAddUser = () => {
    resetAddForm();
    setAddOpen(true);
  };

  const closeAddUser = () => {
    if (submittingRef.current) return;
    setAddOpen(false);
    setCreatedUser(null);
    setCopiedKey('');
    addTriggerRef.current?.focus();
  };

  const copyText = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2000);
    } catch {
      setCopiedKey('');
    }
  };

  const updateFormField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (formErr) setFormErr('');
  };

  const submitNewUser = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const clientErrors = validateNewUser(form);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormErr('');
      return;
    }

    submittingRef.current = true;
    setSubmittingUser(true);
    setFieldErrors({});
    setFormErr('');
    setErr('');
    setNote('');
    try {
      const created = await api.createParticipant(
        {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          role: form.role,
          zoneId: Number(form.zoneId),
        },
        actorId,
      );
      setCreatedUser(created);
      submittingRef.current = false;
      setSubmittingUser(false);
      if (created.accessCode) {
        setAccessCodesById((prev) => ({ ...prev, [created.id]: created.accessCode }));
      }
      setNote(
        `Added ${created.name} (ID #${created.id}, ${created.email}) as ${created.role} in ${created.zone?.name ?? zoneName(created.zoneId)}.${created.accessCode ? ` Unique access code: ${created.accessCode}.` : ''} Starting balance: ${credits(num(created.walletBalance))}.`,
      );
      await Promise.all([refreshSession(), loadAccessCodes()]);
    } catch (error) {
      const nextFieldErrors = {};
      if (Array.isArray(error.details)) {
        for (const item of error.details) {
          if (item?.field && item?.message && ['name', 'email', 'role', 'zoneId'].includes(item.field)) {
            nextFieldErrors[item.field] = item.message;
          }
        }
      }
      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors);
      } else {
        setFormErr(error.message || 'Could not create user.');
      }
    } finally {
      submittingRef.current = false;
      setSubmittingUser(false);
    }
  };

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
          <div className="filter-row">
            <span className="badge ok">
              {filteredParticipants.length} / {participants.length} Accounts
            </span>
            <button
              ref={addTriggerRef}
              type="button"
              className="btn-primary sm"
              onClick={openAddUser}
            >
              Add user
            </button>
          </div>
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
                <th scope="col">Access Code</th>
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
                    <td className="access-code nowrap">{accessCodesById[p.id] || '—'}</td>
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
                <tr key="empty-row">
                  <td colSpan="8">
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

      {addOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAddUser();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={addTitleId}
            aria-describedby={addDescId}
            className="modal-card"
          >
            <div className="modal-head">
              <h3 id={addTitleId}>
                {createdUser ? 'User created — login credentials' : 'Add user'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={closeAddUser}
                disabled={submittingUser}
                aria-label="Close dialog"
              >
                <CloseIcon size={16} />
              </button>
            </div>
            {createdUser ? (
              <div className="modal-form">
                <p id={addDescId} className="modal-desc">
                  Share either the <strong>User ID</strong> or <strong>Email / Gmail</strong> together with the unique access code so the user can sign in at <code>/login</code>.
                </p>
                {createdUser.accessCode && (
                  <div className="cred-code-box">
                    <div>
                      <span className="kpi-label">Unique access code</span>
                      <strong className="cred-code-val access-code">{createdUser.accessCode}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost sm"
                      onClick={() => copyText('code', createdUser.accessCode)}
                    >
                      {copiedKey === 'code' ? 'Copied!' : 'Copy code'}
                    </button>
                  </div>
                )}
                <dl className="modal-details">
                  <div className="modal-detail-row">
                    <dt>Name</dt>
                    <dd>{createdUser.name}</dd>
                  </div>
                  <div className="modal-detail-row">
                    <dt>User ID</dt>
                    <dd className="mono">#{createdUser.id}</dd>
                  </div>
                  <div className="modal-detail-row">
                    <dt>Email / Gmail</dt>
                    <dd className="mono">{createdUser.email}</dd>
                  </div>
                  <div className="modal-detail-row">
                    <dt>Role</dt>
                    <dd>{createdUser.role}</dd>
                  </div>
                  <div className="modal-detail-row">
                    <dt>Zone</dt>
                    <dd>{createdUser.zone?.name ?? zoneName(createdUser.zoneId)}</dd>
                  </div>
                  <div className="modal-detail-row">
                    <dt>Starting balance</dt>
                    <dd className="mono">{credits(num(createdUser.walletBalance))}</dd>
                  </div>
                </dl>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => copyText(
                      'all',
                      `User ID: ${createdUser.id}\nEmail: ${createdUser.email}${createdUser.accessCode ? `\nAccess Code: ${createdUser.accessCode}` : ''}`,
                    )}
                  >
                    {copiedKey === 'all' ? 'Copied details!' : 'Copy login details'}
                  </button>
                  <button type="button" className="btn-ghost" onClick={resetAddForm}>
                    Add another user
                  </button>
                  <button ref={doneBtnRef} type="button" className="btn-primary" onClick={closeAddUser}>
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p id={addDescId} className="modal-desc">
                  Create a new active resident account. The <strong>User ID</strong>, <strong>৳0.00</strong> balance (demo money, schema default), and unique access code (<code>SG-XXXXXX</code>) are assigned automatically on creation.
                </p>
                <form className="modal-form" onSubmit={submitNewUser} noValidate>
                  <div className="field-group">
                    <label htmlFor={nameFieldId}>Full name</label>
                    <input
                      id={nameFieldId}
                      ref={nameInputRef}
                      type="text"
                      maxLength={100}
                      value={form.name}
                      disabled={submittingUser}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? `${nameFieldId}-err` : undefined}
                      onChange={(e) => updateFormField('name', e.target.value)}
                      placeholder="e.g. Nadia Islam"
                    />
                    {fieldErrors.name && (
                      <span id={`${nameFieldId}-err`} className="field-error" role="alert">
                        {fieldErrors.name}
                      </span>
                    )}
                  </div>
                  <div className="field-group">
                    <label htmlFor={emailFieldId}>Email / Gmail address</label>
                    <input
                      id={emailFieldId}
                      type="email"
                      maxLength={120}
                      value={form.email}
                      disabled={submittingUser}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? `${emailFieldId}-err` : undefined}
                      onChange={(e) => updateFormField('email', e.target.value)}
                      placeholder="e.g. nadia.islam@gmail.com"
                    />
                    {fieldErrors.email && (
                      <span id={`${emailFieldId}-err`} className="field-error" role="alert">
                        {fieldErrors.email}
                      </span>
                    )}
                  </div>
                  <div className="field-group">
                    <label htmlFor={roleFieldId}>Role</label>
                    <select
                      id={roleFieldId}
                      value={form.role}
                      disabled={submittingUser}
                      aria-invalid={Boolean(fieldErrors.role)}
                      aria-describedby={fieldErrors.role ? `${roleFieldId}-err` : undefined}
                      onChange={(e) => updateFormField('role', e.target.value)}
                    >
                      <option value="prosumer">Prosumer (solar generator &amp; buyer)</option>
                      <option value="consumer">Consumer (buyer only)</option>
                    </select>
                    {fieldErrors.role && (
                      <span id={`${roleFieldId}-err`} className="field-error" role="alert">
                        {fieldErrors.role}
                      </span>
                    )}
                  </div>
                  <div className="field-group">
                    <label htmlFor={zoneFieldId}>Microgrid zone</label>
                    <select
                      id={zoneFieldId}
                      value={form.zoneId}
                      disabled={submittingUser}
                      aria-invalid={Boolean(fieldErrors.zoneId)}
                      aria-describedby={fieldErrors.zoneId ? `${zoneFieldId}-err` : undefined}
                      onChange={(e) => updateFormField('zoneId', e.target.value)}
                    >
                      <option value="">Select a zone</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>{z.name}</option>
                      ))}
                    </select>
                    {fieldErrors.zoneId && (
                      <span id={`${zoneFieldId}-err`} className="field-error" role="alert">
                        {fieldErrors.zoneId}
                      </span>
                    )}
                  </div>
                  {formErr && <p className="msg-err auth-err" role="alert">{formErr}</p>}
                  <div className="modal-actions">
                    <button type="button" className="btn-ghost" onClick={closeAddUser} disabled={submittingUser}>
                      Cancel
                    </button>
                    <button type="submit" className="btn-primary" disabled={submittingUser}>
                      {submittingUser ? 'Adding user…' : 'Create User'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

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
