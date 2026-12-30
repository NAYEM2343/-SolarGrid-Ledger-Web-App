import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { createRepositories } from '../repositories/index.js';
import { createMysqlEnergyRepository } from '../repositories/mysql/mysqlEnergyRepository.js';
import { createMysqlMarketplaceRepository } from '../repositories/mysql/mysqlMarketplaceRepository.js';
import { createMysqlTradeService } from '../repositories/mysql/mysqlTradeRepository.js';
import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';

function makeMockApp() {
  const config = loadConfig({ NODE_ENV: 'test', DATA_SOURCE: 'mock' });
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

function makeMysqlApp(pool) {
  return createApp({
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
}

describe('POST /api/participants', () => {
  it('requires operator identity and refuses anonymous or non-operator callers', async () => {
    const { app } = makeMockApp();
    const payload = {
      name: 'Nadia Islam',
      email: 'nadia.islam@example.test',
      role: 'prosumer',
      zoneId: 1,
    };

    const anon = await request(app).post('/api/participants').send(payload);
    expect(anon.status).toBe(401);

    for (const actorId of ['1', '3']) {
      const res = await request(app)
        .post('/api/participants')
        .set(DEMO_IDENTITY_HEADER, actorId)
        .send(payload);
      expect(res.status).toBe(403);
    }

    // Deactivated resident is rejected with ACCOUNT_INACTIVE.
    await request(app)
      .patch('/api/participants/3/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ isActive: false });
    const inactive = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send(payload);
    expect(inactive.status).toBe(403);
    expect(inactive.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('creates active residents with server-assigned zero balances who can immediately sign in', async () => {
    const { app } = makeMockApp();

    const createRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: '  Nadia Islam  ',
        email: '  NADIA.ISLAM@Example.Test ',
        role: 'prosumer',
        zoneId: 2,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data).toMatchObject({
      name: 'Nadia Islam',
      email: 'nadia.islam@example.test',
      role: 'prosumer',
      zoneId: 2,
      zone: { id: 2, name: 'Dhanmondi (Dhaka)' },
      openingBalance: 0,
      walletBalance: 0,
      isActive: true,
    });
    expect(typeof createRes.body.data.id).toBe('number');
    expect(createRes.body.data.createdAt).toBeTruthy();

    // Consumer creation also works via numeric string zoneId.
    const consumerRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Rashed Mia',
        email: 'rashed.mia@example.test',
        role: 'consumer',
        zoneId: '3',
      });
    expect(consumerRes.status).toBe(201);
    expect(consumerRes.body.data).toMatchObject({
      role: 'consumer',
      zoneId: 3,
      walletBalance: 0,
      isActive: true,
    });

    // Appears in GET /api/participants (still omitting email).
    const listRes = await request(app)
      .get('/api/participants?q=Nadia')
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].name).toBe('Nadia Islam');
    expect(listRes.body.data[0].email).toBeUndefined();

    // Newly created user gets a unique access code and can sign in by email or User ID.
    const { accessCode } = createRes.body.data;
    expect(accessCode).toMatch(/^SG-[A-Z2-9]{6}$/);
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nadia.islam@example.test', accessCode });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.portal).toBe('user');
    expect(loginRes.body.data.participant.id).toBe(createRes.body.data.id);
    expect(loginRes.body.data.participant.walletBalance).toBe(0);

    const idLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ participantId: createRes.body.data.id, accessCode: accessCode.toLowerCase() });
    expect(idLoginRes.status).toBe(200);
    expect(idLoginRes.body.data.participant.id).toBe(createRes.body.data.id);
  });

  it('rejects duplicate email (case-insensitive), unknown zone, disallowed role, and client balances', async () => {
    const { app } = makeMockApp();

    const dupRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Duplicate Amina',
        email: 'AMINA.RAHMAN@example.test',
        role: 'consumer',
        zoneId: 1,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    expect(dupRes.body.error.details[0].field).toBe('email');

    const zoneRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Unknown Zone',
        email: 'unknown.zone@example.test',
        role: 'prosumer',
        zoneId: 999,
      });
    expect(zoneRes.status).toBe(404);
    expect(zoneRes.body.error.details[0].field).toBe('zoneId');

    const roleRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Sneaky Operator',
        email: 'sneaky.op@example.test',
        role: 'operator',
        zoneId: 1,
      });
    expect(roleRes.status).toBe(400);
    expect(roleRes.body.error.details.some((d) => d.field === 'role')).toBe(true);

    const balanceRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Rich Client',
        email: 'rich.client@example.test',
        role: 'consumer',
        zoneId: 1,
        walletBalance: 5000,
        openingBalance: 5000,
        isActive: false,
      });
    expect(balanceRes.status).toBe(400);
    const fields = balanceRes.body.error.details.map((d) => d.field);
    expect(fields).toContain('walletBalance');
    expect(fields).toContain('openingBalance');
    expect(fields).toContain('isActive');

    const badFieldsRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: '   ',
        email: 'not-an-email',
        role: 'admin',
        zoneId: 0,
      });
    expect(badFieldsRes.status).toBe(400);
    const badFields = badFieldsRes.body.error.details.map((d) => d.field);
    expect(badFields).toEqual(expect.arrayContaining(['name', 'email', 'role', 'zoneId']));
  });

  it('inserts via schema defaults and maps ER_DUP_ENTRY / FK errors in MySQL mode', async () => {
    let dupMode = false;
    let fkMode = false;
    const pool = {
      query: vi.fn(async (sql, params) => {
        if (sql.includes('FROM participants') && sql.includes('WHERE id = ?')) {
          if (Number(params[0]) === 10) {
            return [[{
              id: 10,
              zone_id: 1,
              full_name: 'Kamal Sarker',
              email: 'kamal.sarker@example.test',
              role: 'operator',
              opening_balance: '0.00',
              wallet_balance: '0.00',
              is_active: 1,
              created_at: new Date('2026-11-01T00:00:00.000Z'),
            }]];
          }
          return [[{
            id: 11,
            zone_id: 1,
            full_name: 'Nadia Islam',
            email: 'nadia.islam@example.test',
            role: 'prosumer',
            opening_balance: '0.00',
            wallet_balance: '0.00',
            is_active: 1,
            created_at: new Date('2026-12-26T10:00:00.000Z'),
          }]];
        }
        if (sql.includes('FROM microgrid_zones') && sql.includes('WHERE id = ?')) {
          return [[{
            id: 1,
            name: 'Riverside Cluster',
            location: 'Riverside',
            capacity_kw: '250.00',
            grid_status: 'online',
            created_at: new Date('2026-11-01T00:00:00.000Z'),
          }]];
        }
        if (sql.includes('LOWER(email) = ?')) return [[]];
        if (sql.includes('INSERT INTO participants')) {
          expect(sql).not.toMatch(/wallet_balance|opening_balance|is_active/);
          if (dupMode) {
            const err = new Error('Duplicate entry');
            err.code = 'ER_DUP_ENTRY';
            err.errno = 1062;
            throw err;
          }
          if (fkMode) {
            const err = new Error('FK fail');
            err.code = 'ER_NO_REFERENCED_ROW_2';
            err.errno = 1452;
            throw err;
          }
          return [{ insertId: 11 }];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }),
    };

    const app = makeMysqlApp(pool);
    const created = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Nadia Islam',
        email: 'nadia.islam@example.test',
        role: 'prosumer',
        zoneId: 1,
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      id: 11,
      openingBalance: 0,
      walletBalance: 0,
      isActive: true,
    });

    dupMode = true;
    const dupRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Nadia Islam',
        email: 'nadia.islam@example.test',
        role: 'prosumer',
        zoneId: 1,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    dupMode = false;
    fkMode = true;
    const fkRes = await request(app)
      .post('/api/participants')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({
        name: 'Nadia Islam',
        email: 'nadia.islam@example.test',
        role: 'prosumer',
        zoneId: 1,
      });
    expect(fkRes.status).toBe(404);
  });
});
