import { useRef, useState } from 'react';
import { formatDomainError } from '../../services/errorMessages.js';
import { quoteTrade, executeTrade } from '../../services/tradesApi.js';
import { useDemoIdentity } from './context/DemoIdentityContext.jsx';

const QTY = /^\d{1,9}(\.\d{1,3})?$/;
const newKey = () =>
  globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * Props: listing = { id, remainingKwh, pricePerKwh, seller?: { name } }, onTraded?(trade), onClose?()
 * Steps: input -> server quote -> confirm -> receipt.
 * Displays buyer wallet balance, server-computed quote total, projected remaining balance,
 * and idempotent replay confirmation.
 */
export default function TradeForm({ listing, onTraded, onClose }) {
  const identity = useDemoIdentityOptional();
  const [step, setStep] = useState('input');
  const [qty, setQty] = useState('');
  const [quote, setQuote] = useState(null);
  const [trade, setTrade] = useState(null);
  const [message, setMessage] = useState(null); // { kind, text }
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(null);
  const inFlight = useRef(false);

  async function review(e) {
    e.preventDefault();
    setMessage(null);
    if (!QTY.test(qty.trim()) || Number(qty) <= 0) {
      return setMessage({ kind: 'error', text: 'Enter a quantity above 0 with at most 3 decimals.' });
    }
    setBusy(true);
    try {
      setQuote(await quoteTrade(listing.id, qty.trim()));
      keyRef.current = newKey();
      setStep('confirm');
    } catch (err) {
      setMessage({ kind: 'error', text: formatDomainError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (inFlight.current) return; // blocks double-clicks
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const { trade: t, replayed } = await executeTrade(listing.id, qty.trim(), keyRef.current);
      setTrade(t);
      setStep('receipt');
      if (replayed) {
        setMessage({
          kind: 'warn',
          text: 'Idempotent replay — returned existing settlement without double-charging.',
        });
      }
      identity?.refreshActorMetrics?.();
      onTraded?.(t);
    } catch (err) {
      if (err.code === 'INSUFFICIENT_QUANTITY' || err.code === 'LISTING_UNAVAILABLE') {
        setMessage({ kind: 'error', text: `${formatDomainError(err)} Please review again.` });
        setStep('input');
      } else if (!err.status) {
        // network failure: outcome unknown -> keep the SAME key so retry cannot double-trade
        setMessage({
          kind: 'warn',
          text: 'Connection problem. The trade may or may not have gone through. Press Confirm again to retry safely.',
        });
      } else {
        setMessage({ kind: 'error', text: formatDomainError(err) });
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const currentBalance =
    quote?.buyerBalance !== undefined
      ? quote.buyerBalance
      : identity?.actingParticipant?.walletBalance;
  const projectedBalance =
    quote?.projectedBalance !== undefined
      ? quote.projectedBalance
      : currentBalance !== undefined && quote?.totalCredits !== undefined
        ? Number((Number(currentBalance) - Number(quote.totalCredits)).toFixed(2))
        : undefined;

  return (
    <section aria-label="Buy energy" className="trade-form">
      <div className="trade-form__header">
        <div>
          <h2>Buy energy from listing {listing.id}</h2>
          <p className="trade-form__meta">
            Available: {listing.remainingKwh} kWh at {listing.pricePerKwh} credits/kWh
          </p>
        </div>
        <span className="badge badge--info">
          {step === 'input' ? 'Step 1 of 3' : step === 'confirm' ? 'Step 2 of 3' : 'Completed'}
        </span>
      </div>

      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`msg msg-${message.kind}`}>
          {message.text}
        </p>
      )}

      {step === 'input' && (
        <form onSubmit={review} noValidate>
          <div className="trade-form__field">
            <label htmlFor={`qty-${listing.id}`}>Quantity (kWh)</label>
            <input
              id={`qty-${listing.id}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="e.g. 10.5"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div className="trade-form__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Review trade
            </button>
            {onClose && (
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {step === 'confirm' && quote && (
        <div>
          <p className="trade-form__meta">
            Calculated by the server. Availability, price, and wallet balance are checked atomically
            when you confirm.
          </p>
          <dl className="trade-form__dl">
            <dt>Seller</dt>
            <dd>{quote.sellerName}</dd>
            <dt>Quantity</dt>
            <dd>{quote.quantityKwh} kWh</dd>
            <dt>Unit price</dt>
            <dd>
              {quote.pricePerKwh} {quote.unit}/kWh
            </dd>
            <dt>Total</dt>
            <dd>
              {quote.totalCredits} {quote.unit}
            </dd>
            {currentBalance !== undefined ? (
              <>
                <dt>Current wallet</dt>
                <dd>{Number(currentBalance).toFixed(2)} {quote.unit}</dd>
              </>
            ) : null}
            {projectedBalance !== undefined ? (
              <>
                <dt>Projected remaining</dt>
                <dd style={projectedBalance < 0 ? { color: 'var(--color-negative)' } : undefined}>
                  {Number(projectedBalance).toFixed(2)} {quote.unit}
                </dd>
              </>
            ) : null}
          </dl>
          <div className="trade-form__actions">
            <button type="button" className="btn btn--primary" onClick={confirm} disabled={busy}>
              Confirm trade
            </button>
            <button type="button" className="btn" onClick={() => setStep('input')} disabled={busy}>
              Back
            </button>
          </div>
        </div>
      )}

      {step === 'receipt' && trade && (
        <div>
          <h3>Trade completed</h3>
          <dl className="trade-form__dl">
            <dt>Trade ID</dt>
            <dd>{trade.tradeId}</dd>
            <dt>Buyer</dt>
            <dd>{trade.buyerName}</dd>
            <dt>Seller</dt>
            <dd>{trade.sellerName}</dd>
            <dt>Quantity</dt>
            <dd>{trade.quantityKwh} kWh</dd>
            <dt>Unit price</dt>
            <dd>
              {trade.pricePerKwh} {trade.unit}/kWh
            </dd>
            <dt>Total</dt>
            <dd>
              {trade.totalCredits} {trade.unit}
            </dd>
            <dt>Time</dt>
            <dd>{new Date(trade.createdAt).toLocaleString()}</dd>
          </dl>
          {onClose && (
            <button type="button" className="btn btn--primary" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// Allows TradeForm unit tests to render without needing a full DemoIdentityProvider wrapper.
import { useContext } from 'react';
function useDemoIdentityOptional() {
  try {
    return useDemoIdentity();
  } catch {
    return null;
  }
}
