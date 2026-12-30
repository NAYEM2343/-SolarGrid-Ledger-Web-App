import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { createRepositories } from '../repositories/index.js';
import { createMysqlEnergyRepository } from '../repositories/mysql/mysqlEnergyRepository.js';
import { createMysqlMarketplaceRepository } from '../repositories/mysql/mysqlMarketplaceRepository.js';
import { createMysqlTradeService } from '../repositories/mysql/mysqlTradeRepository.js';
import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';

function makeApp() {
  const config = loadConfig({ NODE_ENV: 'test', DATA_SOURCE: 'mock', DEMO_MODE: 'true' });
  const repos = createRepositories(config);
  return {
    app: createApp({
      repository: repos.energy,
      marketplaceRepository: repos.marketplace,
      operationsRepository: repos.operations,
      tradeSeed: repos.tradeSeed,
      tradeService: repos.tradeService,
      dbPool: repos.pool,
      config,
      logger: { error: () => {} },
    }),
    repos,
  };
}

describe('Auth portal endpoints (/api/auth)', () => {
  it('GET /api/auth/accounts groups demo participants into { users, admins }', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/auth/accounts');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.admins).toHaveLength(1);
    expect(res.body.data.admins[0]).toMatchObject({
      id: 10,
      fullName: 'Kamal Sarker',
      email: 'kamal.sarker@example.test',
      role: 'operator',
      zoneId: 1,
      walletBalance: 0,
      isActive: true,
    });
    expect(res.body.data.users).toHaveLength(9);
    expect(res.body.data.users.every((u) => u.role !== 'operator')).toBe(true);
  });

  it('POST /api/auth/login supports email and participantId with required unique accessCode', async () => {
    const { app } = makeApp();
    const accountsRes = await request(app).get('/api/auth/accounts');
    const amina = accountsRes.body.data.users.find((u) => u.id === 1);
    const kamal = accountsRes.body.data.admins.find((u) => u.id === 10);
    const codes = [...accountsRes.body.data.users, ...accountsRes.body.data.admins].map((a) => a.accessCode);
    expect(amina.accessCode).toMatch(/^SG-[A-Z2-9]{6}$/);
    expect(new Set(codes).size).toBe(codes.length);

    const userRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'AMINA.RAHMAN@EXAMPLE.TEST', accessCode: amina.accessCode.toLowerCase() });
    expect(userRes.status).toBe(200);
    expect(userRes.body.data.portal).toBe('user');
    expect(userRes.body.data.participant.id).toBe(1);
    expect(userRes.body.data.token).toBeTruthy();
    expect(userRes.body.data.expiresAt).toBeTruthy();
    expect(userRes.body.data.participant.accessCode).toBeUndefined();

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ participantId: 10, accessCode: kamal.accessCode });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.portal).toBe('admin');
    expect(adminRes.body.data.participant.role).toBe('operator');

    const missingCodeRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'amina.rahman@example.test' });
    expect(missingCodeRes.status).toBe(400);
    expect(missingCodeRes.body.error.details.some((d) => d.field === 'accessCode')).toBe(true);

    const wrongCodeRes = await request(app)
      .post('/api/auth/login')
      .send({ participantId: 1, accessCode: 'SG-ZZZZZZ' });
    expect(wrongCodeRes.status).toBe(401);
    expect(wrongCodeRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongCodeRes.body.error.message).toBe('Invalid credentials or access code.');

    const badRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.test', accessCode: 'SG-ZZZZZZ' });
    expect(badRes.status).toBe(401);
    expect(badRes.body.error.code).toBe('INVALID_CREDENTIALS');

    const emptyRes = await request(app).post('/api/auth/login').send({});
    expect(emptyRes.status).toBe(400);
  });

  it('rejects inactive accounts with 403 ACCOUNT_INACTIVE on login and protected API routes', async () => {
    const { app } = makeApp();
    const accountsRes = await request(app).get('/api/auth/accounts');
    const selina = accountsRes.body.data.users.find((u) => u.id === 3);

    const deactivate = await request(app)
      .patch('/api/participants/3/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ isActive: 0 });
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.data.isActive).toBe(false);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ participantId: 3, accessCode: selina.accessCode });
    expect(loginRes.status).toBe(403);
    expect(loginRes.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Suspended participant cannot bypass login via X-Demo-Participant-Id
    const readingRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ participantId: 3, recordedAt: '2026-12-19T18:00:00Z', generatedKwh: 0, consumedKwh: 5 });
    expect(readingRes.status).toBe(403);
    expect(readingRes.body.error.code).toBe('ACCOUNT_INACTIVE');

    const tradeRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '3')
      .set('Idempotency-Key', 'suspended-buyer-01')
      .send({ listingId: '1', quantityKwh: '1' });
    expect(tradeRes.status).toBe(403);
    expect(tradeRes.body.error.code).toBe('ACCOUNT_INACTIVE');

    const ledgerRes = await request(app)
      .get('/api/ledger')
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(ledgerRes.status).toBe(403);
    expect(ledgerRes.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Operator cannot log a reading for a suspended resident either
    const opForSuspended = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 3, recordedAt: '2026-12-19T19:00:00Z', generatedKwh: 0, consumedKwh: 5 });
    expect(opForSuspended.status).toBe(403);
    expect(opForSuspended.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Invalid pagination query params on /api/trades and /api/ledger return 400
    const badTradesQuery = await request(app)
      .get('/api/trades?limit=-5')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(badTradesQuery.status).toBe(400);
    const badLedgerQuery = await request(app)
      .get('/api/ledger?offset=abc')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(badLedgerQuery.status).toBe(400);
  });
});

