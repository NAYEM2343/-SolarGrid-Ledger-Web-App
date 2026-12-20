import crypto from 'node:crypto';
import { toMilliKwh, fromMilliKwh } from '../../shared/energy.js';
import { valueOf, toCents } from '../../shared/money.js';
import { PRICE_UNIT } from '../../shared/constants.js';
import { tradeErrors as E } from './trade.errors.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const QTY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Strict kWh parse: positive, max 3 decimals, no exponent. Returns integer milli-kWh. */
export function parseQuantity(input) {
  if (typeof input !== 'string' && typeof input !== 'number') throw E.validation('quantityKwh must be a positive number.');
  const text = String(input).trim();
  if (!QTY_PATTERN.test(text)) throw E.validation('quantityKwh must be a positive number with at most 3 decimal places.');
  const milli = toMilliKwh(Number(text));
  if (!Number.isSafeInteger(milli) || milli <= 0) throw E.validation('quantityKwh must be greater than zero.');
  return milli;
}

/**
 * Trade service.
 *
 * Sequence for execute(), all inside ONE store.transaction:
 *   0 validate shape + Idempotency-Key + actor            -> 400/401
 *   1 idempotency lookup (buyer+key)                      -> replay original | 409 on different payload
 *   2 load listing                                        -> 404
 *   3 role / status / expiry / self-trade / quantity      -> 403/409
 *   4 server derives price + total from the listing row
 *   5 stage: listing remaining-=qty (filled at 0), trade, ledger entry, idempotency record
 *   6 commit (store swaps draft in; any earlier throw leaves nothing behind)
 * Buyer = req.actor, seller = listing row, price/total = listing + shared valueOf(). Client sends only listingId + quantityKwh.
 */
