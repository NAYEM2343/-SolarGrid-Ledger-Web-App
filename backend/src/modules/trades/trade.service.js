import crypto from 'node:crypto';
import { DEFAULT_INTERCONNECTIONS } from '../../config/bdAssumptions.js';
import { canTransferEnergy } from '../../microgrid/microgridEngine.js';
import { toMilliKwh, fromMilliKwh } from '../../shared/energy.js';
import { valueOf, toPaisa } from '../../shared/money.js';
import { PRICE_UNIT } from '../../shared/constants.js';
import { TradeError, tradeErrors as E } from './trade.errors.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const QTY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Strict kWh parse: positive, max 3 decimals, no exponent. Returns integer milli-kWh. */
export function parseQuantity(input) {
  if (typeof input !== 'string' && typeof input !== 'number') {
    throw E.validation('quantityKwh must be a positive number.');
  }
  const text = String(input).trim();
  if (!QTY_PATTERN.test(text)) {
    throw E.validation('quantityKwh must be a positive number with at most 3 decimal places.');
  }
  const milli = toMilliKwh(Number(text));
  if (!Number.isSafeInteger(milli) || milli <= 0) {
    throw E.validation('quantityKwh must be greater than zero.');
  }
  return milli;
}

/**
 * Trade & append-only ledger service (mock mode).
 *
 * Sequence for execute(), all inside ONE store.transaction:
 *   0 validate shape + Idempotency-Key + actor              -> 400/401
 *   1 idempotency lookup (buyer+key)                        -> replay original | 409 on different payload
 *   2 load listing                                          -> 404
 *   3 role / status / expiry / self-trade / quantity        -> 403/409
 *   4 server derives price + total from the listing row
 *   5 check & stage wallet debit/credit (if walletPort set) -> 409 INSUFFICIENT_BALANCE
 *   6 stage: listing remaining-=qty (filled at 0), trade, ledger entry, idempotency record
 *   7 commit (store swaps draft & overlays in; any throw leaves nothing behind)
 */