describe('POST /api/readings ownership enforcement', () => {
  const payload = (participantId, recordedAt = '2026-12-19T18:00:00Z') => ({
    participantId,
    recordedAt,
    generatedKwh: 10,
    consumedKwh: 4,
  });

  it('blocks prosumer/consumer from logging a reading for another participant', async () => {
    const { app } = makeApp();

    const prosumerRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send(payload(2));
    expect(prosumerRes.status).toBe(403);
    expect(prosumerRes.body.error.code).toBe('OWNERSHIP_REQUIRED');

    const consumerRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send(payload(1));
    expect(consumerRes.status).toBe(403);
    expect(consumerRes.body.error.code).toBe('OWNERSHIP_REQUIRED');
  });

  it('allows normal user to log own reading and operator to log for any non-operator', async () => {
    const { app } = makeApp();

    const ownRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send(payload(1, '2026-12-19T18:00:00Z'));
    expect(ownRes.status).toBe(201);

    const opRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send(payload(2, '2026-12-19T19:00:00Z'));
    expect(opRes.status).toBe(201);

    const opSelfRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send(payload(10, '2026-12-19T20:00:00Z'));
    expect(opSelfRes.status).toBe(403);
    expect(opSelfRes.body.error.code).toBe('OPERATOR_NO_METER');
  });
});

