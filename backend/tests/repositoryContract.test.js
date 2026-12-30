import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createRepositories } from '../src/repositories/index.js';
import { DEMO_IDENTITY_HEADER } from '../src/shared/constants.js';

const runMysql = process.env.RUN_MYSQL_CONTRACT_TESTS === 'true' && process.env.DATA_SOURCE === 'mysql';
const mode = runMysql ? 'mysql' : 'mock';

function buildTestApp() {
  if (runMysql) {
    const config = loadConfig(process.env);
    const repos = createRepositories(config);
    return {
      app: createApp({
        repository: repos.energy,
        marketplaceRepository: repos.marketplace,
        tradeService: repos.tradeService,
        dbPool: repos.pool,
        config,
        clock: () => new Date('2026-12-19T00:00:00.000Z'),
        logger: { error: () => {} },
      }),
      close: () => repos.pool?.end(),
    };
  }
  const config = { nodeEnv: 'test', dataSource: 'mock', corsOrigin: 'http://localhost:5173' };
  const repos = createRepositories(config);
  return {
    app: createApp({
      repository: repos.energy,
      marketplaceRepository: repos.marketplace,
      tradeService: repos.tradeService,
      dbPool: repos.pool,
      config,
      logger: { error: () => {} },
    }),
    close: async () => {},
  };
}

