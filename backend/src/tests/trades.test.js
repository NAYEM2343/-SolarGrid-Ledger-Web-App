import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createMockTradeStore } from '../repositories/mock/mockTradeStore.js';
import { createTradeService, parseQuantity } from '../modules/trades/trade.service.js';
import { createTradesRouter, createLedgerRouter } from '../modules/trades/trades.routes.js';
import { createErrorHandler } from '../middleware/errorHandler.js';

const PEOPLE = {
  p_alice: { id: 'p_alice', name: 'Alice Prosumer', role: 'prosumer', zoneId: 'z1' },
  p_bob: { id: 'p_bob', name: 'Bob Consumer', role: 'consumer', zoneId: 'z1' },
  p_cara: { id: 'p_cara', name: 'Cara Consumer', role: 'consumer', zoneId: 'z2' },
  p_op: { id: 'p_op', name: 'Grid Operator', role: 'operator', zoneId: 'z1' },
};
const NOW = new Date('2026-12-20T10:00:00.000Z');
const FUTURE = '2027-01-01T00:00:00.000Z';
const row = (o) => ({ id: 'l1', sellerId: 'p_alice', quantityKwh: 10, remainingKwh: 10, pricePerKwh: 0.12, status: 'open', expiresAt: FUTURE, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...o });

/** Fake listing port with the same contract as the real mockMarketplaceRepository adapter. */
function makeListingPort(rows) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]));
  let q = Promise.resolve();
  return {
    runExclusive(work) {
      const p = q.then(work);
      q = p.then(() => {}, () => {});
      return p;
    },
    read: (id) => (store.has(id) ? { ...store.get(id) } : null),
    write: (id, r) => store.set(id, { ...r }),
    raw: () => structuredClone([...store.entries()]),
  };
}

function setup(rows = [row(), row({ id: 'l2', remainingKwh: 2, quantityKwh: 2, pricePerKwh: 0.1 }), row({ id: 'l3', status: 'cancelled' }), row({ id: 'l4', expiresAt: '2026-12-19T00:00:00.000Z' }), row({ id: 'l5', pricePerKwh: 0.333, remainingKwh: 5 })]) {
  const port = makeListingPort(rows);
  const store = createMockTradeStore({ listingPort: port });
  let n = 0;
  const service = createTradeService({ store, participants: { get: (id) => PEOPLE[id] }, clock: () => NOW, idGen: () => `id${++n}` });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.actor = PEOPLE[req.get('x-demo-participant-id')]; next(); });
  app.use('/api/trades', createTradesRouter({ tradeService: service }));
  app.use('/api/ledger', createLedgerRouter({ tradeService: service }));
  app.use(createErrorHandler({ logger: { error: () => {} } }));
  return { port, store, service, app };
}
const state = (e) => ({ listings: e.port.raw(), trades: e.store.snapshot() });
const bob = PEOPLE.p_bob, alice = PEOPLE.p_alice;
const K = (n) => `trade-key-${String(n).padStart(4, '0')}`;

describe('parseQuantity', () => {
  it('accepts valid and rejects invalid input', () => {
    expect(parseQuantity('2.5')).toBe(2500);
    expect(parseQuantity(0.001)).toBe(1);
    for (const bad of ['0', '-1', 'abc', '', '1e3', '1.2345', NaN, null, undefined, {}, '1,5']) expect(() => parseQuantity(bad)).toThrow();
  });
});