export function createTradeService({ store, participants, clock = () => new Date(), idGen = () => crypto.randomUUID() }) {
  const nameOf = (id) => participants.get(id)?.name ?? id;

  function evaluate(listing, actor, milli, now) {
    if (!listing) throw E.listingNotFound();
    if (actor.role === 'operator') throw E.roleNotAllowed();
    if (listing.status === 'cancelled') throw E.listingUnavailable('cancelled');
    if (listing.status === 'filled') throw E.listingUnavailable('sold out');
    if (listing.status !== 'open') throw E.listingUnavailable(String(listing.status));
    if (listing.expiresAt && new Date(listing.expiresAt) <= now) throw E.listingUnavailable('expired');
    if (listing.sellerId === actor.id) throw E.selfTrade();
    const remainingMilli = toMilliKwh(listing.remainingKwh);
    if (remainingMilli <= 0) throw E.listingUnavailable('sold out');
    if (milli > remainingMilli) throw E.insufficient(listing.remainingKwh, fromMilliKwh(milli));
    const quantityKwh = fromMilliKwh(milli);
    return { remainingMilli, quantityKwh, totalCredits: valueOf(quantityKwh, listing.pricePerKwh) };
  }

  function parseRequest(body) {
    const { listingId, quantityKwh } = body || {};
    if (typeof listingId !== 'string' || !listingId || listingId.length > 64) throw E.validation('listingId is required.');
    return { listingId, milli: parseQuantity(quantityKwh) };
  }
  const requireActor = (a) => {
    if (!a || !a.id) throw E.unauthenticated();
  };

  const tradeView = (t) => ({
    tradeId: t.id, listingId: t.listingId,
    buyerId: t.buyerId, buyerName: t.buyerName, sellerId: t.sellerId, sellerName: t.sellerName,
    quantityKwh: t.quantityKwh, pricePerKwh: t.pricePerKwh, totalCredits: t.totalCredits,
    unit: t.unit, status: t.status, createdAt: t.createdAt,
  });
  const ledgerView = (e) => ({ entryId: e.id, entryType: e.entryType, ...tradeView({ ...e, id: e.tradeId, status: 'completed' }) });

  async function quote(actor, body) {
    requireActor(actor);
    const { listingId, milli } = parseRequest(body);
    const now = clock();
    return store.read((tx) => {
      const listing = tx.listings.get(listingId);
      const { quantityKwh, totalCredits } = evaluate(listing, actor, milli, now);
      return {
        listingId, sellerId: listing.sellerId, sellerName: nameOf(listing.sellerId),
        quantityKwh, pricePerKwh: listing.pricePerKwh, totalCredits, unit: PRICE_UNIT,
        quotedAt: now.toISOString(), indicative: true,
      };
    });
  }

  async function execute(actor, body, key) {
    requireActor(actor);
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) throw E.keyRequired();
    const { listingId, milli } = parseRequest(body);
    const fingerprint = `${listingId}|${milli}`;

    const { trade, replayed } = await store.transaction(async (tx) => {
      const prior = tx.idempotency.get(actor.id, key);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw E.keyReused();
        return { trade: tx.trades.get(prior.tradeId), replayed: true };
      }

      const now = clock();
      const listing = tx.listings.get(listingId);
      const { remainingMilli, quantityKwh, totalCredits } = evaluate(listing, actor, milli, now);

      const iso = now.toISOString();
      const left = fromMilliKwh(remainingMilli - milli);
      const trade = {
        id: `trd_${idGen()}`, listingId: listing.id,
        buyerId: actor.id, buyerName: actor.name ?? nameOf(actor.id),
        sellerId: listing.sellerId, sellerName: nameOf(listing.sellerId),
        quantityKwh, pricePerKwh: listing.pricePerKwh, totalCredits, totalCents: toCents(totalCredits),
        unit: PRICE_UNIT, status: 'completed', createdAt: iso,
      };

      tx.listings.set(listing.id, { ...listing, remainingKwh: left, status: left === 0 ? 'filled' : 'open', updatedAt: iso });
      tx.trades.insert(trade);
      tx.ledger.append({ ...trade, id: `led_${idGen()}`, tradeId: trade.id, entryType: 'P2P_TRADE' });
      tx.idempotency.put(actor.id, key, { fingerprint, tradeId: trade.id, createdAt: iso });
      return { trade, replayed: false };
    });
    return { trade: tradeView(trade), replayed };
  }

  const page = ({ limit, offset }) => ({
    limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT,
    offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
  });
  const scopeOf = (actor) => (actor.role === 'operator' ? null : actor.id);

  async function listTrades(actor, { role = 'all', limit, offset } = {}) {
    requireActor(actor);
    if (!['all', 'buyer', 'seller'].includes(role)) throw E.validation('role must be buyer, seller or all.');
    const p = page({ limit, offset });
    return store.read((tx) => ({ trades: tx.trades.list(scopeOf(actor), { role, ...p }).map(tradeView), ...p }));
  }

  async function getTrade(actor, id) {
    requireActor(actor);
    return store.read((tx) => {
      const t = tx.trades.get(id);
      if (!t || (actor.role !== 'operator' && t.buyerId !== actor.id && t.sellerId !== actor.id)) throw E.tradeNotFound();
      return tradeView(t);
    });
  }

  async function listLedger(actor, { limit, offset } = {}) {
    requireActor(actor);
    const p = page({ limit, offset });
    return store.read((tx) => {
      const all = tx.ledger.forActor(scopeOf(actor)).reverse();
      let summary = null;
      if (actor.role !== 'operator') {
        let b = 0, s = 0, spent = 0, earned = 0;
        for (const e of all) {
          if (e.buyerId === actor.id) { b += toMilliKwh(e.quantityKwh); spent += e.totalCents; }
          if (e.sellerId === actor.id) { s += toMilliKwh(e.quantityKwh); earned += e.totalCents; }
        }
        summary = { boughtKwh: fromMilliKwh(b), soldKwh: fromMilliKwh(s), spentCredits: spent / 100, earnedCredits: earned / 100, unit: PRICE_UNIT };
      }
      return { entries: all.slice(p.offset, p.offset + p.limit).map(ledgerView), total: all.length, ...p, summary };
    });
  }

  return { quote, execute, listTrades, getTrade, listLedger };
}
