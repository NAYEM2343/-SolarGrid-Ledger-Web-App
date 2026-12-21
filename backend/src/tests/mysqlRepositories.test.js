import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { checkDatabaseConnection } from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createRepositories } from '../repositories/index.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { createMysqlEnergyRepository } from '../repositories/mysql/mysqlEnergyRepository.js';
import { createMysqlMarketplaceRepository } from '../repositories/mysql/mysqlMarketplaceRepository.js';
import { createMysqlTradeService } from '../repositories/mysql/mysqlTradeRepository.js';

const NOW = new Date('2026-12-20T12:00:00.000Z');
const FUTURE = '2027-01-15 12:00:00.000';
const PAST = '2026-12-01 12:00:00.000';

function makeMockConn(handler) {
  return {
    beginTransaction: vi.fn().mockResolvedValue(undefined),
    commit: vi.fn().mockResolvedValue(undefined),
    rollback: vi.fn().mockResolvedValue(undefined),
    release: vi.fn(),
    query: vi.fn(handler),
  };
}

describe('MySQL config & readiness (Task 12)', () => {
  it('validates required DB vars when DATA_SOURCE=mysql', () => {
    expect(() =>
      loadConfig({ DATA_SOURCE: 'mysql', DB_HOST: '', DB_USER: '', DB_NAME: '' }),
    ).toThrow(/DATA_SOURCE=mysql requires/);

    const cfg = loadConfig({
      DATA_SOURCE: 'mysql',
      DB_HOST: 'localhost',
      DB_PORT: '3306',
      DB_USER: 'solargrid_app',
      DB_PASSWORD: 'secret-placeholder',
      DB_NAME: 'solargrid_ledger',
      DB_POOL_SIZE: '12',
    });
    expect(cfg.db.poolSize).toBe(12);
    expect(cfg.db.database).toBe('solargrid_ledger');
  });

  it('rejects invalid DB_POOL_SIZE', () => {
    expect(() => loadConfig({ DB_POOL_SIZE: '0' })).toThrow(/Invalid DB_POOL_SIZE/);
  });

  it('checkDatabaseConnection hides credentials on error', async () => {
    const failingPool = {
      query: vi.fn().mockRejectedValue(Object.assign(new Error('Access denied for user secret'), { code: 'ER_ACCESS_DENIED_ERROR' })),
    };
    const res = await checkDatabaseConnection(failingPool);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('ER_ACCESS_DENIED_ERROR');
    expect(res.message).not.toContain('secret');
  });

  it('GET /health/ready distinguishes mock vs mysql connected vs mysql down', async () => {
    const mockApp = createApp({
      repository: createMockEnergyRepository(),
      config: loadConfig({ NODE_ENV: 'test', DATA_SOURCE: 'mock' }),
      clock: () => NOW,
    });
    const mockRes = await request(mockApp).get('/health/ready');
    expect(mockRes.status).toBe(200);
    expect(mockRes.body.data.database).toBe('mock');

    const okPool = {
      query: vi.fn().mockResolvedValue([[{ ok: 1, timeZone: '+00:00' }]]),
    };
    const mysqlOkApp = createApp({
      repository: createMysqlEnergyRepository(okPool),
      marketplaceRepository: createMysqlMarketplaceRepository(okPool),
      tradeService: createMysqlTradeService({ pool: okPool, clock: () => NOW }),
      dbPool: okPool,
      config: loadConfig({
        NODE_ENV: 'test',
        DATA_SOURCE: 'mysql',
        DB_HOST: 'localhost',
        DB_USER: 'app',
        DB_NAME: 'solargrid_ledger',
      }),
      clock: () => NOW,
    });
    const okRes = await request(mysqlOkApp).get('/health/ready');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.database).toBe('connected');

    const downPool = { query: vi.fn().mockRejectedValue(Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' })) };
    const mysqlDownApp = createApp({
      repository: createMysqlEnergyRepository(downPool),
      marketplaceRepository: createMysqlMarketplaceRepository(downPool),
      tradeService: createMysqlTradeService({ pool: downPool, clock: () => NOW }),
      dbPool: downPool,
      config: loadConfig({
        NODE_ENV: 'test',
        DATA_SOURCE: 'mysql',
        DB_HOST: 'localhost',
        DB_USER: 'app',
        DB_NAME: 'solargrid_ledger',
      }),
      clock: () => NOW,
    });
    const downRes = await request(mysqlDownApp).get('/health/ready');
    expect(downRes.status).toBe(503);
    expect(downRes.body.success).toBe(false);
    expect(downRes.body.error.code).toBe('ECONNREFUSED');
  });

  it('createRepositories in mysql mode never falls back to mock', () => {
    const fakePool = { query: vi.fn(), getConnection: vi.fn() };
    const repos = createRepositories(
      loadConfig({
        DATA_SOURCE: 'mysql',
        DB_HOST: 'localhost',
        DB_USER: 'app',
        DB_NAME: 'solargrid_ledger',
      }),
      { pool: fakePool },
    );
    expect(repos.energy.dataSource).toBe('mysql');
    expect(repos.energy.isDemoData).toBe(false);
    expect(repos.marketplace.dataSource).toBe('mysql');
    expect(repos.tradeService).toBeTruthy();
  });
});

describe('createMysqlEnergyRepository & createMysqlMarketplaceRepository (Task 12)', () => {
  it('aggregates readings in a subquery before returning zone totals', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue([
        [
          {
            zone_id: 1,
            reading_count: 75,
            generated_kwh: '1181.800',
            consumed_kwh: '1045.580',
            first_reading_at: '2026-11-21 18:00:00.000',
            last_reading_at: '2026-12-15 18:00:00.000',
          },
        ],
      ]),
    };
    const repo = createMysqlEnergyRepository(pool);
    const out = await repo.aggregateReadingsByZone({ zoneId: 1, status: 'verified' });
    expect(out).toEqual([
      {
        zoneId: 1,
        readingCount: 75,
        generatedKwh: 1181.8,
        consumedKwh: 1045.58,
        firstReadingAt: '2026-11-21T18:00:00.000Z',
        lastReadingAt: '2026-12-15T18:00:00.000Z',
      },
    ]);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain('GROUP BY p.zone_id');
    expect(params).toEqual([1, 'verified']);
  });

  it('computes listing capacity from separate surplus and committed queries', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ surplus_kwh: '318.130' }]])
        .mockResolvedValueOnce([[{ committed_kwh: '65.000' }]]),
    };
    const repo = createMysqlMarketplaceRepository(pool);
    const cap = await repo.getListingCapacity(1, { now: NOW });
    expect(cap).toEqual({
      verifiedSurplusKwh: 318.13,
      committedKwh: 65,
      availableKwh: 253.13,
    });
  });
});

