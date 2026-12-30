import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, credits, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { CloseIcon, ScaleIcon } from '../../components/common/AppIcons.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const STATUS_TONE = {
  open: 'warn',
  under_review: 'info',
  resolved_reversed: 'ok',
  dismissed: 'muted',
};

const STATUS_LABEL = {
  open: 'Open',
  under_review: 'Under Review',
  resolved_reversed: 'Resolved (Reversed)',
  dismissed: 'Dismissed',
};

export default function AdminDisputesPage() {
  const { actorId, zones, refreshSession } = useSession();
  const [rows, setRows] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const [target, setTarget] = useState(null); // { dispute, action: 'dismiss' | 'reverse' }
  const [resolutionNote, setResolutionNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) setTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, busy]);

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const res = await api.disputes(
        {
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(zoneId ? { zoneId } : {}),
        },
        actorId,
      );
      setRows(toList(res));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, statusFilter, zoneId]);

  useEffect(() => {
    load();
  }, [load]);

  const submitResolution = async (e) => {
    e.preventDefault();
    if (!target || busy) return;
    if (!resolutionNote.trim()) return setErr('Provide a resolution note.');
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const res = await api.resolveDispute(
        target.dispute.id,
        { action: target.action, resolutionNote: resolutionNote.trim() },
        actorId,
      );
      setNote(
        target.action === 'reverse'
          ? `Dispute #${target.dispute.id} resolved — linked REVERSAL #${res?.reversalLedgerId} and wallet refund/clawback entries appended.`
          : `Dispute #${target.dispute.id} dismissed.`,
      );
      setTarget(null);
      setResolutionNote('');
      await Promise.all([load(), refreshSession()]);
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
          <BlurText text="Trade dispute resolution" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              Review resident disputes and post atomic append-only reversals when justified.
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="admin-dispute-filter"
          value={statusFilter}
          onChange={setStatusFilter}
          items={[
            { value: '', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'under_review', label: 'Under Review' },
            { value: 'resolved_reversed', label: 'Reversed' },
            { value: 'dismissed', label: 'Dismissed' },
          ]}
        />
      </header>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        <div className="section-head">
          <h2 className="btn-with-icon"><ScaleIcon size={17} /> <span>Dispute Queue</span></h2>
          <div className="filter-row">
            <select aria-label="Filter disputes by zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </div>
        </div>

        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        {loading ? (
          <div className="loading-bar">Loading dispute queue…</div>
        ) : !rows.length ? (
          <div className="empty-state">
            <strong>No disputes match this filter</strong>
            <span>Switch tabs or clear the zone filter to inspect resolved history.</span>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Operator trade dispute queue</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Ledger Ref</th>
                  <th scope="col">Raised By</th>
                  <th scope="col">Seller → Buyer</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col">Raised (Dhaka time)</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const isOpen = d.status === 'open' || d.status === 'under_review';
                  return (
                    <tr key={d.id}>
                      <td className="mono">#{d.id}</td>
                      <td className="mono">#{d.ledgerId}</td>
                      <td>{d.raisedByName}</td>
                      <td>
                        {d.sellerName ?? '—'} → {d.buyerName ?? '—'}
                        {d.zoneName && <div className="field-hint">{d.zoneName}</div>}
                      </td>
                      <td className="mono num amber nowrap">
                        {d.totalCredits != null ? credits(d.totalCredits) : '—'}
                        {d.quantityKwh != null && (
                          <div className="field-hint nowrap">{num(d.quantityKwh).toFixed(3)} kWh</div>
                        )}
                      </td>
                      <td>
                        {d.reason}
                        {d.resolutionNote && (
                          <div className="field-hint">Resolution: {d.resolutionNote}</div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${STATUS_TONE[d.status] ?? 'muted'}`}>{STATUS_LABEL[d.status] ?? d.status}</span>
                        {d.reversalLedgerId && (
                          <div className="field-hint mono">Rev #{d.reversalLedgerId}</div>
                        )}
                      </td>
                      <td className="mono nowrap">{formatUtcDateTime(d.createdAt)}</td>
                      <td className="actions-cell">
                        {isOpen ? (
                          <>
                            <button
                              type="button"
                              className="btn-danger sm"
                              onClick={() => {
                                setTarget({ dispute: d, action: 'reverse' });
                                setResolutionNote('');
                                setErr('');
                              }}
                            >
                              Approve &amp; Reverse Trade
                            </button>
                            <button
                              type="button"
                              className="btn-ghost sm"
                              onClick={() => {
                                setTarget({ dispute: d, action: 'dismiss' });
                                setResolutionNote('');
                                setErr('');
                              }}
                            >
                              Dismiss
                            </button>
                          </>
                        ) : (
                          <span className="muted-text mono">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SpotlightCard>

      <AnimatePresence>
        {target && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form
              role="dialog"
              aria-modal="true"
              className={`modal-card ${target.action === 'reverse' ? 'is-danger' : ''}`}
              onSubmit={submitResolution}
            >
              <div className="modal-head">
                <h3>
                  {target.action === 'reverse'
                    ? `Approve Dispute #${target.dispute.id} & Reverse Trade`
                    : `Dismiss Dispute #${target.dispute.id}`}
                </h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close modal"
                  onClick={() => setTarget(null)}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
              <p className="modal-desc">
                {target.action === 'reverse'
                  ? 'Approving appends a linked REVERSAL entry in energy_ledger plus atomic REVERSAL_REFUND (buyer) and REVERSAL_CLAWBACK (seller) wallet_transactions rows.'
                  : 'Dismissing closes the dispute while leaving the settled trade and wallet balances unchanged.'}
              </p>
              {err && <p className="msg-err" role="alert">{err}</p>}
              <dl className="modal-details">
                <div className="modal-detail-row">
                  <dt>Ledger Trade</dt>
                  <dd className="mono">#{target.dispute.ledgerId}</dd>
                </div>
                <div className="modal-detail-row">
                  <dt>Parties</dt>
                  <dd>{target.dispute.sellerName} → {target.dispute.buyerName}</dd>
                </div>
                <div className="modal-detail-row">
                  <dt>Amount</dt>
                  <dd className="mono">{credits(target.dispute.totalCredits)}</dd>
                </div>
              </dl>
              <label>
                Resolution Note (required, max 255 chars)
                <textarea
                  rows={3}
                  maxLength={255}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Document the operator finding…"
                  required
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setTarget(null)}>Cancel</button>
                <button
                  type="submit"
                  className={target.action === 'reverse' ? 'btn-danger solid' : 'btn-primary'}
                  disabled={busy}
                >
                  {busy
                    ? 'Processing…'
                    : target.action === 'reverse'
                      ? 'Confirm Reverse Trade'
                      : 'Confirm Dismiss'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
