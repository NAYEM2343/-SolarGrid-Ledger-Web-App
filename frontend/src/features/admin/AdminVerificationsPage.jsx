import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { BatteryIcon, CheckIcon, RefreshIcon, TrashIcon } from '../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Pager from '../../components/common/Pager.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const PAGE_SIZE = 20;

export default function AdminVerificationsPage() {
  const { actorId, zones, zoneName } = useSession();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [zoneId, setZoneId] = useState('');
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [confirmReject, setConfirmReject] = useState(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [simRunning, setSimRunning] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const loadSimStatus = useCallback(async () => {
    if (typeof api.simulatorStatus !== 'function') return;
    try {
      const st = await api.simulatorStatus(actorId);
      setSimRunning(Boolean(st?.running));
    } catch {
      setSimRunning(false);
    }
  }, [actorId]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.readings(
        { status: 'unverified', zoneId, page, limit: PAGE_SIZE },
        { includeMeta: true },
      );
      setRows(toList(res?.data ?? res));
      setMeta({
        page: Number(res?.meta?.page ?? page),
        totalPages: Number(res?.meta?.totalPages ?? 1),
        total: Number(res?.meta?.total ?? 0),
      });
      setErr('');
    } catch (e) {
      if (!silent) setErr(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [zoneId, page]);

  useEffect(() => {
    load();
    loadSimStatus();
  }, [load, loadSimStatus]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(() => {
      load({ silent: true });
      loadSimStatus();
    }, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, load, loadSimStatus]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = needle
      ? rows.filter((r) => String(r.participantName ?? `#${r.participantId}`).toLowerCase().includes(needle))
      : [...rows];
    list.sort((a, b) => {
      const ta = String(a.recordedAt ?? '');
      const tb = String(b.recordedAt ?? '');
      return sortDir === 'desc' ? tb.localeCompare(ta) : ta.localeCompare(tb);
    });
    return list;
  }, [rows, search, sortDir]);

  const approve = async (id) => {
    setBusyId(id);
    setErr('');
    setNote('');
    try {
      await api.verifyReading(id, actorId);
      setNote(`Reading #${id} verified and included in sellable surplus calculations.`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const executeReject = async () => {
    if (!confirmReject) return;
    const id = confirmReject.id;
    setBusyId(id);
    setErr('');
    setNote('');
    try {
      await api.deleteReading(id, actorId);
      setNote(`Unverified reading #${id} rejected and deleted.`);
      setConfirmReject(null);
      await load();
    } catch (e) {
      setErr(e.message);
      setConfirmReject(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="Meter verification queue" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Review pending resident telemetry before it unlocks marketplace surplus.
            </span>
          </div>
        </div>
        <div className="header-meta-row" style={{ marginTop: 0 }}>
          {simRunning && (
            <span className="live-pill is-running">
              <span className="live-dot" aria-hidden="true" />
              Live Meter Feed
            </span>
          )}
          <span className={`badge ${meta.total > 0 ? 'warn' : 'ok'}`}>
            {meta.total} Pending Review
          </span>
        </div>
      </header>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="filter-grid">
          <label>
            Search Participant (this page)
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name…"
            />
          </label>
          <label>
            Zone
            <select
              value={zoneId}
              onChange={(e) => {
                setZoneId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
          <label>
            Submission Date
            <select value={sortDir} onChange={(e) => setSortDir(e.target.value)}>
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </label>
          <label className="sim-check">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span>Auto-refresh (5s)</span>
          </label>
          <button
            type="button"
            className="btn-ghost btn-with-icon"
            onClick={() => {
              load();
              loadSimStatus();
            }}
            disabled={loading}
          >
            <RefreshIcon size={14} />
            <span>Refresh Queue</span>
          </button>
        </div>

        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        <p className="table-scroll-hint">Swipe horizontally to view all columns.</p>
        <div className="table-scroll">
          <table className="verify-table">
            <caption className="sr-only">Pending unverified meter readings</caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Recorded (Dhaka time)</th>
                <th scope="col">Participant</th>
                <th scope="col">Zone</th>
                <th scope="col" className="num">Gen (kWh)</th>
                <th scope="col" className="num">Used (kWh)</th>
                <th scope="col" className="num">Net (kWh)</th>
                <th scope="col" className="num">Battery</th>
                <th scope="col">Status</th>
                <th scope="col">Operator Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="10" className="loading-bar">Loading unverified queue…</td></tr>
              )}
              {!loading &&
                filtered.map((r) => {
                  const gen = num(r.generatedKwh);
                  const use = num(r.consumedKwh);
                  const net = gen - use;
                  return (
                    <tr key={r.id}>
                      <td className="mono">#{r.id}</td>
                      <td className="mono">{formatUtcDateTime(r.recordedAt ?? r.recorded_at)}</td>
                      <td><strong>{r.participantName ?? `#${r.participantId}`}</strong></td>
                      <td>{r.zoneName ?? zoneName(r.zoneId)}</td>
                      <td className="mono num">{gen.toFixed(3)}</td>
                      <td className="mono num">{use.toFixed(3)}</td>
                      <td className={`mono num ${net >= 0 ? 'emerald' : 'rose'}`}>
                        {net >= 0 ? '+' : ''}{net.toFixed(3)}
                      </td>
                      <td className="mono num">
                        {r.batteryStateOfChargePct != null ? (
                          <span className="btn-with-icon" style={{ justifyContent: 'flex-end' }}>
                            <BatteryIcon size={13} />
                            {Number(r.batteryStateOfChargePct).toFixed(1)}%
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        <span className="badge warn">{r.verificationStatus ?? 'unverified'}</span>
                      </td>
                      <td className="actions-cell">
                        <button
                          type="button"
                          className="btn-primary sm btn-with-icon"
                          disabled={busyId === r.id}
                          onClick={() => approve(r.id)}
                        >
                          <CheckIcon size={13} />
                          <span>{busyId === r.id ? 'Working…' : 'Approve & Verify'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-danger sm btn-with-icon"
                          disabled={busyId === r.id}
                          onClick={() => setConfirmReject(r)}
                        >
                          <TrashIcon size={13} />
                          <span>Reject</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              {!loading && !err && !filtered.length && (
                <tr>
                  <td colSpan="10">
                    <div className="empty-state">
                      <strong>{meta.total === 0 ? 'Queue is clear' : 'No matching readings on this page'}</strong>
                      <span>
                        {meta.total === 0
                          ? 'Every meter reading in this scope is verified.'
                          : 'Clear your participant search filter to see all pending rows.'}
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager
          page={meta.page}
          totalPages={meta.totalPages}
          total={meta.total}
          label="pending readings"
          onPageChange={setPage}
        />
      </SpotlightCard>

      <ConfirmDialog
        open={Boolean(confirmReject)}
        tone="danger"
        title="Reject and delete reading?"
        description="This permanently deletes the unverified meter reading. Verified readings cannot be deleted."
        details={
          confirmReject
            ? [
                ['Reading ID', `#${confirmReject.id}`],
                ['Participant', confirmReject.participantName ?? `#${confirmReject.participantId}`],
                ['Recorded', formatUtcDateTime(confirmReject.recordedAt)],
                ['Gen / Used', `${num(confirmReject.generatedKwh).toFixed(3)} / ${num(confirmReject.consumedKwh).toFixed(3)} kWh`],
              ]
            : []
        }
        confirmLabel="Reject & Delete"
        busy={busyId !== null}
        onCancel={() => setConfirmReject(null)}
        onConfirm={executeReject}
      />
    </div>
  );
}