describe('createMysqlTradeService atomic execution (Task 13)', () => {
  const buyer = { id: 3, name: 'Selina Karim', role: 'consumer' };

  function buildSuccessConn({
    remaining = '10.000',
    price = '9.25',
    status = 'open',
    expiresAt = FUTURE,
    sellerId = 1,
    buyerBalance = '200.00',
    totalAmount = '37.00',
    failOnLedger = null,
  } = {}) {
    return makeMockConn(async (sql) => {
      if (sql.includes('SET TRANSACTION ISOLATION')) return [[]];
      if (sql.includes('FROM energy_listings l') && sql.includes('FOR UPDATE')) {
        return [
          [
            {
              id: 2,
              seller_id: sellerId,
              seller_zone_id: 1,
              seller_name: 'Amina Rahman',
              price_per_kwh: price,
              remaining_kwh: remaining,
              status,
              expires_at: expiresAt,
            },
          ],
        ];
      }
      if (sql.includes('FROM participants') && sql.includes('FOR UPDATE')) {
        return [
          [
            { id: 1, full_name: 'Amina Rahman', role: 'prosumer', wallet_balance: '500.00' },
            { id: 3, full_name: 'Selina Karim', role: 'consumer', wallet_balance: buyerBalance },
          ],
        ];
      }
      if (sql.includes('ROUND(? * price_per_kwh, 2)')) {
        return [[{ total_amount: totalAmount }]];
      }
      if (sql.startsWith('UPDATE energy_listings')) {
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('UPDATE participants')) {
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('INSERT INTO energy_ledger')) {
        if (failOnLedger) throw failOnLedger;
        return [{ insertId: 42 }];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
  }

  it('commits atomic trade with row locks, sorted wallet lock order, and server-side total', async () => {
    const conn = buildSuccessConn({ remaining: '10.000', price: '9.25', totalAmount: '37.00' });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    const { trade, replayed } = await svc.execute(
      buyer,
      { listingId: 2, quantityKwh: '4.000', totalCredits: 0.01, sellerId: 999 },
      'idem-key-0001',
    );

    expect(replayed).toBe(false);
    expect(trade.tradeId).toBe(42);
    expect(trade.sellerId).toBe(1);
    expect(trade.totalCredits).toBe(37);
    expect(conn.beginTransaction).toHaveBeenCalledOnce();
    expect(conn.commit).toHaveBeenCalledOnce();
    expect(conn.rollback).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalledOnce();

    // Verify sorted ID locking order [1, 3]
    const walletCall = conn.query.mock.calls.find(([sql]) => sql.includes('FROM participants'));
    expect(walletCall[1]).toEqual([1, 3]);
  });

  it('marks listing filled when remaining quantity reaches zero', async () => {
    const conn = buildSuccessConn({ remaining: '5.000', totalAmount: '46.25' });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    await svc.execute(buyer, { listingId: 2, quantityKwh: '5.000' }, 'idem-key-fill');
    const updCall = conn.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE energy_listings'));
    expect(updCall[1][0]).toBe('0.000');
    expect(updCall[1][1]).toBe('filled');
  });

  it('rolls back and releases on insufficient quantity', async () => {
    const conn = buildSuccessConn({ remaining: '2.000' });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    await expect(
      svc.execute(buyer, { listingId: 2, quantityKwh: '5.000' }, 'idem-key-0002'),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_QUANTITY', status: 409 });
    expect(conn.rollback).toHaveBeenCalledOnce();
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalledOnce();
  });

  it('rolls back and releases on insufficient wallet balance', async () => {
    const conn = buildSuccessConn({ buyerBalance: '2.40', totalAmount: '37.00' });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    await expect(
      svc.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-bal1'),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE', status: 409 });
    expect(conn.rollback).toHaveBeenCalledOnce();
    expect(conn.release).toHaveBeenCalledOnce();
  });

  it('rejects cancelled, expired, and self-trade listings', async () => {
    const cancelledPool = {
      getConnection: vi.fn().mockResolvedValue(buildSuccessConn({ status: 'cancelled' })),
      query: vi.fn(),
    };
    await expect(
      createMysqlTradeService({ pool: cancelledPool, clock: () => NOW }).execute(
        buyer,
        { listingId: 2, quantityKwh: '1.000' },
        'idem-key-can1',
      ),
    ).rejects.toMatchObject({ code: 'LISTING_UNAVAILABLE', status: 409 });

    const expiredPool = {
      getConnection: vi.fn().mockResolvedValue(buildSuccessConn({ expiresAt: PAST })),
      query: vi.fn(),
    };
    await expect(
      createMysqlTradeService({ pool: expiredPool, clock: () => NOW }).execute(
        buyer,
        { listingId: 2, quantityKwh: '1.000' },
        'idem-key-exp1',
      ),
    ).rejects.toMatchObject({ code: 'LISTING_UNAVAILABLE', status: 409 });

    const selfPool = {
      getConnection: vi.fn().mockResolvedValue(buildSuccessConn({ sellerId: 3 })),
      query: vi.fn(),
    };
    await expect(
      createMysqlTradeService({ pool: selfPool, clock: () => NOW }).execute(
        buyer,
        { listingId: 2, quantityKwh: '1.000' },
        'idem-key-self',
      ),
    ).rejects.toMatchObject({ code: 'SELF_TRADE_NOT_ALLOWED', status: 403 });
  });

  it('handles duplicate idempotency key: replays identical request, rejects reused key with different payload', async () => {
    const dupErr = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
    const conn1 = buildSuccessConn({ failOnLedger: dupErr });
    const pool1 = {
      getConnection: vi.fn().mockResolvedValue(conn1),
      query: vi.fn().mockResolvedValue([
        [
          {
            id: 42,
            entry_type: 'P2P_TRADE',
            listing_id: 2,
            buyer_id: 3,
            seller_id: 1,
            zone_id: 1,
            quantity_kwh: '4.000',
            unit_price: '9.25',
            total_amount: '37.00',
            created_at: '2026-12-20 12:00:00.000',
            buyer_name: 'Selina Karim',
            seller_name: 'Amina Rahman',
            effective_status: 'completed',
          },
        ],
      ]),
    };
    const svc1 = createMysqlTradeService({ pool: pool1, clock: () => NOW });
    const replay = await svc1.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-dup1');
    expect(replay.replayed).toBe(true);
    expect(replay.trade.tradeId).toBe(42);
    expect(conn1.rollback).toHaveBeenCalledOnce();
    expect(conn1.release).toHaveBeenCalledOnce();

    // Same key, different quantity -> 409 IDEMPOTENCY_KEY_REUSED
    const conn2 = buildSuccessConn({ failOnLedger: dupErr });
    const pool2 = { getConnection: vi.fn().mockResolvedValue(conn2), query: pool1.query };
    const svc2 = createMysqlTradeService({ pool: pool2, clock: () => NOW });
    await expect(
      svc2.execute(buyer, { listingId: 2, quantityKwh: '6.000' }, 'idem-key-dup1'),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
  });

  it('rolls back everything and releases connection on forced ledger INSERT error', async () => {
    const conn = buildSuccessConn({ failOnLedger: new Error('FORCED_DB_ERROR') });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    await expect(
      svc.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-err1'),
    ).rejects.toThrow('FORCED_DB_ERROR');
    expect(conn.rollback).toHaveBeenCalledOnce();
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalledOnce();
  });
});
