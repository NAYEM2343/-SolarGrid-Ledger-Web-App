import { useCallback, useEffect, useState } from 'react';
import EmptyState from '../../components/feedback/EmptyState.jsx';
import LoadingState from '../../components/feedback/LoadingState.jsx';
import { fetchLedger } from '../../services/tradesApi.js';

const PAGE = 25;

export default function LedgerPage() {
  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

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
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(0);
  }, [load]);

  return (
    <div className="ledger-page">
      <header className="ledger-page__header">
        <h1>Energy ledger</h1>
        <p className="ledger-page__lead">
          Settlement history of completed peer-to-peer energy trades. All quantities are in kWh and
          totals are in demonstration credits.
        </p>
      </header>

      {error && (
        <div className="notice notice--error" role="alert">
          <p>{error}</p>
        </div>
      )}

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
            <caption>Completed energy trades</caption>
            <thead>
              <tr>
                <th scope="col">Trade ID</th>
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
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.entryId}>
                  <td className="is-mono">{e.tradeId}</td>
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
                </tr>
              ))}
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
