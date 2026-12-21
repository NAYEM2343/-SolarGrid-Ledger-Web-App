import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, makeKey, money, num, toList } from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';

export default function Market() {
  const { zones, actor, actorId, capacity, refreshSession, refreshCapacity, zoneName } = useSession();
  const [listings, setListings] = useState([]);
  const [q, setQ] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [status, setStatus] = useState('open');
  const [sort, setSort] = useState('newest');
  const [maxPrice, setMaxPrice] = useState('');
  const [pick, setPick] = useState(null);
  const [qty, setQty] = useState('1');
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.listings(
        { q, zoneId, status: status === 'all' ? '' : status, maxPrice, sort, limit: 50 },
        actorId,
      );
      setListings(toList(res));
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [q, zoneId, status, maxPrice, sort, actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const chosen = listings.find((l) => Number(l.id) === Number(pick));

  useEffect(() => {
    if (!pick || !(Number(qty) > 0)) {
      setQuote(null);
      setQuoteErr('');
      return undefined;
    }
    const t = setTimeout(async () => {
      try {
        // listingId must be a string so both mock (strict string check) and MySQL modes accept it.
        const res = await api.quoteTrade({ listingId: String(pick), quantityKwh: Number(qty) }, actorId);
        setQuote(res);
        setQuoteErr('');
      } catch (e) {
        setQuote(null);
        setQuoteErr(e.message);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [pick, qty, actorId]);

  const confirmTrade = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      await api.executeTrade(
        { listingId: String(chosen.id), quantityKwh: Number(qty) },
        actorId,
        makeKey('p2p'),
      );
      setPick(null);
      setQuote(null);
      setNote('Atomic trade committed to energy ledger.');
      await Promise.all([load(), refreshSession(), refreshCapacity()]);
    } catch (e) {
      setQuoteErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id) => {
    try {
      setErr('');
      await api.cancelListing(id, actorId);
      setNote(`Listing #${id} cancelled.`);
      await Promise.all([load(), refreshCapacity()]);
    } catch (e) {
      setErr(e.message);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!(Number(f.qty) > 0) || !(Number(f.price) > 0)) return setErr('Enter a positive quantity and price.');
    try {
      setErr('');
      setNote('');
      const expiresAt = new Date(Date.now() + Number(f.hours || 48) * 3600_000).toISOString();
      await api.createListing({ quantityKwh: Number(f.qty), pricePerKwh: Number(f.price), expiresAt }, actorId);
      setNote('Surplus listing published.');
      e.target.reset();
      await Promise.all([load(), refreshCapacity()]);
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const avail = num(
    capacity?.availableKwh ??
      capacity?.availableToListKwh ??
      capacity?.available_to_list_kwh ??
      capacity?.remainingSurplusKwh,
  );

  return (
    <div className="page-stack">
      <div className="hero-head">
        <div>
          <span className="eyebrow">Peer-to-Peer Solar Exchange</span>
          <BlurText text="Buy a neighbour's spare sunshine" />
        </div>
        <MagneticTabs
          layoutId="market-status"
          value={status}
          onChange={setStatus}
          items={['open', 'filled', 'cancelled', 'expired', 'all']}
        />
      </div>

      <SpotlightCard className="section-card">
        <div className="filter-row">
          <label>
            Search Seller
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type seller name..." />
          </label>
          <label>
            Zone
            <select value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
          <label>
            Max Price (৳)
            <input type="number" step="0.5" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" />
          </label>
          <label>
            Sort Order
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest</option>
              <option value="price_asc">Lowest price</option>
              <option value="price_desc">Highest price</option>
            </select>
          </label>
        </div>
        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}
      </SpotlightCard>

      <ul className="cells-grid">
        <AnimatePresence mode="popLayout">
          {listings.map((l) => {
            const total = Math.max(0.001, num(l.quantityKwh ?? l.quantity_kwh));
            const left = num(l.remainingKwh ?? l.remaining_kwh);
            const pct = Math.min(100, (left / total) * 100);
            const price = num(l.pricePerKwh ?? l.price_per_kwh);
            const st = l.effectiveStatus ?? l.status;
            const sellerId = Number(l.seller?.id ?? l.sellerId ?? l.seller_id);
            const sellerName = l.seller?.name ?? l.sellerName ?? l.seller_name ?? `Seller #${sellerId}`;
            const listingZoneName =
              l.zone?.name ?? l.zoneName ?? l.zone_name ?? zoneName(l.zone?.id ?? l.zoneId ?? l.zone_id);
            const isMine = Number(actor?.id) === sellerId;
            const canBuy = st === 'open' && !isMine && actor?.role !== 'operator';
            const canCancel = l.actions?.canCancel !== undefined ? Boolean(l.actions.canCancel) : st === 'open' && isMine;

            return (
              <SpotlightCard
                key={l.id}
                as="li"
                layout
                className="solar-cell"
                spotlightColor="rgba(245, 158, 11, 0.2)"
                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                whileHover={{ y: -5 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              >
                <motion.div
                  className="charge-fill"
                  initial={{ height: 0 }}
                  animate={{ height: `${pct}%` }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                />
                <div className="cell-content">
                  <div className="cell-top">
                    <span className="badge info">{listingZoneName}</span>
                    <span className={`badge ${st === 'open' ? 'ok' : 'muted'}`}>{st}</span>
                  </div>
                  <h3>{sellerName}</h3>
                  <p className="cell-metric">
                    <strong>{left.toFixed(2)}</strong>
                    <span>/ {total.toFixed(2)} kWh left</span>
                  </p>
                  <p className="cell-price">{money(price)} <span>per kWh</span></p>
                  <div className="cell-actions">
                    {canBuy && (
                      <motion.button
                        whileTap={{ scale: 0.97 }}
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          setPick(l.id);
                          setQty(String(Math.min(1, left)));
                          setQuoteErr('');
                        }}
                      >
                        Preview Trade
                      </motion.button>
                    )}
                    {canCancel && (
                      <button type="button" className="btn-ghost" onClick={() => cancel(l.id)}>Cancel</button>
                    )}
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </AnimatePresence>
      </ul>
      {!listings.length && <p className="muted-cell">No listings match these filters.</p>}

      <AnimatePresence>
        {chosen && (
          <motion.aside
            className="trade-drawer"
            initial={{ y: '100%', opacity: 0.5 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            aria-label="Atomic Trade Preview"
          >
            <div className="drawer-inner">
              <div className="drawer-head">
                <div>
                  <span className="eyebrow">Server-Quoted Atomic Settlement</span>
                  <h2>Trade with {chosen.seller?.name ?? chosen.sellerName ?? chosen.seller_name}</h2>
                </div>
                <button type="button" className="btn-ghost" onClick={() => setPick(null)}>Close</button>
              </div>
              <div className="filter-row">
                <label>
                  Quantity (kWh)
                  <input type="number" min="0.001" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} />
                </label>
                <div className="quote-box">
                  <span>Server Quote</span>
                  <strong>{quote ? money(quote.totalCredits ?? quote.totalAmount ?? quote.total_amount) : '—'}</strong>
                </div>
                <div className="quote-box">
                  <span>Wallet Balance</span>
                  <strong>{money(actor?.walletBalance ?? actor?.wallet_balance)}</strong>
                </div>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  className="btn-primary"
                  disabled={busy || !!quoteErr || !quote}
                  onClick={confirmTrade}
                >
                  {busy ? 'Committing...' : 'Confirm Atomic Trade'}
                </motion.button>
              </div>
              {quoteErr && <p className="msg-err" role="alert">{quoteErr}</p>}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {actor?.role === 'prosumer' ? (
        <SpotlightCard className="section-card">
          <div className="section-head">
            <h2>Publish Verified Surplus</h2>
            <span className="badge ok">Available Capacity: {avail.toFixed(2)} kWh</span>
          </div>
          <form className="filter-row" onSubmit={create}>
            <label>
              Quantity (kWh)
              <input name="qty" type="number" step="0.1" min="0.001" required />
            </label>
            <label>
              Price per kWh (৳)
              <input name="price" type="number" step="0.01" min="0.01" required />
            </label>
            <label>
              Valid for (hours)
              <input name="hours" type="number" min="1" max="720" defaultValue="48" />
            </label>
            <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="btn-primary" type="submit">
              Publish Listing
            </motion.button>
          </form>
        </SpotlightCard>
      ) : actor?.role === 'consumer' ? (
        <SpotlightCard className="section-card" spotlightColor="rgba(56, 189, 248, 0.14)">
          <div className="section-head">
            <h2>Consumer Account</h2>
            <span className="badge info">Buyer Only</span>
          </div>
          <p className="muted-cell">
            Consumers can browse and purchase rooftop solar energy from prosumers above. Switch to a{' '}
            <strong>prosumer</strong> account to publish surplus energy listings.
          </p>
        </SpotlightCard>
      ) : null}
    </div>
  );
}
