import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BD_SIMULATION_DISCLAIMER,
  DEFAULT_MAX_PRICE_PER_KWH,
  DEFAULT_MIN_PRICE_PER_KWH,
  api,
  credits,
  dhakaInputToUtcIso,
  formatExpiry,
  formatUtcDateTime,
  isoToDhakaInput,
  makeKey,
  num,
  toList,
} from '../../../services/liveApi.js';
import { useSession } from '../../../services/session.jsx';
import {
  ClockIcon,
  CloseIcon,
  EditIcon,
  InfoIcon,
  TrashIcon,
} from '../../../components/common/AppIcons.jsx';
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx';
import Pager from '../../../components/common/Pager.jsx';
import BlurText from '../../../components/motion/BlurText.jsx';
import MagneticTabs from '../../../components/motion/MagneticTabs.jsx';
import SpotlightCard from '../../../components/motion/SpotlightCard.jsx';

const PAGE_SIZE = 9;

export default function Market() {
  const { zones, actor, actorId, capacity, refreshSession, refreshCapacity, zoneName } = useSession();

  const [listings, setListings] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [status, setStatus] = useState('open');
  const [sort, setSort] = useState('newest');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minKwh, setMinKwh] = useState('');
  const [maxKwh, setMaxKwh] = useState('');
  const [page, setPage] = useState(1);

  const [pick, setPick] = useState(null);
  const [qty, setQty] = useState('1');
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteErr, setQuoteErr] = useState('');
  const [tradeErr, setTradeErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Preserve the exact idempotency key for identical { listingId, qty } retries.
  const tradeKeyRef = useRef({ fingerprint: '', key: '' });
  const getStableKey = (listingId, quantity) => {
    const fp = `${listingId}|${quantity}`;
    if (tradeKeyRef.current.fingerprint !== fp || !tradeKeyRef.current.key) {
      tradeKeyRef.current = { fingerprint: fp, key: makeKey('p2p') };
    }
    return tradeKeyRef.current.key;
  };
  const resetTradeKey = () => {
    tradeKeyRef.current = { fingerprint: '', key: '' };
  };

  // Create listing form + confirm
  const [newQty, setNewQty] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newHours, setNewHours] = useState('48');
  const [pendingCreate, setPendingCreate] = useState(null);
  const [creating, setCreating] = useState(false);

  // Edit listing modal state
  const [editing, setEditing] = useState(null);
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editExpiresAt, setEditExpiresAt] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState('');

  // Cancel confirmation state
  const [pendingCancel, setPendingCancel] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [zoneTariff, setZoneTariff] = useState(null);
  const actorZoneId = actor?.zone?.id ?? actor?.zoneId;

  useEffect(() => {
    if (!editing && !pick) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (editing && !editBusy) setEditing(null);
        else if (pick && !busy) {
          setPick(null);
          setQuote(null);
          setTradeErr('');
          resetTradeKey();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, editBusy, pick, busy]);

  useEffect(() => {
    if (!actorId || !actorZoneId || typeof api.tariffs !== 'function') return undefined;
    let active = true;
    api.tariffs({ zoneId: actorZoneId, activeOnly: true }, actorId)
      .then((res) => { if (active) setZoneTariff(toList(res)[0] ?? null); })
      .catch(() => { if (active) setZoneTariff(null); });
    return () => { active = false; };
  }, [actorId, actorZoneId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listings(
        {
          q,
          zoneId,
          status: status === 'all' ? '' : status,
          minPrice,
          maxPrice,
          minKwh,
          maxKwh,
          sort,
          page,
          limit: PAGE_SIZE,
        },
        actorId,
        { includeMeta: true },
      );
      setListings(toList(res?.data ?? res));
      setMeta({
        page: Number(res?.meta?.page ?? page),
        totalPages: Number(res?.meta?.totalPages ?? 1),
        total: Number(res?.meta?.total ?? 0),
      });
      setErr('');
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [q, zoneId, status, minPrice, maxPrice, minKwh, maxKwh, sort, page, actorId]);

  useEffect(() => {
    load();
  }, [load]);

  const chosen = listings.find((l) => Number(l.id) === Number(pick));

  useEffect(() => {
    if (!pick || !(Number(qty) > 0)) {
      setQuote(null);
      setQuoteErr('');
      setTradeErr('');
      setQuoteLoading(false);
      return undefined;
    }
    let active = true;
    setQuoteLoading(true);
    setTradeErr('');
    const t = setTimeout(async () => {
      try {
        const res = await api.quoteTrade({ listingId: String(pick), quantityKwh: Number(qty) }, actorId);
        if (!active) return;
        setQuote(res);
        setQuoteErr('');
      } catch (e) {
        if (!active) return;
        setQuote(null);
        setQuoteErr(e.message);
      } finally {
        if (active) setQuoteLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [pick, qty, actorId]);

  const confirmTrade = async () => {
    if (!chosen || busy || !quote) return;
    const requestedQty = Number(qty);
    const key = getStableKey(chosen.id, requestedQty);
    setBusy(true);
    setTradeErr('');
    try {
      const res = await api.executeTrade(
        { listingId: String(chosen.id), quantityKwh: requestedQty },
        actorId,
        key,
        { includeMeta: true },
      );
      const replayed = Boolean(res?.data?.replayed || res?.meta?.replayed);
      const total = res?.data?.trade?.totalCredits ?? quote.totalCredits;
      resetTradeKey();
      setPick(null);
      setQuote(null);
      setTradeErr('');
      setNote(
        replayed
          ? `Idempotent replay returned existing trade (${credits(total)}). No duplicate charge was made.`
          : `Atomic trade committed (${credits(total)} settled to energy ledger).`,
      );
      await Promise.all([load(), refreshSession(), refreshCapacity()]);
    } catch (e) {
      // Keep tradeKeyRef intact and keep Confirm enabled so retrying reuses the Idempotency-Key.
      setTradeErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const resetFilters = () => {
    setQ('');
    setZoneId('');
    setMinPrice('');
    setMaxPrice('');
    setMinKwh('');
    setMaxKwh('');
    setSort('newest');
    setStatus('open');
    setPage(1);
  };

  const handlePublishSubmit = (e) => {
    e.preventDefault();
    const qtyVal = Number(newQty);
    const priceVal = Number(newPrice);
    const hoursVal = Number(newHours || 48);
    if (!Number.isFinite(qtyVal) || qtyVal < 0.001 || qtyVal > 100000) {
      return setErr('Quantity must be between 0.001 and 100,000 kWh (up to 3 decimals).');
    }
    const minAllowed = zoneTariff ? num(zoneTariff.minPricePerKwh) : DEFAULT_MIN_PRICE_PER_KWH;
    const maxAllowed = zoneTariff ? num(zoneTariff.maxPricePerKwh) : DEFAULT_MAX_PRICE_PER_KWH;
    if (!Number.isFinite(priceVal) || priceVal < minAllowed || priceVal > maxAllowed) {
      return setErr(`Unit price must be between ${credits(minAllowed)} and ${credits(maxAllowed)} per kWh.`);
    }
    if (!Number.isFinite(hoursVal) || hoursVal < 1 || hoursVal > 720) {
      return setErr('Validity window must be between 1 and 720 hours (30 days max).');
    }
    const expiresAt = new Date(Date.now() + hoursVal * 3600_000).toISOString();
    setErr('');
    setPendingCreate({ quantityKwh: qtyVal, pricePerKwh: priceVal, expiresAt, hours: hoursVal });
    return undefined;
  };

  const executeCreate = async () => {
    if (!pendingCreate || creating) return;
    setCreating(true);
    setErr('');
    setNote('');
    try {
      await api.createListing(
        {
          quantityKwh: pendingCreate.quantityKwh,
          pricePerKwh: pendingCreate.pricePerKwh,
          expiresAt: pendingCreate.expiresAt,
        },
        actorId,
      );
      setNote(`Published ${pendingCreate.quantityKwh.toFixed(3)} kWh at ${credits(pendingCreate.pricePerKwh)}/kWh.`);
      setNewQty('');
      setNewPrice('');
      setNewHours('48');
      setPendingCreate(null);
      setPage(1);
      await Promise.all([load(), refreshCapacity()]);
    } catch (e2) {
      setErr(e2.message);
      setPendingCreate(null);
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (listing) => {
    setEditing(listing);
    setEditQty(String(num(listing.quantityKwh)));
    setEditPrice(String(num(listing.pricePerKwh)));
    setEditExpiresAt(isoToDhakaInput(listing.expiresAt));
    setEditErr('');
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    if (!editing || editBusy) return;
    const qtyVal = Number(editQty);
    const priceVal = Number(editPrice);
    if (!Number.isFinite(qtyVal) || qtyVal <= num(editing.soldKwh)) {
      return setEditErr(`Quantity must exceed the ${num(editing.soldKwh).toFixed(3)} kWh already sold.`);
    }
    const minAllowed = zoneTariff ? num(zoneTariff.minPricePerKwh) : DEFAULT_MIN_PRICE_PER_KWH;
    const maxAllowed = zoneTariff ? num(zoneTariff.maxPricePerKwh) : DEFAULT_MAX_PRICE_PER_KWH;
    if (!Number.isFinite(priceVal) || priceVal < minAllowed || priceVal > maxAllowed) {
      return setEditErr(`Price must be between ${credits(minAllowed)} and ${credits(maxAllowed)} per kWh.`);
    }
    const patch = { quantityKwh: qtyVal, pricePerKwh: priceVal };
    if (editExpiresAt) {
      patch.expiresAt = dhakaInputToUtcIso(editExpiresAt);
    }
    setEditBusy(true);
    setEditErr('');
    try {
      await api.updateListing(editing.id, patch, actorId);
      setNote(`Listing #${editing.id} updated.`);
      setEditing(null);
      await Promise.all([load(), refreshCapacity()]);
    } catch (e2) {
      setEditErr(e2.message);
    } finally {
      setEditBusy(false);
    }
  };

  const executeCancel = async () => {
    if (!pendingCancel || cancelling) return;
    setCancelling(true);
    setErr('');
    setNote('');
    try {
      await api.cancelListing(pendingCancel.id, actorId);
      setNote(`Listing #${pendingCancel.id} cancelled and unsold capacity released.`);
      setPendingCancel(null);
      await Promise.all([load(), refreshCapacity()]);
    } catch (e2) {
      setErr(e2.message);
      setPendingCancel(null);
    } finally {
      setCancelling(false);
    }
  };

  const avail = num(
    capacity?.availableKwh ??
      capacity?.availableToListKwh ??
      capacity?.available_to_list_kwh ??
      capacity?.remainingSurplusKwh,
  );
  const currentBalance = num(quote?.buyerBalance ?? actor?.walletBalance ?? actor?.wallet_balance);
  const hasProjectedBalance = quote && typeof quote.projectedBalance === 'number';
  const hasRemainingAfter = quote && typeof quote.remainingAfterKwh === 'number';

  return (
    <div className={`page-stack ${chosen ? 'has-drawer' : ''}`}>
      <header className="hero-head">
        <div>
          <BlurText text="Peer-to-peer energy market" />
          <div className="header-meta-row">
            <span className="header-meta-text">
              {meta.total} {status === 'all' ? 'total' : status} {meta.total === 1 ? 'listing' : 'listings'}
            </span>
            <span className="header-meta-text">Local microgrid trading only · Cross-microgrid trades are blocked by the backend · Prices in Bangladesh taka (৳, demo money) · {BD_SIMULATION_DISCLAIMER}</span>
          </div>
        </div>
        <MagneticTabs
          layoutId="market-status"
          value={status}
          onChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
          items={[
            { value: 'open', label: 'Open' },
            { value: 'filled', label: 'Filled' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'expired', label: 'Expired' },
            { value: 'all', label: 'All' },
          ]}
        />
      </header>

      <SpotlightCard className="section-card">
        <div className="filter-grid">
          <label>
            Search Seller
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              placeholder="Seller name…"
            />
          </label>
          <label>
            Zone
            <select value={zoneId} onChange={(e) => { setZoneId(e.target.value); setPage(1); }}>
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </label>
          <label>
            Min Price (৳)
            <input
              type="number"
              step="0.01"
              min="0"
              value={minPrice}
              onChange={(e) => { setMinPrice(e.target.value); setPage(1); }}
              placeholder="0.00"
            />
          </label>
          <label>
            Max Price (৳)
            <input
              type="number"
              step="0.01"
              min="0"
              value={maxPrice}
              onChange={(e) => { setMaxPrice(e.target.value); setPage(1); }}
              placeholder="Any"
            />
          </label>
          <label>
            Min Avail (kWh)
            <input
              type="number"
              step="0.001"
              min="0"
              value={minKwh}
              onChange={(e) => { setMinKwh(e.target.value); setPage(1); }}
              placeholder="0"
            />
          </label>
          <label>
            Max Avail (kWh)
            <input
              type="number"
              step="0.001"
              min="0"
              value={maxKwh}
              onChange={(e) => { setMaxKwh(e.target.value); setPage(1); }}
              placeholder="Any"
            />
          </label>
          <label>
            Sort Order
            <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
              <option value="quantity_desc">Available kWh: high to low</option>
              <option value="quantity_asc">Available kWh: low to high</option>
              <option value="expiry_soonest">Expiring soonest</option>
            </select>
          </label>
          <button type="button" className="btn-ghost" onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
        {err && <p className="msg-err" role="alert">{err}</p>}
        {note && <p className="msg-ok" role="status">{note}</p>}
      </SpotlightCard>

      {loading ? (
        <div className="loading-bar">Loading marketplace listings…</div>
      ) : listings.length ? (
        <ul className="cells-grid" aria-label="Energy listings">
          <AnimatePresence mode="popLayout">
            {listings.map((l) => {
              const total = Math.max(0.001, num(l.quantityKwh ?? l.quantity_kwh));
              const left = num(l.remainingKwh ?? l.remaining_kwh);
              const pct = Math.min(100, (left / total) * 100);
              const price = num(l.pricePerKwh ?? l.price_per_kwh);
              const st = l.effectiveStatus ?? l.status;
              const isOpen = st === 'open';
              const sellerId = Number(l.seller?.id ?? l.sellerId ?? l.seller_id);
              const sellerName = l.seller?.name ?? l.sellerName ?? l.seller_name ?? `Seller #${sellerId}`;
              const listingZoneName =
                l.zone?.name ?? l.zoneName ?? l.zone_name ?? zoneName(l.zone?.id ?? l.zoneId ?? l.zone_id);
              const listingZoneId = l.zone?.id ?? l.zoneId ?? l.zone_id;
              const actorZoneId = actor?.zone?.id ?? actor?.zoneId;
              const isCrossZone =
                actor?.role !== 'operator' &&
                actorZoneId != null &&
                listingZoneId != null &&
                Number(listingZoneId) !== Number(actorZoneId);
              const isMine = Number(actor?.id) === sellerId;
              const canBuy = isOpen && !isMine && !isCrossZone && actor?.role !== 'operator';
              const canEdit = l.actions?.canEdit !== undefined ? Boolean(l.actions.canEdit) : isOpen && isMine;
              const canCancel = l.actions?.canCancel !== undefined ? Boolean(l.actions.canCancel) : isOpen && isMine;
              const badgeTone = st === 'open' ? 'ok' : st === 'filled' ? 'info' : st === 'expired' ? 'warn' : 'muted';

              return (
                <SpotlightCard
                  key={l.id}
                  as="li"
                  layout
                  className={`solar-cell ${isOpen ? '' : 'is-inactive'}`}
                  spotlightColor={isOpen ? 'color-mix(in srgb, var(--amber) 14%, transparent)' : 'color-mix(in srgb, var(--text) 8%, transparent)'}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <motion.div
                    className="charge-fill"
                    initial={{ height: 0 }}
                    animate={{ height: `${pct}%` }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <div className="cell-content">
                    <div className="cell-top">
                      <span className="badge info">{listingZoneName}</span>
                      <span className={`badge ${badgeTone}`}>{st}</span>
                    </div>

                    <div>
                      <h3 className="cell-seller">
                        {sellerName} {isMine && <span className="muted-text" style={{ fontSize: '0.875rem' }}>(You)</span>}
                      </h3>
                      <span className="field-hint mono">Listing #{l.id}</span>
                    </div>

                    <p className="cell-metric">
                      <strong className="mono">{left.toFixed(3)}</strong>
                      <span>kWh available · of {total.toFixed(3)} kWh</span>
                    </p>

                    <div className="cell-meta-line">
                      <p className="cell-price mono">
                        {credits(price)} <span>/ kWh</span>
                      </p>
                      <span className="cell-expiry mono" title={formatUtcDateTime(l.expiresAt)}>
                        <ClockIcon size={13} />
                        {st === 'expired' ? 'Expired' : formatExpiry(l.expiresAt)}
                      </span>
                    </div>

                    <div className="cell-actions">
                      {canBuy && (
                        <button
                          type="button"
                          className="btn-primary sm"
                          onClick={() => {
                            resetTradeKey();
                            setPick(l.id);
                            setQty(String(Math.min(1, left)));
                            setQuoteErr('');
                          }}
                        >
                          Preview Trade
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-ghost sm btn-with-icon"
                          onClick={() => openEditModal(l)}
                        >
                          <EditIcon size={13} />
                          <span>Edit</span>
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          className="btn-danger sm btn-with-icon"
                          onClick={() => setPendingCancel(l)}
                        >
                          <TrashIcon size={13} />
                          <span>Cancel</span>
                        </button>
                      )}
                      {!canBuy && !canEdit && !canCancel && (
                        <span className="field-hint">
                          {isOpen && isCrossZone
                            ? 'Other microgrid (local trade only)'
                            : isOpen
                              ? 'Active listing'
                              : `Listing ${st}`}
                        </span>
                      )}
                    </div>
                  </div>
                </SpotlightCard>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : (
        <SpotlightCard>
          <div className="empty-state">
            <strong>No listings match these filters</strong>
            <span>Try broadening the price/quantity range or switching status to All.</span>
          </div>
        </SpotlightCard>
      )}

      <Pager
        page={meta.page}
        totalPages={meta.totalPages}
        total={meta.total}
        label="listings"
        onPageChange={setPage}
      />

      {actor?.role === 'prosumer' ? (
        <SpotlightCard className="section-card">
          <div className="section-head">
            <div>
              <h2>Publish Verified Surplus</h2>
              <p>Only verified net surplus minus committed listings can be offered for sale.</p>
            </div>
            <span className={`badge ${avail > 0 ? 'ok' : 'warn'}`}>
              Available capacity: {avail.toFixed(3)} kWh
            </span>
          </div>
          <form className="reading-form-grid" onSubmit={handlePublishSubmit}>
            <label>
              Quantity (kWh)
              <input
                name="qty"
                type="number"
                step="0.001"
                min="0.001"
                max="100000"
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                placeholder="e.g. 10.500"
                required
              />
            </label>
            <label>
              Price per kWh (৳)
              <input
                name="price"
                type="number"
                step="0.01"
                min="0.01"
                max="1000"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="e.g. 8.50"
                required
              />
              {zoneTariff && (
                <span className="field-hint mono">
                  Tariff range: {credits(num(zoneTariff.minPricePerKwh))}–{credits(num(zoneTariff.maxPricePerKwh))}/kWh
                </span>
              )}
            </label>
            <label>
              Valid for (hours)
              <input
                name="hours"
                type="number"
                step="1"
                min="1"
                max="720"
                value={newHours}
                onChange={(e) => setNewHours(e.target.value)}
                required
              />
            </label>
            <button className="btn-primary" type="submit" disabled={creating}>
              Review &amp; Publish
            </button>
          </form>
        </SpotlightCard>
      ) : actor?.role === 'consumer' ? (
        <SpotlightCard className="section-card" spotlightColor="color-mix(in srgb, var(--cyan) 12%, transparent)">
          <div className="section-head">
            <h2>Consumer Account</h2>
            <span className="badge info">Buyer Only</span>
          </div>
          <p className="small-note">
            <InfoIcon size={14} className="inline-icon" />{' '}
            Consumers can browse and purchase rooftop solar surplus above. Switch to a{' '}
            <strong>prosumer</strong> account to publish energy listings.
          </p>
        </SpotlightCard>
      ) : null}

      {/* Atomic Trade Preview Drawer */}
      <AnimatePresence>
        {chosen && (
          <motion.aside
            className="trade-drawer"
            initial={{ y: '100%', opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            aria-label="Atomic trade preview"
          >
            <div className="drawer-inner">
              <div className="drawer-head">
                <div>
                  <h2>
                    Trade Preview · {chosen.seller?.name ?? chosen.sellerName ?? `Seller #${chosen.sellerId}`}
                  </h2>
                  <span className="field-hint mono">
                    Listing #{chosen.id} · Unit price {credits(chosen.pricePerKwh)}/kWh · {num(chosen.remainingKwh).toFixed(3)} kWh left
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close trade preview"
                  onClick={() => {
                    setPick(null);
                    setQuote(null);
                    setTradeErr('');
                    resetTradeKey();
                  }}
                >
                  <CloseIcon size={16} />
                </button>
              </div>

              <div className="drawer-grid">
                <label>
                  Quantity (kWh)
                  <input
                    type="number"
                    min="0.001"
                    max={num(chosen.remainingKwh)}
                    step="0.001"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </label>

                <div className="quote-box is-highlight">
                  <span>Server Quote</span>
                  <strong className="mono">
                    {quoteLoading ? 'Quoting…' : quote ? credits(quote.totalCredits) : '—'}
                  </strong>
                </div>

                <div className="quote-box">
                  <span>Current Balance</span>
                  <strong className="mono">{credits(currentBalance)}</strong>
                </div>

                <div className="quote-box">
                  <span>Projected Balance</span>
                  <strong className={`mono ${hasProjectedBalance && quote.projectedBalance < 0 ? 'rose' : ''}`}>
                    {hasProjectedBalance ? credits(quote.projectedBalance) : 'Server N/A'}
                  </strong>
                </div>

                <div className="quote-box">
                  <span>Remaining After</span>
                  <strong className="mono">
                    {hasRemainingAfter ? `${quote.remainingAfterKwh.toFixed(3)} kWh` : 'Server N/A'}
                  </strong>
                </div>

                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || quoteLoading || Boolean(quoteErr) || !quote}
                  onClick={confirmTrade}
                >
                  {busy ? 'Committing…' : tradeErr ? 'Retry Atomic Trade' : 'Confirm Atomic Trade'}
                </button>
              </div>

              {quoteErr && <p className="msg-err" role="alert" style={{ margin: 0 }}>{quoteErr}</p>}
              {tradeErr && (
                <p className="msg-err" role="alert" style={{ margin: 0 }}>
                  {tradeErr} — click Retry Atomic Trade to safely resend with the same Idempotency-Key.
                </p>
              )}
              <div className="drawer-foot">
                <span>Server derives seller, unit price, and settlement total inside an atomic transaction.</span>
                <span className="mono">
                  Idempotency key preserved on retry for identical payload.
                </span>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Edit Listing Modal */}
      <AnimatePresence>
        {editing && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !editBusy) setEditing(null);
            }}
          >
            <motion.form
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-listing-title"
              className="modal-card"
              onSubmit={submitEdit}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
            >
              <div className="modal-head">
                <h3 id="edit-listing-title">Edit Listing #{editing.id}</h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close edit listing dialog"
                  disabled={editBusy}
                  onClick={() => setEditing(null)}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
              <p className="modal-desc">
                Quantity must exceed {num(editing.soldKwh).toFixed(3)} kWh already sold and stay within your available surplus.
              </p>
              <label>
                Total Quantity (kWh)
                <input
                  type="number"
                  step="0.001"
                  min={Math.max(0.001, num(editing.soldKwh) + 0.001)}
                  max="100000"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  required
                />
              </label>
              <label>
                Unit Price (৳ / kWh)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="1000"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  required
                />
                {zoneTariff && (
                  <span className="field-hint mono">
                    Allowed ({zoneTariff.planName}): {credits(num(zoneTariff.minPricePerKwh))}–{credits(num(zoneTariff.maxPricePerKwh))}/kWh
                  </span>
                )}
              </label>
              <label>
                Expires At (Dhaka time)
                <input
                  type="datetime-local"
                  value={editExpiresAt}
                  onChange={(e) => setEditExpiresAt(e.target.value)}
                  required
                />
              </label>
              {editErr && <p className="msg-err" role="alert" style={{ margin: 0 }}>{editErr}</p>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setEditing(null)} disabled={editBusy}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={editBusy}>
                  {editBusy ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Publish Listing */}
      <ConfirmDialog
        open={Boolean(pendingCreate)}
        title="Publish energy listing?"
        description="This reserves verified surplus kWh on the marketplace so neighbors can preview and execute atomic trades."
        details={
          pendingCreate
            ? [
                ['Quantity', `${pendingCreate.quantityKwh.toFixed(3)} kWh`],
                ['Unit Price', `${credits(pendingCreate.pricePerKwh)} / kWh`],
                ['Duration', `${pendingCreate.hours} hours`],
                ['Expires (Dhaka time)', formatUtcDateTime(pendingCreate.expiresAt)],
              ]
            : []
        }
        confirmLabel="Publish Listing"
        busy={creating}
        onCancel={() => setPendingCreate(null)}
        onConfirm={executeCreate}
      />

      {/* Confirm Cancel Listing */}
      <ConfirmDialog
        open={Boolean(pendingCancel)}
        tone="danger"
        title={`Cancel listing #${pendingCancel?.id ?? ''}?`}
        description="Cancelling stops future purchases and frees any unsold kWh back to your listable surplus capacity."
        details={
          pendingCancel
            ? [
                ['Remaining', `${num(pendingCancel.remainingKwh).toFixed(3)} kWh`],
                ['Already Sold', `${num(pendingCancel.soldKwh).toFixed(3)} kWh`],
                ['Unit Price', `${credits(pendingCancel.pricePerKwh)} / kWh`],
              ]
            : []
        }
        confirmLabel="Cancel Listing"
        busy={cancelling}
        onCancel={() => setPendingCancel(null)}
        onConfirm={executeCancel}
      />
    </div>
  );
}
