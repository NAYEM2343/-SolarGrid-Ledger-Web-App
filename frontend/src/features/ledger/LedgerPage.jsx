import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import EmptyState from '../../components/feedback/EmptyState.jsx';
import LoadingState from '../../components/feedback/LoadingState.jsx';
import Notice from '../../components/feedback/Notice.jsx';
import { formatDomainError } from '../../services/errorMessages.js';
import { fetchLedger, reverseLedgerEntry } from '../../services/tradesApi.js';
import { useDemoIdentity } from '../marketplace/context/DemoIdentityContext.jsx';

const PAGE = 25;

function useDemoIdentityOptional() {
  try {
    return useDemoIdentity();
  } catch {
    return null;
  }
}

export default function LedgerPage() {
  const identity = useDemoIdentityOptional();
  const isOperator = identity?.actingParticipant?.role === 'operator';

  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState(null);

  const [reversingEntry, setReversingEntry] = useState(null);
  const [reason, setReason] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);

  useEffect(() => {
    document.title = 'Energy ledger | SolarGrid Ledger';
  }, []);

  const load = useCallback(async (offset) => {
    setLoading(true);
    setError(null);
    try {
      const d = await fetchLedger({ limit: PAGE, offset });
      setEntries((prev) => (offset === 0 ? d.entries : [...prev, ...d.entries]));
      setTotal(d.total);
      if (offset === 0) setSummary(d.summary);
    } catch (e) {
      setError(formatDomainError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(0);
  }, [load]);

  async function handleConfirmReverse(event) {
    event.preventDefault();
    if (!reversingEntry) return;
    if (!reason.trim()) {
      setActionNotice({ tone: 'error', text: 'Enter a reason for reversing this trade.' });
      return;
    }
    setReverseBusy(true);
    setActionNotice(null);
    try {
      const rev = await reverseLedgerEntry(reversingEntry.entryId, reason.trim());
      setActionNotice({
        tone: 'success',
        text: `Appended REVERSAL entry ${rev.entryId} for ${reversingEntry.entryId}. Original ledger row remains immutable; wallets refunded.`,
      });
      setReversingEntry(null);
      setReason('');
      await load(0);
      identity?.refreshActorMetrics?.();
    } catch (err) {
      setActionNotice({ tone: 'error', text: formatDomainError(err) });
    } finally {
      setReverseBusy(false);
    }
  }

  return (
    <div className="ledger-page">
      <header className="ledger-page__header">
        <h1>Energy ledger</h1>
        <p className="ledger-page__lead">
          Append-only settlement history of completed peer-to-peer energy trades and operator
          reversals. All quantities are in kWh and totals are in demonstration credits.
        </p>
      </header>

      {error && (
        <div className="notice notice--error" role="alert">
          <p>{error}</p>
        </div>
      )}

      {actionNotice && <Notice tone={actionNotice.tone}>{actionNotice.text}</Notice>}

      {reversingEntry ? (
        <form className="cancel-panel card" onSubmit={handleConfirmReverse} aria-label="Reverse trade">
          <p className="cancel-panel__title">
            Reverse trade {reversingEntry.tradeId} (append-only)
          </p>
          <p className="field__hint">
            This will NOT edit or delete the original ledger row. It appends a new{' '}
            <code>REVERSAL</code> row linked to <code>{reversingEntry.entryId}</code>, refunds{' '}
            {reversingEntry.buyerName} {reversingEntry.totalCredits} {reversingEntry.unit}, and
            debits {reversingEntry.sellerName}.
          </p>
          <div className="field">
            <label className="field__label" htmlFor="reversal-reason">
              Reversal reason (required)
            </label>
            <input
              id="reversal-reason"
              className="field__control"
              maxLength={255}
              placeholder="e.g. Meter dispute confirmed by operator"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
          <div className="filters__actions">
            <button type="submit" className="btn btn--danger" disabled={reverseBusy}>
              {reverseBusy ? 'Reversing…' : 'Confirm reversal'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={reverseBusy}
              onClick={() => {
                setReversingEntry(null);
                setReason('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {summary && (
        <dl aria-label="Your totals" className="ledger-summary">
          <div className="ledger-summary__item">
            <dt className="ledger-summary__label">Bought</dt>
            <dd className="ledger-summary__value">{summary.boughtKwh} kWh</dd>
          </div>
          <div className="ledger-summary__item">
            <dt className="ledger-summary__label">Sold</dt>
            <dd className="ledger-summary__value">{summary.soldKwh} kWh</dd>
          </div>
          <div className="ledger-summary__item">
            <dt className="ledger-summary__label">Spent</dt>
            <dd className="ledger-summary__value">
              {summary.spentCredits} {summary.unit}
            </dd>
          </div>
          <div className="ledger-summary__item">
            <dt className="ledger-summary__label">Earned</dt>
            <dd className="ledger-summary__value">
              {summary.earnedCredits} {summary.unit}
            </dd>
          </div>
        </dl>
      )}

      {loading && entries.length === 0 ? (
        <LoadingState message="Loading ledger entries…" />
      ) : entries.length > 0 ? (
        <div className="table-scroll" role="region" aria-label="Energy ledger table" tabIndex={0}>
          <table className="data-table">
            <caption>Completed energy trades and reversals</caption>
            <thead>
              <tr>
                <th scope="col">Trade ID</th>
                <th scope="col">Type / Status</th>
                <th scope="col">Time</th>
                <th scope="col">Buyer</th>
                <th scope="col">Seller</th>
                <th scope="col" className="is-numeric">
                  kWh
                </th>
                <th scope="col" className="is-numeric">
                  Unit price
                </th>
                <th scope="col" className="is-numeric">
                  Total
                </th>
                {isOperator ? (
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => {
                const isReversal = e.entryType === 'REVERSAL';
                const isReversed = e.status === 'reversed';
                const canReverse = isOperator && e.entryType === 'P2P_TRADE' && !isReversed;
                return (
                  <motion.tr
                    key={e.entryId}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(i, 8) * 0.03, ease: 'easeOut' }}
                  >
                    <td className="is-mono">{e.tradeId}</td>
                    <td>
                      {isReversal ? (
                        <>
                          <span className="badge badge--negative">REVERSAL</span>
                          {e.reversesLedgerId ? (
                            <div className="table-sub">Reverses {e.reversesLedgerId}</div>
                          ) : null}
                          {e.reason ? <div className="table-sub">{e.reason}</div> : null}
                        </>
                      ) : isReversed ? (
                        <span className="badge badge--warning">P2P_TRADE (Reversed)</span>
                      ) : (
                        <span className="badge badge--positive">P2P_TRADE</span>
                      )}
                    </td>
                    <td>{new Date(e.createdAt).toLocaleString()}</td>
                    <td>{e.buyerName}</td>
                    <td>{e.sellerName}</td>
                    <td className="is-numeric">{e.quantityKwh}</td>
                    <td className="is-numeric">
                      {e.pricePerKwh} {e.unit}
                    </td>
                    <td className="is-numeric">
                      {e.totalCredits} {e.unit}
                    </td>
                    {isOperator ? (
                      <td>
                        {canReverse ? (
                          <button
                            type="button"
                            className="btn btn--danger btn--sm"
                            onClick={() => {
                              setReversingEntry(e);
                              setReason('');
                              setActionNotice(null);
                            }}
                          >
                            Reverse Trade
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {!loading && total === 0 && !error && (
        <EmptyState
          title="No trades yet"
          description="Completed peer-to-peer energy purchases will appear here with buyer, seller, price, and settlement totals."
        />
      )}

      {entries.length < total && (
        <div>
          <button
            type="button"
            className="btn"
            onClick={() => load(entries.length)}
            disabled={loading}
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