describe('Role separation: normal users blocked (403) vs operator allowed', () => {
  it('returns 403 for prosumer and consumer on all admin/operator endpoints', async () => {
    const { app } = makeApp();

    // Seed one unverified reading and one trade so verify & reverse hit real IDs.
    const readingRes = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ participantId: 1, recordedAt: '2026-12-19T18:00:00Z', generatedKwh: 8, consumedKwh: 2 });
    const readingId = readingRes.body.data.id;

    const tradeRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '3')
      .set('Idempotency-Key', 'rbac-trade-0001')
      .send({ listingId: '1', quantityKwh: '2' });
    const tradeId = tradeRes.body.data.trade.tradeId;

    for (const actorId of ['1', '3']) {
      expect(
        (await request(app).get('/api/admin/overview').set(DEMO_IDENTITY_HEADER, actorId)).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch('/api/zones/1/status')
            .set(DEMO_IDENTITY_HEADER, actorId)
            .send({ gridStatus: 'degraded' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch('/api/participants/2/status')
            .set(DEMO_IDENTITY_HEADER, actorId)
            .send({ isActive: false })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/readings/${readingId}/verify`)
            .set(DEMO_IDENTITY_HEADER, actorId)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/ledger/${tradeId}/reverse`)
            .set(DEMO_IDENTITY_HEADER, actorId)
            .send({ reason: 'Not allowed' })
        ).status,
      ).toBe(403);
    }

    // Operator succeeds on all 5 privileged endpoints.
    const overview = await request(app).get('/api/admin/overview').set(DEMO_IDENTITY_HEADER, '10');
    expect(overview.status).toBe(200);
    expect(overview.body.data).toMatchObject({
      totalZones: 3,
      onlineZones: 2,
      totalParticipants: 10,
      activeParticipants: 10,
      completedTrades: 5,
      reversedTrades: 0,
      activeSmartMeters: 8,
      openMaintenanceLogs: 2,
      openDisputes: 1,
      issuedCertificates: 3,
    });
    expect(overview.body.data.pendingVerifications).toBeGreaterThan(0);
    expect(typeof overview.body.data.totalVerifiedSurplusKwh).toBe('number');

    const zoneUpd = await request(app)
      .patch('/api/zones/1/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ gridStatus: 'offline' });
    expect(zoneUpd.status).toBe(200);
    expect(zoneUpd.body.data.gridStatus).toBe('offline');

    const zoneBad = await request(app)
      .patch('/api/zones/1/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ gridStatus: 'exploded' });
    expect(zoneBad.status).toBe(400);

    const selfDeact = await request(app)
      .patch('/api/participants/10/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ isActive: false });
    expect(selfDeact.status).toBe(400);

    const partUpd = await request(app)
      .patch('/api/participants/2/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ isActive: false });
    expect(partUpd.status).toBe(200);
    expect(partUpd.body.data.isActive).toBe(false);

    const verifyRes = await request(app)
      .patch(`/api/readings/${readingId}/verify`)
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe('verified');

    const revRes = await request(app)
      .post(`/api/ledger/${tradeId}/reverse`)
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ reason: 'Operator audit reversal' });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.entryType).toBe('REVERSAL');

    // Confirm analytics activity reflects reversal accurately in mock mode (0 completed, 1 reversed, 1 reversal)
    const today = new Date().toISOString().slice(0, 10);
    const analyticsAct = await request(app)
      .get(`/api/analytics/activity?from=${today}&to=${today}`)
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(analyticsAct.status).toBe(200);
    const statuses = new Map(
      analyticsAct.body.data.tradeStatusSummary.map((s) => [s.status, s.tradeCount]),
    );
    expect(statuses.get('completed')).toBe(0);
    expect(statuses.get('reversed')).toBe(1);
    expect(statuses.get('reversal')).toBe(1);
  });

  it('computes GET /api/admin/overview with raw SQL aggregations in MySQL mode', async () => {
    const pool = {
      query: vi.fn(async (sql) => {
        if (sql.includes('WHERE id = ?')) {
          return [[{ id: 10, zone_id: 1, full_name: 'Kamal Sarker', email: 'kamal.sarker@example.test', role: 'operator', opening_balance: '0.00', wallet_balance: '0.00', is_active: 1 }]];
        }
        if (sql.includes('FROM meter_readings')) {
          return [[{ pending_verifications: 27, total_verified_surplus_kwh: '204.520' }]];
        }
        if (sql.includes('FROM microgrid_zones')) {
          return [[{ total_zones: 3, online_zones: 2 }]];
        }
        if (sql.includes('FROM participants')) {
          return [[{ total_participants: 10, active_participants: 9 }]];
        }
        if (sql.includes('FROM vw_marketplace_active_listings')) {
          return [[{ open_listings: 5 }]];
        }
        if (sql.includes('FROM vw_energy_ledger_enriched')) {
          return [[{ completed_trades: 4, reversed_trades: 1 }]];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }),
    };
    const app = createApp({
      repository: createMysqlEnergyRepository(pool),
      marketplaceRepository: createMysqlMarketplaceRepository(pool),
      tradeService: createMysqlTradeService({ pool }),
      dbPool: pool,
      config: loadConfig({
        NODE_ENV: 'test',
        DATA_SOURCE: 'mysql',
        DB_HOST: 'localhost',
        DB_USER: 'app',
        DB_NAME: 'solargrid_ledger',
      }),
      logger: { error: () => {} },
    });

    const res = await request(app).get('/api/admin/overview').set(DEMO_IDENTITY_HEADER, '10');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      pendingVerifications: 27,
      totalZones: 3,
      onlineZones: 2,
      totalParticipants: 10,
      activeParticipants: 9,
      openListings: 5,
      completedTrades: 4,
      reversedTrades: 1,
      totalVerifiedSurplusKwh: 204.52,
      activeSmartMeters: 0,
      openMaintenanceLogs: 0,
      openDisputes: 0,
      issuedCertificates: 0,
    });
  });
});