export function createTradeService({
  store,
  participants,
  zones = null,
  interconnections = DEFAULT_INTERCONNECTIONS,
  clock = () => new Date(),
  idGen = () => crypto.randomUUID(),
}) {
  const nameOf = (id) => participants.get(id)?.name ?? id;
  const zoneStatusOf = (zoneId) => zones?.get?.(zoneId)?.gridStatus ?? 'online';

  function evaluate(listing, actor, milli, now) {
    if (!listing) throw E.listingNotFound();
    if (actor.role === 'operator') throw E.operatorCannotTrade();
    if (listing.status === 'cancelled') throw E.listingUnavailable('cancelled');
    if (listing.status === 'filled') throw E.listingUnavailable('sold out');
    if (listing.status !== 'open') throw E.listingUnavailable(String(listing.status));
    if (listing.expiresAt && new Date(listing.expiresAt) <= now) {
      throw E.listingUnavailable('expired');
    }
    if (String(listing.sellerId) === String(actor.id)) throw E.selfTrade();
    const seller = participants.get(listing.sellerId);
    if (seller && (seller.isActive === false || seller.isActive === 0)) {
      throw E.listingUnavailable('seller account suspended');
    }

    // Enforce localized microgrid electrical boundary on the backend (cannot be bypassed by frontend).
    const sellerZoneId = seller?.zoneId ?? listing.zoneId ?? listing.zone?.id ?? null;
    const buyerZoneId = actor.zoneId ?? participants.get(actor.id)?.zoneId ?? null;
    if (sellerZoneId !== null && buyerZoneId !== null) {
      const requestedPowerKw = fromMilliKwh(milli); // 1h reference transfer power check
      const transfer = canTransferEnergy({
        fromZoneId: sellerZoneId,
        toZoneId: buyerZoneId,
        fromStatus: zoneStatusOf(sellerZoneId),
        toStatus: zoneStatusOf(buyerZoneId),
        requestedPowerKw,
        interconnections,
      });
      if (!transfer.allowed) {
        if (transfer.code === 'MICROGRID_OFFLINE') throw E.microgridOffline(transfer.reason);
        if (transfer.code === 'INTERCONNECTION_CAPACITY_EXCEEDED') {
          throw E.interconnectionExceeded(transfer.reason);
        }
        throw E.crossZoneNotAllowed(transfer.reason);
      }
    }

    const remainingMilli = toMilliKwh(listing.remainingKwh);
    if (remainingMilli <= 0) throw E.listingUnavailable('sold out');
    if (milli > remainingMilli) {
      throw E.insufficient(listing.remainingKwh, fromMilliKwh(milli));
    }
    const quantityKwh = fromMilliKwh(milli);
    return {
      remainingMilli,
      quantityKwh,
      totalCredits: valueOf(quantityKwh, listing.pricePerKwh),
    };
  }

  function parseRequest(body) {
    const { listingId, quantityKwh } = body || {};
    if (typeof listingId !== 'string' || !listingId || listingId.length > 64) {
      throw E.validation('listingId is required.');
    }
    return { listingId, milli: parseQuantity(quantityKwh) };
  }

  const requireActor = (a) => {
    if (!a || !a.id) throw E.unauthenticated();
    if (a.isActive === false || a.isActive === 0) {
      throw new TradeError('ACCOUNT_INACTIVE', 403, 'This account has been deactivated by an operator.');
    }
  };

  const zoneIdOf = (id) => participants.get(id)?.zoneId ?? null;
  const tradeView = (t) => ({
    tradeId: t.id,
    listingId: t.listingId,
    buyerId: t.buyerId,
    buyerName: t.buyerName,
    sellerId: t.sellerId,
    sellerName: t.sellerName,
    zoneId: t.zoneId ?? zoneIdOf(t.sellerId),
    quantityKwh: t.quantityKwh,
    pricePerKwh: t.pricePerKwh,
    totalCredits: t.totalCredits,
    unit: t.unit,
    status: t.status,
    createdAt: t.createdAt,
  });

  const ledgerView = (e, reversedIds = new Set()) => {
    const effectiveStatus =
      e.entryType === 'REVERSAL'
        ? 'reversal'
        : reversedIds.has(String(e.id))
          ? 'reversed'
          : 'completed';
    return {
      entryId: e.id,
      entryType: e.entryType,
      reversesLedgerId: e.reversesLedgerId ?? null,
      reason: e.reason ?? null,
      ...tradeView({ ...e, id: e.tradeId, status: effectiveStatus }),
    };
  };

  async function quote(actor, body) {
    requireActor(actor);
    const { listingId, milli } = parseRequest(body);
    const now = clock();
    return store.read((tx) => {
      const listing = tx.listings.get(listingId);
      const { remainingMilli, quantityKwh, totalCredits } = evaluate(listing, actor, milli, now);
      const buyerBalance = tx.wallets ? tx.wallets.get(actor.id) : null;
      return {
        listingId,
        sellerId: listing.sellerId,
        sellerName: nameOf(listing.sellerId),
        quantityKwh,
        pricePerKwh: listing.pricePerKwh,
        totalCredits,
        unit: PRICE_UNIT,
        remainingAfterKwh: fromMilliKwh(remainingMilli - milli),
        buyerBalance: buyerBalance !== null ? buyerBalance : undefined,
        projectedBalance:
          buyerBalance !== null ? (toPaisa(buyerBalance) - toPaisa(totalCredits)) / 100 : undefined,
        quotedAt: now.toISOString(),
        indicative: true,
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
      const totalCents = toPaisa(totalCredits);

      const iso = now.toISOString();
      const left = fromMilliKwh(remainingMilli - milli);
      const tradeId = `trd_${idGen()}`;
      const ledgerEntryId = `led_${idGen()}`;
      const trade = {
        id: tradeId,
        listingId: listing.id,
        buyerId: actor.id,
        buyerName: actor.name ?? nameOf(actor.id),
        sellerId: listing.sellerId,
        sellerName: nameOf(listing.sellerId),
        zoneId: zoneIdOf(listing.sellerId),
        quantityKwh,
        pricePerKwh: listing.pricePerKwh,
        totalCredits,
        totalCents,
        unit: PRICE_UNIT,
        status: 'completed',
        createdAt: iso,
      };

      // Atomic wallet check & debit/credit + append-only wallet_transactions entries.
      if (tx.wallets) {
        const buyerBal = tx.wallets.get(actor.id);
        const sellerBal = tx.wallets.get(listing.sellerId);
        if (buyerBal !== null) {
          const buyerCents = toPaisa(buyerBal);
          if (buyerCents < totalCents) {
            throw E.insufficientBalance(buyerBal, totalCredits);
          }
          const nextBuyerBal = (buyerCents - totalCents) / 100;
          tx.wallets.set(actor.id, nextBuyerBal);
          tx.wallets.appendTx?.({
            participantId: actor.id,
            ledgerId: ledgerEntryId,
            txType: 'TRADE_DEBIT',
            amountSc: totalCredits,
            direction: 'debit',
            balanceAfterSc: nextBuyerBal,
            description: `Purchased ${quantityKwh.toFixed(3)} kWh from ${trade.sellerName} (Ledger #${ledgerEntryId}).`,
            createdAt: iso,
          });
        }
        if (sellerBal !== null) {
          const sellerCents = toPaisa(sellerBal);
          const nextSellerBal = (sellerCents + totalCents) / 100;
          tx.wallets.set(listing.sellerId, nextSellerBal);
          tx.wallets.appendTx?.({
            participantId: listing.sellerId,
            ledgerId: ledgerEntryId,
            txType: 'TRADE_CREDIT',
            amountSc: totalCredits,
            direction: 'credit',
            balanceAfterSc: nextSellerBal,
            description: `Sold ${quantityKwh.toFixed(3)} kWh to ${trade.buyerName} (Ledger #${ledgerEntryId}).`,
            createdAt: iso,
          });
        }
      }

      tx.listings.set(listing.id, {
        ...listing,
        remainingKwh: left,
        status: left === 0 ? 'filled' : 'open',
        updatedAt: iso,
      });
      tx.trades.insert(trade);
      tx.ledger.append({ ...trade, id: ledgerEntryId, tradeId: trade.id, entryType: 'P2P_TRADE' });
      tx.idempotency.put(actor.id, key, { fingerprint, tradeId: trade.id, createdAt: iso });
      return { trade, replayed: false };
    });
    return { trade: tradeView(trade), replayed };
  }

  /**
   * Operator-only append-only ledger reversal.
   * NEVER updates or deletes the original P2P_TRADE row; appends a REVERSAL row
   * linking reversesLedgerId = original.id, refunds buyer, and debits seller.
   */
  async function reverse(actor, entryId, body) {
    requireActor(actor);
    if (actor.role !== 'operator') throw E.operatorOnly();

    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 255) {
      throw E.validation('A non-empty reason (up to 255 characters) is required to reverse a trade.');
    }

    const reversalEntry = await store.transaction(async (tx) => {
      const original = tx.ledger.getById(entryId);
      if (!original) throw E.ledgerNotFound();
      if (original.entryType !== 'P2P_TRADE') throw E.notReversible();
      if (tx.ledger.hasReversal(original.id)) throw E.alreadyReversed();

      const totalCents = toPaisa(original.totalCredits);
      const iso = clock().toISOString();
      const reversalId = `led_${idGen()}`;

      // Refund buyer and debit seller atomically + append wallet_transactions audit rows.
      // Energy disposition is explicit: delivered energy is NOT blindly restored to the listing.
      if (tx.wallets) {
        const sellerBal = tx.wallets.get(original.sellerId);
        const buyerBal = tx.wallets.get(original.buyerId);
        if (sellerBal !== null) {
          const sellerCents = toPaisa(sellerBal);
          if (sellerCents < totalCents) {
            throw E.insufficientSellerBalance(sellerBal, original.totalCredits);
          }
          const nextSellerBal = (sellerCents - totalCents) / 100;
          tx.wallets.set(original.sellerId, nextSellerBal);
          tx.wallets.appendTx?.({
            participantId: original.sellerId,
            ledgerId: reversalId,
            txType: 'REVERSAL_CLAWBACK',
            amountSc: original.totalCredits,
            direction: 'debit',
            balanceAfterSc: nextSellerBal,
            description: `Reversal clawback for trade #${original.id}: ${reason}`.slice(0, 255),
            createdAt: iso,
          });
        }
        if (buyerBal !== null) {
          const buyerCents = toPaisa(buyerBal);
          const nextBuyerBal = (buyerCents + totalCents) / 100;
          tx.wallets.set(original.buyerId, nextBuyerBal);
          tx.wallets.appendTx?.({
            participantId: original.buyerId,
            ledgerId: reversalId,
            txType: 'REVERSAL_REFUND',
            amountSc: original.totalCredits,
            direction: 'credit',
            balanceAfterSc: nextBuyerBal,
            description: `Reversal refund for trade #${original.id}: ${reason}`.slice(0, 255),
            createdAt: iso,
          });
        }
      }

      const reversal = {
        id: reversalId,
        tradeId: original.tradeId,
        entryType: 'REVERSAL',
        reversesLedgerId: original.id,
        reason,
        listingId: original.listingId,
        buyerId: original.buyerId,
        buyerName: original.buyerName,
        sellerId: original.sellerId,
        sellerName: original.sellerName,
        zoneId: original.zoneId ?? zoneIdOf(original.sellerId),
        quantityKwh: original.quantityKwh,
        pricePerKwh: original.pricePerKwh,
        totalCredits: original.totalCredits,
        totalCents,
        unit: PRICE_UNIT,
        energyDisposition: 'delivered_not_restored',
        status: 'reversal',
        createdAt: iso,
      };
      tx.ledger.append(reversal);
      return reversal;
    });

    return ledgerView(reversalEntry);
  }

  const page = ({ limit, offset }) => ({
    limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT,
    offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
  });
  const scopeOf = (actor) => (actor.role === 'operator' ? null : actor.id);

  async function listTrades(actor, { role = 'all', limit, offset } = {}) {
    requireActor(actor);
    if (!['all', 'buyer', 'seller'].includes(role)) {
      throw E.validation('role must be buyer, seller or all.');
    }
    const p = page({ limit, offset });
    return store.read((tx) => {
      const reversedTradeIds = new Set(
        tx.ledger
          .all()
          .filter((e) => e.entryType === 'REVERSAL' && e.reversesLedgerId != null)
          .map((e) => {
            const orig = tx.ledger.getEntryById(e.reversesLedgerId);
            return orig?.tradeId ?? e.tradeId;
          }),
      );
      return {
        trades: tx.trades
          .list(scopeOf(actor), { role, ...p })
          .map((t) => tradeView({ ...t, status: reversedTradeIds.has(t.id) ? 'reversed' : t.status })),
        ...p,
      };
    });
  }

  async function getTrade(actor, id) {
    requireActor(actor);
    return store.read((tx) => {
      const t = tx.trades.get(id);
      if (!t || (actor.role !== 'operator' && t.buyerId !== actor.id && t.sellerId !== actor.id)) {
        throw E.tradeNotFound();
      }
      const isReversed = tx.ledger
        .all()
        .some((e) => e.entryType === 'REVERSAL' && e.tradeId === t.id);
      return tradeView({ ...t, status: isReversed ? 'reversed' : t.status });
    });
  }

  async function listLedger(actor, { limit, offset } = {}) {
    requireActor(actor);
    const p = page({ limit, offset });
    return store.read((tx) => {
      const all = tx.ledger.forActor(scopeOf(actor)).reverse();
      const reversedIds = new Set(
        all
          .filter((e) => e.entryType === 'REVERSAL' && e.reversesLedgerId != null)
          .map((e) => String(e.reversesLedgerId)),
      );

      let summary = null;
      if (actor.role !== 'operator') {
        let b = 0,
          s = 0,
          spent = 0,
          earned = 0;
        for (const e of all) {
          if (e.entryType !== 'P2P_TRADE') continue;
          if (reversedIds.has(String(e.id))) continue; // net out reversed trades in summary
          if (e.buyerId === actor.id) {
            b += toMilliKwh(e.quantityKwh);
            spent += e.totalCents;
          }
          if (e.sellerId === actor.id) {
            s += toMilliKwh(e.quantityKwh);
            earned += e.totalCents;
          }
        }
        summary = {
          boughtKwh: fromMilliKwh(b),
          soldKwh: fromMilliKwh(s),
          spentCredits: spent / 100,
          earnedCredits: earned / 100,
          unit: PRICE_UNIT,
        };
      }
      return {
        entries: all.slice(p.offset, p.offset + p.limit).map((e) => ledgerView(e, reversedIds)),
        total: all.length,
        ...p,
        summary,
      };
    });
  }

  return { quote, execute, reverse, listTrades, getTrade, listLedger };
}
