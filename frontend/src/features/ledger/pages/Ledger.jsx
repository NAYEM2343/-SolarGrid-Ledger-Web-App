import { useCallback, useEffect, useState } from 'react';
import { api, credits, formatUtcDateTime, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import { ActivityIcon, ShieldCheckIcon, SunIcon, WalletIcon } from '../../../components/common/AppIcons.jsx';
import Pager from '../../../components/common/Pager.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import CountUp from '../../../components/motion/CountUp.jsx';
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
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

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
      setSummary(payload?.summary || null);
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
      </header>

      {summary && (
        <section className="bento-kpis" aria-label="Personal trading summary">
          <SpotlightCard className="kpi-card" spotlightColor="rgba(34, 211, 238, 0.14)">
            <div className="kpi-head">
              <span className="kpi-label">Energy Bought</span>
              <span className="kpi-icon is-cyan"><ActivityIcon size={16} /></span>
            </div>
            <div className="kpi-val cyan">
              <CountUp value={num(summary.boughtKwh ?? summary.totalBoughtKwh)} decimals={3} suffix=" kWh" />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="rgba(16, 185, 129, 0.14)">
            <div className="kpi-head">
              <span className="kpi-label">Energy Sold</span>
              <span className="kpi-icon is-emerald"><SunIcon size={16} /></span>
            </div>
            <div className="kpi-val emerald">
              <CountUp value={num(summary.soldKwh ?? summary.totalSoldKwh)} decimals={3} suffix=" kWh" />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="rgba(244, 63, 94, 0.14)">
            <div className="kpi-head">
              <span className="kpi-label">Credits Spent</span>
              <span className="kpi-icon is-rose"><WalletIcon size={16} /></span>
            </div>
            <div className="kpi-val">
              <CountUp value={num(summary.spentCredits ?? summary.totalSpent)} decimals={2} suffix=" SC" />
            </div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" spotlightColor="rgba(245, 158, 11, 0.14)">
            <div className="kpi-head">
              <span className="kpi-label">Credits Earned</span>
              <span className="kpi-icon is-amber"><WalletIcon size={16} /></span>
            </div>
            <div className="kpi-val amber">
              <CountUp value={num(summary.earnedCredits ?? summary.totalEarned)} decimals={2} suffix=" SC" />
            </div>
          </SpotlightCard>
        </section>
      )}

      <SpotlightCard className="section-card">
        <div className="section-head">
          <div>
            <h2>Transaction History</h2>
            <p>{total} ledger {total === 1 ? 'entry' : 'entries'} linked to your account.</p>
          </div>
        </div>

        {err && <p className="msg-err" role="alert">{err}</p>}

        {loading ? (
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
                    <th scope="col">Date (UTC)</th>
                    <th scope="col">Audit Note</th>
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
                      <div>Quantity<strong>{num(t.quantityKwh).toFixed(3)} kWh</strong></div>
                      <div>Amount<strong>{credits(t.totalCredits ?? t.totalAmount)}</strong></div>
                      <div>Date<strong>{formatUtcDateTime(t.createdAt)}</strong></div>
                      <div>Ref<strong>{t.reversesLedgerId ? `Reverses #${t.reversesLedgerId}` : '—'}</strong></div>
                    </div>
                    {t.reason && <p className="small-note">Reason: {t.reason}</p>}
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
    </div>
  );
}
