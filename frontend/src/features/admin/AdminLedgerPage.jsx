import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, money, num, toList } from '../../services/liveApi.js';
import { useSession } from '../../services/session.jsx';
import BlurText from '../../components/motion/BlurText.jsx';
import MagneticTabs from '../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../components/motion/SpotlightCard.jsx';

export default function AdminLedgerPage() {
  const { actorId, refreshSession, zoneName } = useSession();
  const [entries, setEntries] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [revId, setRevId] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.ledger({ limit: 100, offset: 0 }, actorId);
      setEntries(toList(res));
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const submitReverse = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return setErr('Provide an audit reason for the reversal.');
    setBusy(true);
    setErr('');
    setNote('');
    try {
      await api.reverseLedger(revId, reason.trim(), actorId);
      setNote(`Append-only REVERSAL entry posted for trade #${revId}.`);
      setRevId(null);
      setReason('');
      await Promise.all([load(), refreshSession()]);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const shown = entries.filter((t) => {
    if (filter === 'ALL') return true;
    return (t.entryType ?? t.entry_type) === filter;
  });

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">System-Wide Immutable Audit Trail</span>
          <BlurText text="Audit ledger monitor" />
        </div>
        <MagneticTabs
          layoutId="admin-ledger-filter"
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'ALL', label: 'All' },
            { value: 'P2P_TRADE', label: 'P2P_TRADE' },
            { value: 'REVERSAL', label: 'REVERSAL' },
          ]}
        />
      </div>

      {err && <p className="msg-err" role="alert">{err}</p>}
      {note && <p className="msg-ok" role="status">{note}</p>}
      {!shown.length && (
        <SpotlightCard className="section-card">
          <p className="muted-cell">No ledger entries match this filter.</p>
        </SpotlightCard>
      )}

      <ol className="wire-timeline">
        {shown.map((t, i) => {
          const entryId = t.entryId ?? t.id;
          const type = t.entryType ?? t.entry_type;
          const st = t.effectiveStatus ?? t.status ?? 'completed';
          const isRev = type === 'REVERSAL';
          const canRev = type === 'P2P_TRADE' && st === 'completed';

          return (
            <motion.li
              key={entryId}
              className={`wire-item ${isRev ? 'rev' : ''}`}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, delay: Math.min(i, 10) * 0.03 }}
            >
              <SpotlightCard
                className="wire-card"
                spotlightColor={isRev ? 'rgba(244, 63, 94, 0.16)' : 'rgba(16, 185, 129, 0.16)'}
              >
                <div className="wire-top">
                  <span className={`badge ${isRev ? 'err' : st === 'reversed' ? 'warn' : 'ok'}`}>
                    {type} {st === 'reversed' ? '(reversed)' : ''}
                  </span>
                  <span className="mono muted-text">Entry #{entryId} · {st}</span>
                </div>
                <h3>
                  {t.sellerName ?? `#${t.sellerId}`} → {t.buyerName ?? `#${t.buyerId}`}
                </h3>
                <p className="wire-meta">
                  <span>{t.zoneName ?? zoneName(t.zoneId)}</span>
                  <span className="mono">
                    {num(t.quantityKwh).toFixed(2)} kWh × {money(t.pricePerKwh ?? t.unitPrice)}
                  </span>
                  <strong className="amber">{money(t.totalCredits ?? t.totalAmount)}</strong>
                </p>
                <small className="mono muted-text">
                  {String(t.createdAt).slice(0, 19).replace('T', ' ')} UTC
                  {t.reversesLedgerId ? ` · Reverses #${t.reversesLedgerId}` : ''}
                  {t.reason ? ` · Reason: ${t.reason}` : ''}
                </small>

                {canRev && revId !== entryId && (
                  <div className="wire-actions">
                    <button
                      type="button"
                      className="btn-danger sm"
                      onClick={() => {
                        setRevId(entryId);
                        setReason('');
                      }}
                    >
                      Post Append-Only Reversal
                    </button>
                  </div>
                )}

                {revId === entryId && (
                  <form className="filter-row wire-form" onSubmit={submitReverse}>
                    <label className="grow-label">
                      Audit Reason (required)
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Meter dispute verified by operator"
                        maxLength={255}
                        required
                      />
                    </label>
                    <button type="submit" className="btn-danger" disabled={busy}>
                      {busy ? 'Posting…' : 'Confirm Reversal'}
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setRevId(null)}>
                      Cancel
                    </button>
                  </form>
                )}
              </SpotlightCard>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
