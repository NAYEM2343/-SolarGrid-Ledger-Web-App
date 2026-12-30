import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, credits, formatUtcDateTime, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import { CloseIcon, ShieldCheckIcon } from '../../components/common/AppIcons.jsx';
import Pager from '../../components/common/Pager.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

const PAGE_SIZE = 20;

export default function AdminLedgerPage() {
  const { actorId, participants, refreshSession, zoneName } = useSession();
  const resolveZone = (t) => {
    if (t.zoneName ?? t.zone_name) return t.zoneName ?? t.zone_name;
    const zId = t.zoneId ?? t.zone_id;
    if (zId != null) return zoneName(zId);
    const seller = participants.find((p) => Number(p.id) === Number(t.sellerId ?? t.seller_id));
    return seller?.zone?.name ?? (seller?.zoneId != null ? zoneName(seller.zoneId) : '—');
  };
  const [entries, setEntries] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [revTarget, setRevTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [revErr, setRevErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!revTarget) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) setRevTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revTarget, busy]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.ledger(
        { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
        actorId,
        { includeMeta: true },
      );
      const payload = res?.data ?? res;
      setEntries(toList(payload));
      setTotal(Number(res?.meta?.total ?? toList(payload).length));
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, page]);

  useEffect(() => {
    load();
  }, [load]);

  const submitReverse = async (e) => {
    e.preventDefault();
    if (!revTarget || busy) return;
    if (!reason.trim()) return setRevErr('Provide a non-empty audit reason for the reversal.');
    setBusy(true);
    setRevErr('');
    setErr('');
    setNote('');
    try {
      const targetId = revTarget.entryId ?? revTarget.id;
      await api.reverseLedger(targetId, reason.trim(), actorId);
      setNote(`Append-only REVERSAL entry posted for trade #${targetId}. Original row remains intact.`);
      setRevTarget(null);
      setReason('');
      await Promise.all([load(), refreshSession()]);
    } catch (e2) {
      setRevErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const shown = entries.filter((t) => {
    if (filter === 'ALL') return true;
    return (t.entryType ?? t.entry_type) === filter;
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="System audit ledger" />
          <div className="header-meta-row">
            <span className="badge ok">
              <ShieldCheckIcon size={13} />
              Append-Only
            </span>
            <span className="header-meta-text">
              {total} total entries · Original rows are immutable; reversals append linked REVERSAL records. Type filter applies to the current page.
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="admin-ledger-filter"
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'ALL', label: 'All Types' },
            { value: 'P2P_TRADE', label: 'P2P_TRADE' },
            { value: 'REVERSAL', label: 'REVERSAL' },
          ]}
        />
      </header>

      <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        {loading ? (
          <div className="loading-bar">Loading system ledger…</div>
        ) : !shown.length ? (
          <div className="empty-state">
            <strong>No ledger entries match this filter</strong>
            <span>Switch filter tabs or wait for peer-to-peer trades to commit.</span>
          </div>
        ) : (
          <>
            <p className="table-scroll-hint">Showing compact cards for mobile.</p>
            <div className="table-scroll ledger-desktop-table">
              <table>
                <caption className="sr-only">System-wide immutable energy ledger</caption>
                <thead>
                  <tr>
                    <th scope="col">Ledger ID</th>
                    <th scope="col">Type</th>
                    <th scope="col">Buyer</th>
                    <th scope="col">Seller</th>
                    <th scope="col">Zone</th>
                    <th scope="col" className="num">Quantity</th>
                    <th scope="col" className="num">Amount</th>
                    <th scope="col">Date (Dhaka time)</th>
                    <th scope="col">Status</th>
                    <th scope="col">Reversal Ref</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => {
                    const entryId = t.entryId ?? t.id;
                    const type = t.entryType ?? t.entry_type;
                    const st = t.effectiveStatus ?? t.status ?? 'completed';
                    const isRev = type === 'REVERSAL';
                    const canRev = type === 'P2P_TRADE' && st === 'completed';

                    return (
                      <tr key={entryId}>
                        <td className="mono">#{entryId}</td>
                        <td>
                          <span className={`badge ${isRev ? 'err' : 'info'}`}>{type}</span>
                        </td>
                        <td>{t.buyerName ?? `#${t.buyerId}`}</td>
                        <td>{t.sellerName ?? `#${t.sellerId}`}</td>
                        <td className="muted-text">{resolveZone(t)}</td>
                        <td className="mono num">{num(t.quantityKwh).toFixed(3)} kWh</td>
                        <td className="mono num amber">{credits(t.totalCredits ?? t.totalAmount)}</td>
                        <td className="mono">{formatUtcDateTime(t.createdAt)}</td>
                        <td>
                          <span className={`badge ${isRev ? 'err' : st === 'reversed' ? 'warn' : 'ok'}`}>
                            {st}
                          </span>
                        </td>
                        <td className="mono">{t.reversesLedgerId ? `#${t.reversesLedgerId}` : '—'}</td>
                        <td className="muted-text">{t.reason || '—'}</td>
                        <td>
                          {canRev ? (
                            <button
                              type="button"
                              className="btn-danger sm"
                              onClick={() => {
                                setRevTarget(t);
                                setReason('');
                                setErr('');
                              }}
                            >
                              Reverse
                            </button>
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

            <div className="ledger-mobile-list" aria-label="System ledger cards">
              {shown.map((t) => {
                const entryId = t.entryId ?? t.id;
                const type = t.entryType ?? t.entry_type;
                const st = t.effectiveStatus ?? t.status ?? 'completed';
                const isRev = type === 'REVERSAL';
                const canRev = type === 'P2P_TRADE' && st === 'completed';
                return (
                  <article key={entryId} className={`ledger-mobile-card ${isRev ? 'is-reversal' : ''}`}>
                    <div className="ledger-mobile-card__top">
                      <span className="badge info">{type} #{entryId}</span>
                      <span className={`badge ${isRev ? 'err' : st === 'reversed' ? 'warn' : 'ok'}`}>{st}</span>
                    </div>
                    <div className="ledger-mobile-card__pair">
                      {t.sellerName ?? `#${t.sellerId}`} → {t.buyerName ?? `#${t.buyerId}`}
                    </div>
                    <div className="ledger-mobile-card__grid mono">
                      <div>Qty<strong>{num(t.quantityKwh).toFixed(3)} kWh</strong></div>
                      <div>Amount<strong>{credits(t.totalCredits ?? t.totalAmount)}</strong></div>
                      <div>Zone<strong>{resolveZone(t)}</strong></div>
                      <div>Reverses<strong>{t.reversesLedgerId ? `#${t.reversesLedgerId}` : '—'}</strong></div>
                    </div>
                    <p className="small-note">{formatUtcDateTime(t.createdAt)}{t.reason ? ` · ${t.reason}` : ''}</p>
                    {canRev && (
                      <button
                        type="button"
                        className="btn-danger sm"
                        onClick={() => {
                          setRevTarget(t);
                          setReason('');
                          setErr('');
                        }}
                      >
                        Post Append-Only Reversal
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}

        <Pager
          page={page}
          totalPages={totalPages}
          total={total}
          label="entries"
          onPageChange={setPage}
        />
      </SpotlightCard>

      {/* Append-Only Reversal Dialog */}
      <AnimatePresence>
        {revTarget && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy) setRevTarget(null);
            }}
          >
            <motion.form
              role="dialog"
              aria-modal="true"
              aria-labelledby="reversal-modal-title"
              className="modal-card is-danger"
              onSubmit={submitReverse}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
            >
              <div className="modal-head">
                <h3 id="reversal-modal-title">Post Append-Only Reversal</h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close reversal dialog"
                  disabled={busy}
                  onClick={() => setRevTarget(null)}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
              <p className="modal-desc">
                Original trade #{revTarget.entryId ?? revTarget.id} will stay permanently in the ledger. A new{' '}
                <strong>REVERSAL</strong> row will refund the buyer and debit the seller atomically.
              </p>
              <dl className="modal-details">
                <div className="modal-detail-row">
                  <dt>Seller → Buyer</dt>
                  <dd>{revTarget.sellerName ?? `#${revTarget.sellerId}`} → {revTarget.buyerName ?? `#${revTarget.buyerId}`}</dd>
                </div>
                <div className="modal-detail-row">
                  <dt>Refund Amount</dt>
                  <dd className="mono">{credits(revTarget.totalCredits ?? revTarget.totalAmount)}</dd>
                </div>
                <div className="modal-detail-row">
                  <dt>Quantity</dt>
                  <dd className="mono">{num(revTarget.quantityKwh).toFixed(3)} kWh</dd>
                </div>
              </dl>
              <label>
                Audit Reason (required, max 255 chars)
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Meter dispute verified by operator"
                  maxLength={255}
                  required
                />
              </label>
              {revErr && <p className="msg-err" role="alert" style={{ margin: 0 }}>{revErr}</p>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setRevTarget(null)} disabled={busy}>
                  Cancel
                </button>
                <button type="submit" className="btn-danger solid" disabled={busy}>
                  {busy ? 'Posting…' : 'Confirm Reversal'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