describe(`Repository Contract Suite (${mode})`, () => {
  it('lists participants including operator Kamal Sarker and exposes wallet balances', async () => {
    const { app, close } = buildTestApp();
    try {
      const res = await request(app)
        .get('/api/participants')
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const operator = res.body.data.find((p) => p.role === 'operator');
      expect(operator).toMatchObject({ name: 'Kamal Sarker', role: 'operator', walletBalance: 0 });
      const mitu = res.body.data.find((p) => p.name === 'Mitu Akter');
      expect(mitu.walletBalance).toBe(2.4);
    } finally {
      await close();
    }
  });

  it('blocks operator from creating listings and executing trades', async () => {
    const { app, close } = buildTestApp();
    try {
      const createRes = await request(app)
        .post('/api/listings')
        .set(DEMO_IDENTITY_HEADER, '10')
        .send({ quantityKwh: 5, pricePerKwh: 7.5 });
      expect(createRes.status).toBe(403);
      expect(createRes.body.error.code).toBe('OPERATOR_CANNOT_TRADE');

      const tradeRes = await request(app)
        .post('/api/trades')
        .set(DEMO_IDENTITY_HEADER, '10')
        .set('Idempotency-Key', 'contract-op-block-01')
        .send({ listingId: '1', quantityKwh: '1' });
      expect(tradeRes.status).toBe(403);
      expect(tradeRes.body.error.code).toBe('OPERATOR_CANNOT_TRADE');
    } finally {
      await close();
    }
  });

  it('reports derived expired status on listing 8 (stored open, past expires_at)', async () => {
    const { app, close } = buildTestApp();
    try {
      const res = await request(app).get('/api/listings/8');
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('expired');
      expect(res.body.data.storedStatus).toBe('open');
    } finally {
      await close();
    }
  });

  it('creates an unverified reading, blocks non-operator verification, and lets operator verify to raise surplus', async () => {
    const { app, close } = buildTestApp();
    try {
      const capBefore = await request(app)
        .get('/api/participants/1/listing-capacity')
        .set(DEMO_IDENTITY_HEADER, '1');
      const beforeSurplus = capBefore.body.data.verifiedSurplusKwh;

      const created = await request(app)
        .post('/api/readings')
        .set(DEMO_IDENTITY_HEADER, '1')
        .send({
          participantId: 1,
          recordedAt: new Date(Date.now() - 3600_000).toISOString(),
          generatedKwh: 20,
          consumedKwh: 5,
          batteryStateOfChargePct: 80,
        });
      expect(created.status).toBe(201);
      expect(created.body.data.verificationStatus).toBe('unverified');
      const readingId = created.body.data.id;

      // Unverified reading must NOT change verified surplus yet.
      const capMid = await request(app)
        .get('/api/participants/1/listing-capacity')
        .set(DEMO_IDENTITY_HEADER, '1');
      expect(capMid.body.data.verifiedSurplusKwh).toBe(beforeSurplus);

      // Non-operator verify -> 403 OPERATOR_ONLY
      const forbidden = await request(app)
        .patch(`/api/readings/${readingId}/verify`)
        .set(DEMO_IDENTITY_HEADER, '1');
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe('OPERATOR_ONLY');

      // Operator verify -> 200 and surplus increases by +15 kWh
      const verified = await request(app)
        .patch(`/api/readings/${readingId}/verify`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(verified.status).toBe(200);
      expect(verified.body.data.verificationStatus).toBe('verified');
      expect(verified.body.data.verifiedBy).toBe(10);

      const capAfter = await request(app)
        .get('/api/participants/1/listing-capacity')
        .set(DEMO_IDENTITY_HEADER, '1');
      expect(capAfter.body.data.verifiedSurplusKwh).toBeCloseTo(beforeSurplus + 15, 3);

      // Re-verifying -> 409 ALREADY_VERIFIED
      const dup = await request(app)
        .patch(`/api/readings/${readingId}/verify`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('ALREADY_VERIFIED');

      // Deleting a verified reading -> 409 CANNOT_DELETE_VERIFIED_READING
      const delVerified = await request(app)
        .delete(`/api/readings/${readingId}`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(delVerified.status).toBe(409);
      expect(delVerified.body.error.code).toBe('CANNOT_DELETE_VERIFIED_READING');

      // Create another unverified reading, block non-owner non-operator delete, allow operator delete
      const created2 = await request(app)
        .post('/api/readings')
        .set(DEMO_IDENTITY_HEADER, '1')
        .send({
          participantId: 1,
          recordedAt: '2026-12-20T06:00:00Z',
          generatedKwh: 5,
          consumedKwh: 2,
        });
      expect(created2.status).toBe(201);
      const unverifiedId = created2.body.data.id;

      const forbiddenDel = await request(app)
        .delete(`/api/readings/${unverifiedId}`)
        .set(DEMO_IDENTITY_HEADER, '3');
      expect(forbiddenDel.status).toBe(403);

      const opDel = await request(app)
        .delete(`/api/readings/${unverifiedId}`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(opDel.status).toBe(200);
      expect(opDel.body.data).toMatchObject({ id: unverifiedId, deleted: true });

      const missingDel = await request(app)
        .delete(`/api/readings/${unverifiedId}`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(missingDel.status).toBe(404);
    } finally {
      await close();
    }
  });

  it('enforces wallet balance, idempotent replay, append-only reversal, and double-reversal guard', async () => {
    const { app, close } = buildTestApp();
    try {
      // Mitu (id=9, Agrabad, balance 2.40) tries to buy 1 kWh from same-zone Listing #4 (Agrabad, 6.90) -> 409 INSUFFICIENT_BALANCE
      const broke = await request(app)
        .post('/api/trades')
        .set(DEMO_IDENTITY_HEADER, '9')
        .set('Idempotency-Key', 'contract-broke-001')
        .send({ listingId: '4', quantityKwh: '1' });
      expect(broke.status).toBe(409);
      expect(broke.body.error.code).toBe('INSUFFICIENT_BALANCE');

      // Selina (id=3, balance 106.34) buys 2 kWh from Amina (id=1, balance 538.75) at 8.50 = 17.00
      const exec = await request(app)
        .post('/api/trades')
        .set(DEMO_IDENTITY_HEADER, '3')
        .set('Idempotency-Key', 'contract-ok-0001')
        .send({ listingId: '1', quantityKwh: '2' });
      expect(exec.status).toBe(201);
      expect(exec.body.success).toBe(true);
      const tradeId = exec.body.data.trade.tradeId;

      // Wallet reconciliation after trade
      const partsAfter = await request(app)
        .get('/api/participants')
        .set(DEMO_IDENTITY_HEADER, '10');
      const selinaAfter = partsAfter.body.data.find((p) => p.id === 3);
      const aminaAfter = partsAfter.body.data.find((p) => p.id === 1);
      expect(selinaAfter.walletBalance).toBeCloseTo(89.34, 2);
      expect(aminaAfter.walletBalance).toBeCloseTo(555.75, 2);

      // Idempotent replay -> 200, no double charge
      const replay = await request(app)
        .post('/api/trades')
        .set(DEMO_IDENTITY_HEADER, '3')
        .set('Idempotency-Key', 'contract-ok-0001')
        .send({ listingId: '1', quantityKwh: '2' });
      expect(replay.status).toBe(200);
      expect(replay.body.data.replayed).toBe(true);
      expect(replay.headers['idempotency-replayed']).toBe('true');

      // Idempotency key reused with different payload -> 409 IDEMPOTENCY_KEY_REUSED
      const conflict = await request(app)
        .post('/api/trades')
        .set(DEMO_IDENTITY_HEADER, '3')
        .set('Idempotency-Key', 'contract-ok-0001')
        .send({ listingId: '1', quantityKwh: '3' });
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

      // Non-operator reversal -> 403 OPERATOR_ONLY
      const nonOpRev = await request(app)
        .post(`/api/ledger/${tradeId}/reverse`)
        .set(DEMO_IDENTITY_HEADER, '3')
        .send({ reason: 'Unauthorized attempt' });
      expect(nonOpRev.status).toBe(403);
      expect(nonOpRev.body.error.code).toBe('OPERATOR_ONLY');

      // Operator reversal -> 201 append-only REVERSAL row, wallets refunded
      const rev = await request(app)
        .post(`/api/ledger/${tradeId}/reverse`)
        .set(DEMO_IDENTITY_HEADER, '10')
        .send({ reason: 'Meter dispute verified' });
      expect(rev.status).toBe(201);
      expect(rev.body.data.entryType).toBe('REVERSAL');

      // Double reversal -> 409 ALREADY_REVERSED
      const rev2 = await request(app)
        .post(`/api/ledger/${tradeId}/reverse`)
        .set(DEMO_IDENTITY_HEADER, '10')
        .send({ reason: 'Duplicate attempt' });
      expect(rev2.status).toBe(409);
      expect(rev2.body.error.code).toBe('ALREADY_REVERSED');

      // Wallet reconciliation after reversal
      const partsRev = await request(app)
        .get('/api/participants')
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(partsRev.body.data.find((p) => p.id === 3).walletBalance).toBeCloseTo(106.34, 2);
      expect(partsRev.body.data.find((p) => p.id === 1).walletBalance).toBeCloseTo(538.75, 2);

      // Operator sees all ledger rows (original P2P_TRADE + new REVERSAL)
      const led = await request(app).get('/api/ledger').set(DEMO_IDENTITY_HEADER, '10');
      expect(led.status).toBe(200);
      expect(led.body.data.entries.some((e) => e.entryType === 'P2P_TRADE' && e.status === 'reversed')).toBe(true);
      expect(led.body.data.entries.some((e) => e.entryType === 'REVERSAL')).toBe(true);
    } finally {
      await close();
    }
  });
});
