import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, money, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';

export default function Ledger() {
  const { actor, actorId, refreshSession, zoneName } = useSession();
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [revId, setRevId] = useState(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.ledger({ limit: 50, offset: 0 }, actorId);
      setEntries(toList(res));
      setSummary(res?.summary || null);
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
    if (!reason.trim()) return setErr('Provide a reversal audit reason.');
    try {
      setErr('');
      await api.reverseLedger(revId, reason.trim(), actorId);
      setNote(`Append-only reversal posted for entry #${revId}.`);
      setRevId(null);
      setReason('');
      await Promise.all([load(), refreshSession()]);
    } catch (e2) {
      setErr(e2.message);
    }
  };

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Append-Only Immutable Audit Trail</span>
          <BlurText text="Every trade, on the line" />
        </div>
      </div>

      {summary && (
        <div className="bento-kpis">
          <SpotlightCard spotlightColor="rgba(56, 189, 248, 0.16)">
            <span className="kpi-label">Energy Bought</span>
            <div className="kpi-val cyan"><CountUp value={num(summary.boughtKwh ?? summary.totalBoughtKwh)} decimals={2} suffix=" kWh" /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.18)">
            <span className="kpi-label">Energy Sold</span>
            <div className="kpi-val emerald"><CountUp value={num(summary.soldKwh ?? summary.totalSoldKwh)} decimals={2} suffix=" kWh" /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(244, 63, 94, 0.16)">
            <span className="kpi-label">Credits Spent</span>
            <div className="kpi-val"><CountUp value={num(summary.spentCredits ?? summary.totalSpent)} decimals={2} prefix="৳" /></div>
          </SpotlightCard>
          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.18)">
            <span className="kpi-label">Credits Earned</span>
            <div className="kpi-val amber"><CountUp value={num(summary.earnedCredits ?? summary.totalEarned)} decimals={2} prefix="৳" /></div>
          </SpotlightCard>
        </div>
      )}

      {err && <p className="msg-err" role="alert">{err}</p>}
      {note && <p className="msg-ok" role="status">{note}</p>}
      {!entries.length && <p className="muted-cell">No ledger entries visible for this participant yet.</p>}

      <ol className="wire-timeline">
        {entries.map((t, i) => {
          const entryId = t.entryId ?? t.id;
          const type = t.entryType ?? t.entry_type;
          const st = t.effectiveStatus ?? t.effective_status ?? t.status ?? 'completed';
          const isRev = type === 'REVERSAL';
          const canRev = actor?.role === 'operator' && type === 'P2P_TRADE' && st === 'completed';
          const unitPrice = t.pricePerKwh ?? t.unitPrice ?? t.unit_price;
          const totalAmount = t.totalCredits ?? t.totalAmount ?? t.total_amount;
          const zoneLabel = t.zoneName ?? t.zone_name ?? zoneName(t.zoneId ?? t.zone_id);

          return (
            <motion.li
              key={entryId}
              className={`wire-item ${isRev ? 'rev' : ''}`}
              initial={{ opacity: 0, x: -24 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.05 }}
            >
              <SpotlightCard
                className="wire-card"
                spotlightColor={isRev ? 'rgba(244, 63, 94, 0.16)' : 'rgba(16, 185, 129, 0.16)'}
              >
                <div className="wire-top">
                  <span className={`badge ${isRev ? 'err' : 'ok'}`}>{type}</span>
                  <span className="mono muted-text">Entry #{entryId} · {st}</span>
                </div>
                <h3>
                  {t.sellerName ?? t.seller_name ?? `#${t.sellerId ?? t.seller_id}`} →{' '}
                  {t.buyerName ?? t.buyer_name ?? `#${t.buyerId ?? t.buyer_id}`}
                </h3>
                <p className="wire-meta">
                  <span>{zoneLabel}</span>
                  <span className="mono">{num(t.quantityKwh ?? t.quantity_kwh).toFixed(2)} kWh × {money(unitPrice)}</span>
                  <strong className="amber">{money(totalAmount)}</strong>
                </p>
                <small className="mono muted-text">
                  {String(t.createdAt ?? t.created_at).slice(0, 19).replace('T', ' ')} UTC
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
                    <label>
                      Audit Reason
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Metering correction..."
                        required
                      />
                    </label>
                    <button type="submit" className="btn-danger">Confirm Reversal</button>
                    <button type="button" className="btn-ghost" onClick={() => setRevId(null)}>Cancel</button>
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
