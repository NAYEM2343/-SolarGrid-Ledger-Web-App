import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, credits, formatUtcDateTime, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import { ActivityIcon, CloseIcon, ScaleIcon, ShieldCheckIcon, SunIcon, WalletIcon } from '../../../components/common/AppIcons.jsx';
import Pager from '../../../components/common/Pager.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';

const PAGE_SIZE = 20;

export default function Ledger() {
  const { actorId, participants, zoneName } = useSession();
  const resolveZone = (t) => {
    if (t.zoneName ?? t.zone_name) return t.zoneName ?? t.zone_name;
    const zId = t.zoneId ?? t.zone_id;
    if (zId != null) return zoneName(zId);
    const seller = participants.find((p) => Number(p.id) === Number(t.sellerId ?? t.seller_id));
    return seller?.zone?.name ?? (seller?.zoneId != null ? zoneName(seller.zoneId) : '—');
  };
  const [tab, setTab] = useState('ledger');
  const [entries, setEntries] = useState([]);
  const [walletTxs, setWalletTxs] = useState([]);
  const [activityRows, setActivityRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  // Raise dispute modal state
  const [disputeTarget, setDisputeTarget] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeErr, setDisputeErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const offset = (page - 1) * PAGE_SIZE;
      if (tab === 'ledger') {
        const res = await api.ledger({ limit: PAGE_SIZE, offset }, actorId, { includeMeta: true });
        const payload = res?.data ?? res;
        setEntries(toList(payload));
        setSummary(payload?.summary || null);
        setTotal(Number(res?.meta?.total ?? toList(payload).length));
      } else if (tab === 'wallet' && typeof api.walletTransactions === 'function') {
        const res = await api.walletTransactions({ limit: PAGE_SIZE, offset }, actorId, { includeMeta: true });
        setWalletTxs(toList(res?.data ?? res));
        setTotal(Number(res?.meta?.total ?? toList(res?.data ?? res).length));
      } else if (tab === 'activity' && typeof api.walletActivity === 'function') {
        const res = await api.walletActivity({ limit: PAGE_SIZE, offset }, actorId, { includeMeta: true });
        setActivityRows(toList(res?.data ?? res));
        setTotal(Number(res?.meta?.total ?? toList(res?.data ?? res).length));
      }
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, page, tab]);

  useEffect(() => {
    load();
  }, [load]);

  const submitDispute = async (e) => {
    e.preventDefault();
    if (!disputeTarget || disputeBusy) return;
    if (!disputeReason.trim()) return setDisputeErr('Provide a non-empty reason for the dispute.');
    setDisputeBusy(true);
    setDisputeErr('');
    setErr('');
    setNote('');
    try {
      const entryId = disputeTarget.entryId ?? disputeTarget.id;
      await api.createDispute({ ledgerId: String(entryId), reason: disputeReason.trim() }, actorId);
      setNote(`Dispute opened for Ledger #${entryId}. Track its review under Disputes.`);
      setDisputeTarget(null);
      setDisputeReason('');
    } catch (e2) {
      setDisputeErr(e2.message);
    } finally {
      setDisputeBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page-stack">
      <header className="hero-head">
        <div>
          <BlurText text="My wallet & ledger" />
          <div className="header-meta-row">
            <span className="badge ok">
              <ShieldCheckIcon size={13} />
              Append-Only · Immutable
            </span>
            <span className="header-meta-text">
              Records cannot be edited or deleted. Corrections post as linked REVERSAL entries.
            </span>
          </div>
        </div>
        <MagneticTabs
          layoutId="user-wallet-tabs"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setPage(1);
          }}
          items={[
            { value: 'ledger', label: 'Energy Ledger' },
            { value: 'wallet', label: 'Wallet Statement' },
            { value: 'activity', label: 'Unified Activity' },
          ]}
        />
      </header>

      {summary && (
        <section className="bento-kpis" aria-label="Personal trading summary">
          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--cyan) 14%, transparent)">
            <div className="kpi-head">
              <span className="kpi-label">Energy Bought</span>
              <span className="kpi-icon is-cyan"><ActivityIcon size={16} /></span>
            </div>
            <div className="kpi-val cyan">
              <CountUp value={num(summary.boughtKwh ?? summary.totalBoughtKwh)} decimals={3} suffix=" kWh" />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--emerald) 14%, transparent)">
            <div className="kpi-head">
              <span className="kpi-label">Energy Sold</span>
              <span className="kpi-icon is-emerald"><SunIcon size={16} /></span>
            </div>
            <div className="kpi-val emerald">
              <CountUp value={num(summary.soldKwh ?? summary.totalSoldKwh)} decimals={3} suffix=" kWh" />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--rose) 14%, transparent)">
            <div className="kpi-head">
              <span className="kpi-label">Credits Spent</span>
              <span className="kpi-icon is-rose"><WalletIcon size={16} /></span>
            </div>
            <div className="kpi-val">
              <CountUp value={num(summary.spentCredits ?? summary.totalSpent)} format={credits} />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="color-mix(in srgb, var(--amber) 14%, transparent)">
            <div className="kpi-head">
              <span className="kpi-label">Credits Earned</span>
              <span className="kpi-icon is-amber"><WalletIcon size={16} /></span>
            </div>
            <div className="kpi-val amber">
              <CountUp value={num(summary.earnedCredits ?? summary.totalEarned)} format={credits} />
            </div>
          </SpotlightCard>
        </section>
      )}

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2>
              {tab === 'ledger'
                ? 'Transaction History'
                : tab === 'wallet'
                  ? 'Wallet Statement (wallet_transactions)'
                  : 'Unified Activity (energy_ledger ∪ wallet_transactions)'}
            </h2>
            <p>
              {total} {tab === 'ledger' ? 'ledger entries' : tab === 'wallet' ? 'wallet transactions' : 'combined events'} linked to your account.
            </p>
          </div>
        </div>

        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}

        {tab === 'wallet' ? (
          loading ? (
            <div className="loading-bar">Loading wallet statement…</div>
          ) : !walletTxs.length ? (
            <div className="empty-state"><strong>No wallet transactions found</strong></div>
          ) : (
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Personal wallet statement</caption>
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="num">Amount</th>
                    <th scope="col" className="num">Balance After</th>
                    <th scope="col">Description</th>
                    <th scope="col">Date (Dhaka time)</th>
                  </tr>
                </thead>
                <tbody>
                  {walletTxs.map((w) => {
                    const isCredit = w.direction === 'credit';
                    return (
                      <tr key={w.id}>
                        <td className="mono">#{w.id}</td>
                        <td><span className={`badge ${isCredit ? 'ok' : 'warn'}`}>{w.txType}</span></td>
                        <td className={`mono num ${isCredit ? 'emerald' : 'rose'}`}>
                          {isCredit ? '+' : '-'}{credits(w.amountSc)}
                        </td>
                        <td className="mono num amber">{credits(w.balanceAfterSc)}</td>
                        <td className="muted-text">{w.description}</td>
                        <td className="mono">{formatUtcDateTime(w.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'activity' ? (
          loading ? (
            <div className="loading-bar">Loading unified activity feed…</div>
          ) : !activityRows.length ? (
            <div className="empty-state"><strong>No activity recorded yet</strong></div>
          ) : (
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Unified ledger and wallet activity</caption>
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Event</th>
                    <th scope="col">Ref</th>
                    <th scope="col" className="num">Amount</th>
                    <th scope="col">Summary</th>
                    <th scope="col">Date (Dhaka time)</th>
                  </tr>
                </thead>
                <tbody>
                  {activityRows.map((a) => (
                    <tr key={a.activityId}>
                      <td><span className={`badge ${a.source === 'energy_ledger' ? 'info' : 'muted'}`}>{a.source}</span></td>
                      <td className="mono">{a.eventType}</td>
                      <td className="mono">{a.referenceId}</td>
                      <td className={`mono num ${num(a.amountSc) >= 0 ? 'emerald' : 'rose'}`}>
                        {num(a.amountSc) >= 0 ? '+' : ''}{credits(a.amountSc)}
                      </td>
                      <td className="muted-text">{a.summary}</td>
                      <td className="mono">{formatUtcDateTime(a.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : loading ? (
          <div className="loading-bar">Loading ledger entries…</div>
        ) : !entries.length ? (
          <div className="empty-state">
            <strong>No ledger entries yet</strong>
            <span>Execute a trade in the marketplace to create your first auditable entry.</span>
          </div>
        ) : (
          <>
            <p className="table-scroll-hint">Showing compact cards for mobile.</p>
            <div className="table-scroll ledger-desktop-table">
              <table>
                <caption className="sr-only">Personal append-only energy ledger</caption>
                <thead>
                  <tr>
                    <th scope="col">Ref</th>
                    <th scope="col">Role</th>
                    <th scope="col">Type / Status</th>
                    <th scope="col">Counterparty</th>
                    <th scope="col">Zone</th>
                    <th scope="col" className="num">Quantity</th>
                    <th scope="col" className="num">Amount</th>
                    <th scope="col">Date (Dhaka time)</th>
                    <th scope="col">Audit Note</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((t) => {
                    const entryId = t.entryId ?? t.id;
                    const type = t.entryType ?? t.entry_type;
                    const st = t.effectiveStatus ?? t.effective_status ?? t.status ?? 'completed';
                    const isRev = type === 'REVERSAL';
                    const isBuyer = Number(t.buyerId ?? t.buyer_id) === Number(actorId);
                    const counterparty = isBuyer
                      ? t.sellerName ?? t.seller_name ?? `#${t.sellerId ?? t.seller_id}`
                      : t.buyerName ?? t.buyer_name ?? `#${t.buyerId ?? t.buyer_id}`;
                    const statusTone = isRev ? 'err' : st === 'reversed' ? 'warn' : 'ok';
                    const zoneLabel = resolveZone(t);

                    return (
                      <tr key={entryId}>
                        <td className="mono">#{entryId}</td>
                        <td>
                          <span className={`badge ${isBuyer ? 'info' : 'ok'}`}>
                            {isBuyer ? 'Buy' : 'Sell'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${statusTone}`}>
                            {isRev ? 'REVERSAL' : st === 'reversed' ? 'Reversed Trade' : 'Completed'}
                          </span>
                        </td>
                        <td>{counterparty}</td>
                        <td className="muted-text">{zoneLabel}</td>
                        <td className="mono num">{num(t.quantityKwh ?? t.quantity_kwh).toFixed(3)} kWh</td>
                        <td className={`mono num ${isBuyer && !isRev ? '' : 'amber'}`}>
                          {isRev ? 'Refund ' : isBuyer ? '-' : '+'}{credits(t.totalCredits ?? t.totalAmount ?? t.total_amount)}
                        </td>
                        <td className="mono">{formatUtcDateTime(t.createdAt ?? t.created_at)}</td>
                        <td className="muted-text">
                          {t.reversesLedgerId ? `Reverses #${t.reversesLedgerId}` : ''}
                          {t.reversesLedgerId && t.reason ? ' · ' : ''}
                          {t.reason || (t.reversesLedgerId ? '' : '—')}
                        </td>
                        <td>
                          {!isRev && st === 'completed' ? (
                            <button
                              type="button"
                              className="btn-ghost sm btn-with-icon"
                              onClick={() => {
                                setDisputeTarget(t);
                                setDisputeReason('');
                                setErr('');
                              }}
                            >
                              <ScaleIcon size={13} />
                              <span>Raise Dispute</span>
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

            <div className="ledger-mobile-list" aria-label="Personal ledger cards">
              {entries.map((t) => {
                const entryId = t.entryId ?? t.id;
                const type = t.entryType ?? t.entry_type;
                const st = t.effectiveStatus ?? t.effective_status ?? t.status ?? 'completed';
                const isRev = type === 'REVERSAL';
                const isBuyer = Number(t.buyerId ?? t.buyer_id) === Number(actorId);
                const counterparty = isBuyer
                  ? t.sellerName ?? t.seller_name ?? `#${t.sellerId ?? t.seller_id}`
                  : t.buyerName ?? t.buyer_name ?? `#${t.buyerId ?? t.buyer_id}`;
                const statusTone = isRev ? 'err' : st === 'reversed' ? 'warn' : 'ok';

                return (
                  <article key={entryId} className={`ledger-mobile-card ${isRev ? 'is-reversal' : ''}`}>
                    <div className="ledger-mobile-card__top">
                      <span className="mono muted-text">#{entryId}</span>
                      <span className={`badge ${statusTone}`}>
                        {isRev ? 'REVERSAL' : st === 'reversed' ? 'Reversed' : 'Completed'}
                      </span>
                    </div>
                    <div className="ledger-mobile-card__pair">
                      {isBuyer ? `Bought from ${counterparty}` : `Sold to ${counterparty}`}
                    </div>
                    <div className="ledger-mobile-card__grid mono">
                      <div>Quantity<strong>{num(t.quantityKwh ?? t.quantity_kwh).toFixed(3)} kWh</strong></div>
                      <div>Amount<strong>{isRev ? 'Refund ' : isBuyer ? '-' : '+'}{credits(t.totalCredits ?? t.totalAmount)}</strong></div>
                      <div>Date<strong>{formatUtcDateTime(t.createdAt ?? t.created_at)}</strong></div>
                      <div>Zone<strong>{resolveZone(t)}</strong></div>
                    </div>
                    {t.reason && <p className="small-note">Reason: {t.reason}</p>}
                    {!isRev && st !== 'reversed' && (
                      <button
                        type="button"
                        className="btn-ghost sm"
                        onClick={() => {
                          setDisputeTarget(t);
                          setDisputeReason('');
                          setDisputeErr('');
                        }}
                      >
                        Raise Dispute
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

      <AnimatePresence>
        {disputeTarget && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.form role="dialog" aria-modal="true" className="modal-card" onSubmit={submitDispute}>
              <div className="modal-head">
                <h3>Raise Dispute · Ledger #{disputeTarget.entryId ?? disputeTarget.id}</h3>
                <button type="button" className="icon-btn" aria-label="Close dispute dialog" onClick={() => setDisputeTarget(null)}>
                  <CloseIcon size={16} />
                </button>
              </div>
              <p className="modal-desc">
                Submit a formal dispute for operator review. The ledger entry remains immutable while reviewed.
              </p>
              {disputeErr && <p className="msg-err" role="alert">{disputeErr}</p>}
              <label>
                Reason (required, max 255 chars)
                <textarea
                  rows={3}
                  maxLength={255}
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Describe the billing or meter discrepancy…"
                  required
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setDisputeTarget(null)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={disputeBusy}>
                  {disputeBusy ? 'Submitting…' : 'Submit Dispute'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