describe('trade service', () => {
  let env;
  beforeEach(() => { env = setup(); });

  it('successful trade: server-derived values, listing reduced, one ledger entry', async () => {
    const { trade, replayed } = await env.service.execute(bob, { listingId: 'l1', quantityKwh: '2.5' }, K(1));
    expect(replayed).toBe(false);
    expect(trade).toMatchObject({ tradeId: 'trd_id1', buyerId: 'p_bob', buyerName: 'Bob Consumer', sellerId: 'p_alice', sellerName: 'Alice Prosumer', quantityKwh: 2.5, pricePerKwh: 0.12, totalCredits: 0.3, unit: 'credits', createdAt: NOW.toISOString() });
    expect(env.port.read('l1')).toMatchObject({ remainingKwh: 7.5, status: 'open' });
    expect(env.store.snapshot().ledger).toHaveLength(1);
    expect(env.store.snapshot().ledger[0].tradeId).toBe(trade.tradeId);
  });

  it('uses the shared rounding rule for the total', async () => {
    const { trade } = await env.service.execute(bob, { listingId: 'l5', quantityKwh: '1.234' }, K(1));
    expect(trade.totalCredits).toBe(0.41); // 1.234 * 0.333 = 0.4109 -> 0.41
  });

  it('buying the remainder marks the listing filled; further buys are rejected', async () => {
    await env.service.execute(bob, { listingId: 'l2', quantityKwh: '2' }, K(1));
    expect(env.port.read('l2')).toMatchObject({ remainingKwh: 0, status: 'filled' });
    await expect(env.service.execute(PEOPLE.p_cara, { listingId: 'l2', quantityKwh: '0.001' }, K(2))).rejects.toMatchObject({ code: 'LISTING_UNAVAILABLE' });
  });

  it('insufficient quantity: 409, nothing changes', async () => {
    const before = state(env);
    await expect(env.service.execute(bob, { listingId: 'l2', quantityKwh: '2.001' }, K(1))).rejects.toMatchObject({ code: 'INSUFFICIENT_QUANTITY', status: 409, details: { availableKwh: 2 } });
    expect(state(env)).toEqual(before);
  });

  it('invalid listing: unknown 404, cancelled/expired 409, bad shape 400; nothing changes', async () => {
    const before = state(env);
    await expect(env.service.execute(bob, { listingId: 'nope', quantityKwh: '1' }, K(1))).rejects.toMatchObject({ code: 'LISTING_NOT_FOUND', status: 404 });
    await expect(env.service.execute(bob, { listingId: 'l3', quantityKwh: '1' }, K(2))).rejects.toMatchObject({ code: 'LISTING_UNAVAILABLE' });
    await expect(env.service.execute(bob, { listingId: 'l4', quantityKwh: '1' }, K(3))).rejects.toMatchObject({ code: 'LISTING_UNAVAILABLE', details: { reason: 'expired' } });
    await expect(env.service.execute(bob, { listingId: 7, quantityKwh: '1' }, K(4))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    for (const q of ['0', '-1', 'x', undefined]) await expect(env.service.execute(bob, { listingId: 'l1', quantityKwh: q }, K(5))).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(state(env)).toEqual(before);
  });

  it('self-trade rejected (403); operators cannot buy; unauthenticated rejected', async () => {
    const before = state(env);
    await expect(env.service.execute(alice, { listingId: 'l1', quantityKwh: '1' }, K(1))).rejects.toMatchObject({ code: 'SELF_TRADE_NOT_ALLOWED', status: 403 });
    await expect(env.service.execute(PEOPLE.p_op, { listingId: 'l1', quantityKwh: '1' }, K(2))).rejects.toMatchObject({ code: 'OPERATOR_CANNOT_TRADE' });
    await expect(env.service.execute(undefined, { listingId: 'l1', quantityKwh: '1' }, K(3))).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(state(env)).toEqual(before);
  });

  it('inactive accounts are rejected with 403 ACCOUNT_INACTIVE directly in trade service', async () => {
    const before = state(env);
    const suspended = { id: 'p_bob', name: 'Bob Consumer', role: 'consumer', zoneId: 'z1', isActive: false };
    await expect(env.service.quote(suspended, { listingId: 'l1', quantityKwh: '1' })).rejects.toMatchObject({
      code: 'ACCOUNT_INACTIVE',
      status: 403,
    });
    await expect(env.service.execute(suspended, { listingId: 'l1', quantityKwh: '1' }, K(9))).rejects.toMatchObject({
      code: 'ACCOUNT_INACTIVE',
      status: 403,
    });
    await expect(env.service.listLedger(suspended)).rejects.toMatchObject({
      code: 'ACCOUNT_INACTIVE',
      status: 403,
    });
    expect(state(env)).toEqual(before);
  });

  it('missing or malformed idempotency key rejected', async () => {
    for (const k of [undefined, '', 'short', 'bad key!!', 'x'.repeat(200)]) await expect(env.service.execute(bob, { listingId: 'l1', quantityKwh: '1' }, k)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
  });

  it('duplicate request replays the original trade and writes nothing', async () => {
    const first = await env.service.execute(bob, { listingId: 'l1', quantityKwh: '1' }, K(1));
    const after = state(env);
    const second = await env.service.execute(bob, { listingId: 'l1', quantityKwh: '1.000' }, K(1));
    expect(second.replayed).toBe(true);
    expect(second.trade).toEqual(first.trade);
    expect(state(env)).toEqual(after);
    expect(env.port.read('l1').remainingKwh).toBe(9);
  });

  it('replay still works after the listing sells out', async () => {
    const first = await env.service.execute(bob, { listingId: 'l2', quantityKwh: '2' }, K(1));
    const again = await env.service.execute(bob, { listingId: 'l2', quantityKwh: '2' }, K(1));
    expect(again).toMatchObject({ replayed: true });
    expect(again.trade.tradeId).toBe(first.trade.tradeId);
  });

  it('same key + different payload -> IDEMPOTENCY_KEY_REUSED; keys are per buyer', async () => {
    await env.service.execute(bob, { listingId: 'l1', quantityKwh: '1' }, K(1));
    await expect(env.service.execute(bob, { listingId: 'l1', quantityKwh: '2' }, K(1))).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
    const cara = await env.service.execute(PEOPLE.p_cara, { listingId: 'l1', quantityKwh: '1' }, K(1));
    expect(cara.replayed).toBe(false);
  });

  it('10 concurrent identical submissions create exactly one trade', async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => env.service.execute(bob, { listingId: 'l1', quantityKwh: '1' }, K(1))));
    expect(rs.filter((r) => !r.replayed)).toHaveLength(1);
    expect(new Set(rs.map((r) => r.trade.tradeId)).size).toBe(1);
    expect(env.store.snapshot().ledger).toHaveLength(1);
    expect(env.port.read('l1').remainingKwh).toBe(9);
  });

  it('racing buyers for the last stock: one wins, remaining never negative', async () => {
    const out = await Promise.all(['p_bob', 'p_cara'].map((id, i) => env.service.execute(PEOPLE[id], { listingId: 'l2', quantityKwh: '2' }, K(i + 1)).then(() => 'ok', (e) => e.code)));
    expect(out.sort()).toEqual(['LISTING_UNAVAILABLE', 'ok']);
    expect(env.port.read('l2').remainingKwh).toBe(0);
  });

  for (const fault of ['listings.set', 'trades.insert', 'ledger.append', 'idempotency.put', 'commit']) {
    it(`failure at ${fault}: no partial listing/trade/ledger/idempotency state, and retry succeeds`, async () => {
      const before = state(env);
      env.store.setFault(fault, new Error(`boom ${fault}`));
      await expect(env.service.execute(bob, { listingId: 'l1', quantityKwh: '3' }, K(1))).rejects.toThrow(/boom/);
      expect(state(env)).toEqual(before);
      env.store.clearFaults();
      const retry = await env.service.execute(bob, { listingId: 'l1', quantityKwh: '3' }, K(1));
      expect(retry.replayed).toBe(false);
      expect(env.port.read('l1').remainingKwh).toBe(7);
      expect(env.store.snapshot().ledger).toHaveLength(1);
    });
  }

  it('quote writes nothing and equals the executed trade', async () => {
    const before = state(env);
    const q = await env.service.quote(bob, { listingId: 'l5', quantityKwh: '1.234' });
    expect(state(env)).toEqual(before);
    const { trade } = await env.service.execute(bob, { listingId: 'l5', quantityKwh: '1.234' }, K(1));
    expect(q.totalCredits).toBe(trade.totalCredits);
  });

  it('history and ledger are scoped to parties; operators see all; non-parties get 404', async () => {
    const { trade } = await env.service.execute(bob, { listingId: 'l1', quantityKwh: '1' }, K(1));
    await env.service.execute(PEOPLE.p_cara, { listingId: 'l2', quantityKwh: '1' }, K(2));
    expect((await env.service.listTrades(bob)).trades).toHaveLength(1);
    expect((await env.service.listTrades(alice, { role: 'seller' })).trades).toHaveLength(2);
    expect((await env.service.listTrades(PEOPLE.p_op)).trades).toHaveLength(2);
    await expect(env.service.getTrade(PEOPLE.p_cara, trade.tradeId)).rejects.toMatchObject({ code: 'TRADE_NOT_FOUND' });
    const l = await env.service.listLedger(alice);
    expect(l.total).toBe(2);
    expect(l.summary).toMatchObject({ soldKwh: 2, earnedCredits: 0.22, boughtKwh: 0 });
    expect((await env.service.listLedger(PEOPLE.p_op)).summary).toBeNull();
  });
});

