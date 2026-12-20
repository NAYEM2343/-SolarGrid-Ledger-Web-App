import { useCallback, useEffect, useState } from 'react';
import { fetchLedger } from '../../services/tradesApi.js';

const PAGE = 25;

export default function LedgerPage() {
  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (offset) => {
    setLoading(true); setError(null);
    try {
      const d = await fetchLedger({ limit: PAGE, offset });
      setEntries((prev) => (offset === 0 ? d.entries : [...prev, ...d.entries]));
      setTotal(d.total);
      if (offset === 0) setSummary(d.summary);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(0); }, [load]);

  return (
    <main className="ledger-page">
      <h1>Energy ledger</h1>
      {error && <p role="alert">{error}</p>}
      {summary && (
        <section aria-label="Your totals" className="ledger-summary">
          <div>Bought: {summary.boughtKwh} kWh</div>
          <div>Sold: {summary.soldKwh} kWh</div>
          <div>Spent: {summary.spentCredits} {summary.unit}</div>
          <div>Earned: {summary.earnedCredits} {summary.unit}</div>
        </section>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Trade ID</th><th>Time</th><th>Buyer</th><th>Seller</th><th>kWh</th><th>Unit price</th><th>Total</th></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.entryId}>
                <td>{e.tradeId}</td>
                <td>{new Date(e.createdAt).toLocaleString()}</td>
                <td>{e.buyerName}</td>
                <td>{e.sellerName}</td>
                <td>{e.quantityKwh}</td>
                <td>{e.pricePerKwh} {e.unit}</td>
                <td>{e.totalCredits} {e.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && total === 0 && !error && <p>No trades yet.</p>}
      {entries.length < total && <button type="button" onClick={() => load(entries.length)} disabled={loading}>Load more</button>}
    </main>
  );
}
