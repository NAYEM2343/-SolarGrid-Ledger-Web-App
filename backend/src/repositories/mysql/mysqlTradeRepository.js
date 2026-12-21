import { fromMilliKwh, toMilliKwh } from '../../shared/energy.js';
import { PRICE_UNIT } from '../../shared/constants.js';
import { tradeErrors as E, TradeError } from '../../modules/trades/trade.errors.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const QTY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const toIsoUtc = (value) => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const str = String(value);
  if (str.endsWith('Z')) return str;
  const parsed = new Date(str.replace(' ', 'T') + 'Z');
  return Number.isNaN(parsed.getTime()) ? str : parsed.toISOString();
};

const toMysqlDatetime = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp: ${value}`);
  return d.toISOString().replace('T', ' ').replace('Z', '');
};

function parseQuantity(input) {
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
  return { milli, text: fromMilliKwh(milli).toFixed(3) };
}

function parseListingId(raw) {
  const text = String(raw ?? '').trim();
  if (!/^[1-9]\d{0,18}$/.test(text)) {
    throw E.validation('listingId must be a positive integer.');
  }
  return Number(text);
}

const mapTradeView = (row) => ({
  tradeId: Number(row.id),
  listingId: Number(row.listing_id),
  buyerId: Number(row.buyer_id),
  buyerName: row.buyer_name,
  sellerId: Number(row.seller_id),
  sellerName: row.seller_name,
  zoneId: Number(row.zone_id),
  quantityKwh: Number(row.quantity_kwh),
  pricePerKwh: Number(row.unit_price),
  totalCredits: Number(row.total_amount),
  unit: PRICE_UNIT,
  status: row.effective_status ?? 'completed',
  createdAt: toIsoUtc(row.created_at),
});

const mapLedgerView = (row) => ({
  entryId: Number(row.id),
  entryType: row.entry_type,
  reversesLedgerId:
    row.reverses_ledger_id === null || row.reverses_ledger_id === undefined
      ? null
      : Number(row.reverses_ledger_id),
  reason: row.reason ?? null,
  ...mapTradeView(row),
});

/**
 * MySQL 8.4 atomic trade & ledger service matching the Task 08 tradeService contract.
 * Schema (01_create_tables.sql):
 *   energy_listings (id, seller_id, quantity_kwh, remaining_kwh, price_per_kwh, status, expires_at)
 *   participants    (id, zone_id, full_name, role, wallet_balance, is_active)
 *   energy_ledger   (id, entry_type, listing_id, buyer_id, seller_id, zone_id,
 *                    quantity_kwh, unit_price, total_amount, idempotency_key,
 *                    reverses_ledger_id, reason, created_at)
 *
 * ACID Guarantees:
 *   - Dedicated connection per execute() call
 *   - READ COMMITTED + SELECT ... FOR UPDATE on listing row (serializes concurrent buyers)
 *   - Sorted-ID FOR UPDATE locks on buyer and seller wallets (prevents deadlocks)
 *   - Server-side SQL ROUND(qty * price_per_kwh, 2) from locked listing row
 *   - Optimistic WHERE guard on listing UPDATE (status='open' AND remaining_kwh=?)
 *   - DB-backed UNIQUE(buyer_id, idempotency_key) replay protection
 *   - ROLLBACK on any failure; connection always released in finally
 */
export function createMysqlTradeService({ pool, clock = () => new Date() }) {
  const requireActor = (actor) => {
    if (!actor || !actor.id) throw E.unauthenticated();
  };

  const page = ({ limit, offset }) => ({
    limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT,
    offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
  });

  async function fetchLedgerByIdempotencyKey(buyerId, key) {
    const [rows] = await pool.query(
      `SELECT e.id, e.entry_type, e.listing_id, e.buyer_id, e.seller_id, e.zone_id,
              e.quantity_kwh, e.unit_price, e.total_amount, e.created_at,
              b.full_name AS buyer_name, s.full_name AS seller_name,
              CASE
                WHEN e.entry_type = 'REVERSAL' THEN 'reversal'
                WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                  THEN 'reversed'
                ELSE 'completed'
              END AS effective_status
         FROM energy_ledger e
         JOIN participants b ON b.id = e.buyer_id
         JOIN participants s ON s.id = e.seller_id
        WHERE e.buyer_id = ? AND e.idempotency_key = ?
        LIMIT 1`,
      [buyerId, key],
    );
    return rows[0] ?? null;
  }

  async function quote(actor, body) {
    requireActor(actor);
    if (actor.role === 'operator') throw E.roleNotAllowed();
    const listingId = parseListingId(body?.listingId);
    const { milli, text } = parseQuantity(body?.quantityKwh);
    const now = clock();

    const [rows] = await pool.query(
      `SELECT l.id, l.seller_id, s.full_name AS seller_name,
              l.price_per_kwh, l.remaining_kwh, l.status, l.expires_at
         FROM energy_listings l
         JOIN participants s ON s.id = l.seller_id
        WHERE l.id = ?
        LIMIT 1`,
      [listingId],
    );
    const listing = rows[0];
    if (!listing) throw E.listingNotFound();
    if (listing.status === 'cancelled') throw E.listingUnavailable('cancelled');
    if (listing.status === 'filled') throw E.listingUnavailable('sold out');
    if (listing.status !== 'open') throw E.listingUnavailable(String(listing.status));
    if (listing.expires_at && new Date(toIsoUtc(listing.expires_at)) <= now) {
      throw E.listingUnavailable('expired');
    }
    if (Number(listing.seller_id) === Number(actor.id)) throw E.selfTrade();

    const remainingMilli = toMilliKwh(Number(listing.remaining_kwh));
    if (remainingMilli <= 0) throw E.listingUnavailable('sold out');
    if (milli > remainingMilli) throw E.insufficient(Number(listing.remaining_kwh), Number(text));

    const [[calc]] = await pool.query(
      `SELECT ROUND(? * price_per_kwh, 2) AS total_amount FROM energy_listings WHERE id = ?`,
      [text, listingId],
    );

    return {
      listingId,
      sellerId: Number(listing.seller_id),
      sellerName: listing.seller_name,
      quantityKwh: Number(text),
      pricePerKwh: Number(listing.price_per_kwh),
      totalCredits: Number(calc.total_amount),
      unit: PRICE_UNIT,
      quotedAt: now.toISOString(),
      indicative: true,
    };
  }

  async function execute(actor, body, key) {
    requireActor(actor);
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) throw E.keyRequired();
    if (actor.role === 'operator') throw E.roleNotAllowed();

    const listingId = parseListingId(body?.listingId);
    const { milli, text: qtyText } = parseQuantity(body?.quantityKwh);
    const buyerId = Number(actor.id);
    const now = clock();
    const nowSql = toMysqlDatetime(now);

    const conn = await pool.getConnection();
    let rolledBack = false;
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();

      // 1. Lock the target listing row to serialize concurrent buyers.
      const [listingRows] = await conn.query(
        `SELECT l.id, l.seller_id, s.zone_id AS seller_zone_id, s.full_name AS seller_name,
                l.price_per_kwh, l.remaining_kwh, l.status, l.expires_at
           FROM energy_listings l
           JOIN participants s ON s.id = l.seller_id
          WHERE l.id = ?
          FOR UPDATE`,
        [listingId],
      );
      const listing = listingRows[0];
      if (!listing) throw E.listingNotFound();
      if (listing.status === 'cancelled') throw E.listingUnavailable('cancelled');
      if (listing.status === 'filled') throw E.listingUnavailable('sold out');
      if (listing.status !== 'open') throw E.listingUnavailable(String(listing.status));
      if (listing.expires_at && new Date(toIsoUtc(listing.expires_at)) <= now) {
        throw E.listingUnavailable('expired');
      }

      const sellerId = Number(listing.seller_id);
      if (sellerId === buyerId) throw E.selfTrade();

      const remainingMilli = toMilliKwh(Number(listing.remaining_kwh));
      if (remainingMilli <= 0) throw E.listingUnavailable('sold out');
      if (milli > remainingMilli) {
        throw E.insufficient(Number(listing.remaining_kwh), Number(qtyText));
      }

      // 2. Lock buyer and seller wallets in sorted ID order to prevent deadlocks.
      const [idA, idB] = [buyerId, sellerId].sort((a, b) => a - b);
      const [walletRows] = await conn.query(
        `SELECT id, full_name, role, wallet_balance
           FROM participants
          WHERE id IN (?, ?)
          ORDER BY id ASC
          FOR UPDATE`,
        [idA, idB],
      );
      const byId = new Map(walletRows.map((r) => [Number(r.id), r]));
      const buyer = byId.get(buyerId);
      const seller = byId.get(sellerId);
      if (!buyer) throw E.unauthenticated();
      if (buyer.role === 'operator') throw E.roleNotAllowed();
      if (!seller) throw new Error(`Seller ${sellerId} missing for listing ${listingId}`);

      // 3. Compute authoritative total strictly in SQL from the locked listing row.
      const [[calc]] = await conn.query(
        `SELECT ROUND(? * price_per_kwh, 2) AS total_amount
           FROM energy_listings
          WHERE id = ?`,
        [qtyText, listingId],
      );
      const totalAmount = calc.total_amount;

      if (Number(buyer.wallet_balance) < Number(totalAmount)) {
        throw new TradeError(
          'INSUFFICIENT_BALANCE',
          409,
          'Buyer wallet balance is insufficient for this trade.',
        );
      }

      const remainingAfterMilli = remainingMilli - milli;
      const remainingAfter = fromMilliKwh(remainingAfterMilli).toFixed(3);
      const nextStatus = remainingAfterMilli === 0 ? 'filled' : 'open';

      // 4. Update listing with belt-and-suspenders optimistic predicate.
      const [upd] = await conn.query(
        `UPDATE energy_listings
            SET remaining_kwh = ?,
                status = ?,
                updated_at = ?
          WHERE id = ?
            AND status = 'open'
            AND remaining_kwh = ?`,
        [remainingAfter, nextStatus, nowSql, listingId, listing.remaining_kwh],
      );
      if (upd.affectedRows !== 1) {
        throw new Error('Listing changed unexpectedly under lock.');
      }

      // 5. Update buyer and seller wallets.
      await conn.query(
        `UPDATE participants SET wallet_balance = wallet_balance - ? WHERE id = ?`,
        [totalAmount, buyerId],
      );
      await conn.query(
        `UPDATE participants SET wallet_balance = wallet_balance + ? WHERE id = ?`,
        [totalAmount, sellerId],
      );

      // 6. Insert immutable append-only ledger record (UNIQUE buyer_id + idempotency_key).
      let insertId;
      try {
        const [ins] = await conn.query(
          `INSERT INTO energy_ledger
             (entry_type, listing_id, buyer_id, seller_id, zone_id,
              quantity_kwh, unit_price, total_amount, idempotency_key, created_at)
           VALUES ('P2P_TRADE', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            listingId,
            buyerId,
            sellerId,
            listing.seller_zone_id,
            qtyText,
            listing.price_per_kwh,
            totalAmount,
            key,
            nowSql,
          ],
        );
        insertId = ins.insertId;
      } catch (err) {
        if (err?.code === 'ER_DUP_ENTRY') {
          await conn.rollback();
          rolledBack = true;
          const existing = await fetchLedgerByIdempotencyKey(buyerId, key);
          if (existing) {
            const sameListing = Number(existing.listing_id) === listingId;
            const sameQty = toMilliKwh(Number(existing.quantity_kwh)) === milli;
            if (!sameListing || !sameQty) {
              throw E.keyReused();
            }
            return { trade: mapTradeView(existing), replayed: true };
          }
          throw E.keyReused();
        }
        throw err;
      }

      await conn.commit();

      return {
        trade: {
          tradeId: Number(insertId),
          listingId,
          buyerId,
          buyerName: buyer.full_name,
          sellerId,
          sellerName: seller.full_name,
          zoneId: Number(listing.seller_zone_id),
          quantityKwh: Number(qtyText),
          pricePerKwh: Number(listing.price_per_kwh),
          totalCredits: Number(totalAmount),
          unit: PRICE_UNIT,
          status: 'completed',
          createdAt: now.toISOString(),
        },
        replayed: false,
      };
    } catch (err) {
      if (!rolledBack) {
        try {
          await conn.rollback();
        } catch {
          // Ignore rollback failure on an already closed connection.
        }
      }
      throw err;
    } finally {
      conn.release();
    }
  }

  async function listTrades(actor, { role = 'all', limit, offset } = {}) {
    requireActor(actor);
    if (!['all', 'buyer', 'seller'].includes(role)) {
      throw E.validation('role must be buyer, seller or all.');
    }
    const p = page({ limit, offset });
    const clauses = ["e.entry_type = 'P2P_TRADE'"];
    const params = [];

    if (actor.role !== 'operator') {
      if (role === 'buyer') {
        clauses.push('e.buyer_id = ?');
        params.push(actor.id);
      } else if (role === 'seller') {
        clauses.push('e.seller_id = ?');
        params.push(actor.id);
      } else {
        clauses.push('(e.buyer_id = ? OR e.seller_id = ?)');
        params.push(actor.id, actor.id);
      }
    }

    const [rows] = await pool.query(
      `SELECT e.id, e.entry_type, e.listing_id, e.buyer_id, e.seller_id, e.zone_id,
              e.quantity_kwh, e.unit_price, e.total_amount, e.created_at,
              b.full_name AS buyer_name, s.full_name AS seller_name,
              CASE
                WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                  THEN 'reversed'
                ELSE 'completed'
              END AS effective_status
         FROM energy_ledger e
         JOIN participants b ON b.id = e.buyer_id
         JOIN participants s ON s.id = e.seller_id
        WHERE ${clauses.join(' AND ')}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ? OFFSET ?`,
      [...params, p.limit, p.offset],
    );

    return { trades: rows.map(mapTradeView), ...p };
  }

  async function getTrade(actor, id) {
    requireActor(actor);
    const [rows] = await pool.query(
      `SELECT e.id, e.entry_type, e.listing_id, e.buyer_id, e.seller_id, e.zone_id,
              e.quantity_kwh, e.unit_price, e.total_amount, e.created_at,
              b.full_name AS buyer_name, s.full_name AS seller_name,
              CASE
                WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                  THEN 'reversed'
                ELSE 'completed'
              END AS effective_status
         FROM energy_ledger e
         JOIN participants b ON b.id = e.buyer_id
         JOIN participants s ON s.id = e.seller_id
        WHERE e.id = ?
          AND e.entry_type = 'P2P_TRADE'
        LIMIT 1`,
      [id],
    );
    const row = rows[0];
    if (
      !row ||
      (actor.role !== 'operator' &&
        Number(row.buyer_id) !== Number(actor.id) &&
        Number(row.seller_id) !== Number(actor.id))
    ) {
      throw E.tradeNotFound();
    }
    return mapTradeView(row);
  }

  async function listLedger(actor, { limit, offset } = {}) {
    requireActor(actor);
    const p = page({ limit, offset });
    const isOperator = actor.role === 'operator';
    const where = isOperator ? '' : 'WHERE (e.buyer_id = ? OR e.seller_id = ?)';
    const whereParams = isOperator ? [] : [actor.id, actor.id];

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM energy_ledger e ${where}`,
      whereParams,
    );

    const [rows] = await pool.query(
      `SELECT e.id, e.entry_type, e.listing_id, e.buyer_id, e.seller_id, e.zone_id,
              e.quantity_kwh, e.unit_price, e.total_amount, e.reverses_ledger_id, e.reason,
              e.created_at,
              b.full_name AS buyer_name, s.full_name AS seller_name,
              CASE
                WHEN e.entry_type = 'REVERSAL' THEN 'reversal'
                WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                  THEN 'reversed'
                ELSE 'completed'
              END AS effective_status
         FROM energy_ledger e
         JOIN participants b ON b.id = e.buyer_id
         JOIN participants s ON s.id = e.seller_id
         ${where}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ? OFFSET ?`,
      [...whereParams, p.limit, p.offset],
    );

    let summary = null;
    if (!isOperator) {
      const [[sumRow]] = await pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN buyer_id = ? THEN quantity_kwh ELSE 0 END), 0) AS bought_kwh,
           COALESCE(SUM(CASE WHEN seller_id = ? THEN quantity_kwh ELSE 0 END), 0) AS sold_kwh,
           COALESCE(SUM(CASE WHEN buyer_id = ? THEN total_amount ELSE 0 END), 0) AS spent_credits,
           COALESCE(SUM(CASE WHEN seller_id = ? THEN total_amount ELSE 0 END), 0) AS earned_credits
           FROM energy_ledger
          WHERE entry_type = 'P2P_TRADE'
            AND (buyer_id = ? OR seller_id = ?)`,
        [actor.id, actor.id, actor.id, actor.id, actor.id, actor.id],
      );
      summary = {
        boughtKwh: Number(sumRow?.bought_kwh ?? 0),
        soldKwh: Number(sumRow?.sold_kwh ?? 0),
        spentCredits: Number(sumRow?.spent_credits ?? 0),
        earnedCredits: Number(sumRow?.earned_credits ?? 0),
        unit: PRICE_UNIT,
      };
    }

    return {
      entries: rows.map(mapLedgerView),
      total: Number(countRow?.total ?? 0),
      ...p,
      summary,
    };
  }

  async function listAllLedgerForReporting() {
    const [rows] = await pool.query(
      `SELECT e.id, e.listing_id, e.seller_id, e.buyer_id, e.zone_id,
              e.quantity_kwh, e.unit_price, e.total_amount, e.created_at,
              CASE
                WHEN e.entry_type = 'REVERSAL' THEN 'reversal'
                WHEN EXISTS (SELECT 1 FROM energy_ledger r WHERE r.reverses_ledger_id = e.id)
                  THEN 'reversed'
                ELSE 'completed'
              END AS effective_status
         FROM energy_ledger e
        ORDER BY e.created_at ASC, e.id ASC`,
    );
    return rows.map((e) => ({
      id: Number(e.id),
      listingId: Number(e.listing_id),
      sellerId: Number(e.seller_id),
      buyerId: Number(e.buyer_id),
      zoneId: Number(e.zone_id),
      quantityKwh: Number(e.quantity_kwh),
      pricePerKwh: Number(e.unit_price),
      totalAmount: Number(e.total_amount),
      status: e.effective_status,
      executedAt: toIsoUtc(e.created_at),
    }));
  }

  /**
   * Operator-only append-only ledger reversal.
   * NEVER executes UPDATE or DELETE on energy_ledger; inserts a new REVERSAL row
   * linking reverses_ledger_id = original.id, refunds buyer, and debits seller.
   */
  async function reverse(actor, entryId, body) {
    requireActor(actor);
    if (actor.role !== 'operator') throw E.operatorOnly();

    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 255) {
      throw E.validation('A non-empty reason (up to 255 characters) is required to reverse a trade.');
    }

    const numericId = parseListingId(entryId);
    const now = clock();
    const nowSql = toMysqlDatetime(now);

    const conn = await pool.getConnection();
    let rolledBack = false;
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();

      const [origRows] = await conn.query(
        `SELECT id, entry_type, listing_id, buyer_id, seller_id, zone_id,
                quantity_kwh, unit_price, total_amount
           FROM energy_ledger
          WHERE id = ?
          LIMIT 1`,
        [numericId],
      );
      const original = origRows[0];
      if (!original) throw E.ledgerNotFound();
      if (original.entry_type !== 'P2P_TRADE') throw E.notReversible();

      const [existingRev] = await conn.query(
        `SELECT 1 AS found FROM energy_ledger WHERE reverses_ledger_id = ? LIMIT 1`,
        [original.id],
      );
      if (existingRev.length > 0) throw E.alreadyReversed();

      const buyerId = Number(original.buyer_id);
      const sellerId = Number(original.seller_id);
      const totalAmount = original.total_amount;

      // Lock buyer and seller wallets in sorted ID order to prevent deadlocks.
      const [idA, idB] = [buyerId, sellerId].sort((a, b) => a - b);
      const [walletRows] = await conn.query(
        `SELECT id, full_name, wallet_balance
           FROM participants
          WHERE id IN (?, ?)
          ORDER BY id ASC
          FOR UPDATE`,
        [idA, idB],
      );
      const byId = new Map(walletRows.map((r) => [Number(r.id), r]));
      const buyer = byId.get(buyerId);
      const seller = byId.get(sellerId);
      if (!seller || Number(seller.wallet_balance) < Number(totalAmount)) {
        throw E.insufficientSellerBalance(
          Number(seller?.wallet_balance ?? 0),
          Number(totalAmount),
        );
      }

      // Debit seller, refund buyer.
      await conn.query(
        `UPDATE participants SET wallet_balance = wallet_balance - ? WHERE id = ?`,
        [totalAmount, sellerId],
      );
      await conn.query(
        `UPDATE participants SET wallet_balance = wallet_balance + ? WHERE id = ?`,
        [totalAmount, buyerId],
      );

      let insertId;
      try {
        const [ins] = await conn.query(
          `INSERT INTO energy_ledger
             (entry_type, listing_id, buyer_id, seller_id, zone_id,
              quantity_kwh, unit_price, total_amount, idempotency_key,
              reverses_ledger_id, reason, created_at)
           VALUES ('REVERSAL', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
          [
            original.listing_id,
            buyerId,
            sellerId,
            original.zone_id,
            original.quantity_kwh,
            original.unit_price,
            totalAmount,
            original.id,
            reason,
            nowSql,
          ],
        );
        insertId = ins.insertId;
      } catch (err) {
        if (err?.code === 'ER_DUP_ENTRY') {
          await conn.rollback();
          rolledBack = true;
          throw E.alreadyReversed();
        }
        throw err;
      }

      await conn.commit();

      return {
        entryId: Number(insertId),
        entryType: 'REVERSAL',
        reversesLedgerId: Number(original.id),
        reason,
        tradeId: Number(original.id),
        listingId: Number(original.listing_id),
        buyerId,
        buyerName: buyer?.full_name ?? String(buyerId),
        sellerId,
        sellerName: seller.full_name,
        zoneId: Number(original.zone_id),
        quantityKwh: Number(original.quantity_kwh),
        pricePerKwh: Number(original.unit_price),
        totalCredits: Number(totalAmount),
        unit: PRICE_UNIT,
        status: 'reversal',
        createdAt: now.toISOString(),
      };
    } catch (err) {
      if (!rolledBack) {
        try {
          await conn.rollback();
        } catch {
          // Ignore rollback failure on an already closed connection.
        }
      }
      throw err;
    } finally {
      conn.release();
    }
  }

  return { quote, execute, reverse, listTrades, getTrade, listLedger, listAllLedgerForReporting };
}