describe('HTTP', () => {
  let env;
  beforeEach(() => { env = setup(); });
  const post = (e, body, key, who = 'p_bob') => { const r = request(e.app).post('/api/trades').set('x-demo-participant-id', who); if (key) r.set('idempotency-key', key); return r.send(body); };

  it('201 then 200 replay; ledger + history + detail show it', async () => {
    const a = await post(env, { listingId: 'l1', quantityKwh: '2' }, K(1));
    expect(a.status).toBe(201);
    expect(a.body.success).toBe(true);
    expect(a.body.data.trade).toMatchObject({ buyerName: 'Bob Consumer', sellerName: 'Alice Prosumer', quantityKwh: 2, pricePerKwh: 0.12, totalCredits: 0.24 });
    const b = await post(env, { listingId: 'l1', quantityKwh: '2' }, K(1));
    expect(b.status).toBe(200);
    expect(b.headers['idempotency-replayed']).toBe('true');
    expect(b.body.data.trade.tradeId).toBe(a.body.data.trade.tradeId);
    const led = await request(env.app).get('/api/ledger').set('x-demo-participant-id', 'p_bob');
    expect(led.body.success).toBe(true);
    expect(led.body.data.entries).toHaveLength(1);
    expect(led.body.data.summary.spentCredits).toBe(0.24);
    expect((await request(env.app).get(`/api/trades/${a.body.data.trade.tradeId}`).set('x-demo-participant-id', 'p_cara')).status).toBe(404);
  });

  it('client-sent totals and identities are ignored', async () => {
    const r = await post(env, { listingId: 'l1', quantityKwh: '1', totalCredits: 0, pricePerKwh: 0.0001, buyerId: 'p_op', sellerId: 'p_bob', tradeId: 'trd_forged', createdAt: '2000-01-01' }, K(1));
    expect(r.status).toBe(201);
    expect(r.body.success).toBe(true);
    expect(r.body.data.trade).toMatchObject({ buyerId: 'p_bob', sellerId: 'p_alice', pricePerKwh: 0.12, totalCredits: 0.12, createdAt: NOW.toISOString() });
    expect(r.body.data.trade.tradeId).not.toBe('trd_forged');
  });

  it('maps errors: 400 key, 409 insufficient, 404 listing, 403 self-trade, 401 no actor; no state change', async () => {
    const before = state(env);
    expect((await post(env, { listingId: 'l1', quantityKwh: '1' }, undefined)).status).toBe(400);
    const ins = await post(env, { listingId: 'l2', quantityKwh: '3' }, K(1));
    expect([ins.status, ins.body.error.code, ins.body.error.details.availableKwh]).toEqual([409, 'INSUFFICIENT_QUANTITY', 2]);
    expect((await post(env, { listingId: 'zzz', quantityKwh: '1' }, K(2))).status).toBe(404);
    expect((await post(env, { listingId: 'l1', quantityKwh: '1' }, K(3), 'p_alice')).status).toBe(403);
    expect((await post(env, { listingId: 'l1', quantityKwh: '1' }, K(4), 'nobody')).status).toBe(401);
    expect(state(env)).toEqual(before);
  });

  it('malformed JSON is a 400 and changes nothing', async () => {
    const before = state(env);
    const r = await request(env.app).post('/api/trades').set('x-demo-participant-id', 'p_bob').set('idempotency-key', K(1)).set('content-type', 'application/json').send('{"listingId": ');
    expect(r.status).toBe(400);
    expect(state(env)).toEqual(before);
  });
});
