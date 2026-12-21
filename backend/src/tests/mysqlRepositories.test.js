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
import { createMysqlReportingSource } from '../modules/analytics/reporting/mysqlReportingSource.js';
import { parseReportQuery } from '../modules/analytics/reporting/reporting.query.js';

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
  it('queries vw_zone_verified_energy_summary when status=verified and no date filter is supplied', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue([
        [
          {
            zone_id: 1,
            verified_reading_count: 75,
            total_generated_kwh: '1181.800',
            total_consumed_kwh: '1045.580',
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
        firstReadingAt: null,
        lastReadingAt: null,
      },
    ]);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain('FROM vw_zone_verified_energy_summary');
    expect(params).toEqual([1]);
  });

  it('uses date-filtered subquery aggregation when range bounds are supplied', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue([
        [
          {
            zone_id: 1,
            reading_count: 10,
            generated_kwh: '250.000',
            consumed_kwh: '180.000',
            first_reading_at: '2026-12-01 18:00:00.000',
            last_reading_at: '2026-12-10 18:00:00.000',
          },
        ],
      ]),
    };
    const repo = createMysqlEnergyRepository(pool);
    const out = await repo.aggregateReadingsByZone({
      zoneId: 1,
      status: 'verified',
      range: {
        from: new Date('2026-12-01T00:00:00.000Z'),
        endExclusive: new Date('2026-12-11T00:00:00.000Z'),
      },
    });
    expect(out[0].readingCount).toBe(10);
    expect(out[0].firstReadingAt).toBe('2026-12-01T18:00:00.000Z');
    const [sql] = pool.query.mock.calls[0];
    expect(sql).toContain('GROUP BY p.zone_id');
    expect(sql).not.toContain('vw_zone_verified_energy_summary');
  });

  it('calls fn_participant_verified_surplus_kwh in energy repository', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue([[{ verifiedSurplusKwh: '318.130' }]]),
    };
    const repo = createMysqlEnergyRepository(pool);
    const surplus = await repo.sumVerifiedSurplusKwh(1);
    expect(surplus).toBe(318.13);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain('fn_participant_verified_surplus_kwh(?)');
    expect(params).toEqual([1]);
  });

  it('deletes only unverified meter readings in MySQL energy repository', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{ affectedRows: 0 }]),
    };
    const repo = createMysqlEnergyRepository(pool);
    expect(await repo.deleteReading(7)).toBe(true);
    expect(await repo.deleteReading(1)).toBe(false);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain('DELETE FROM meter_readings');
    expect(sql).toContain("verification_status = 'unverified'");
    expect(params).toEqual([7]);
  });

  it('queries vw_marketplace_active_listings and fn_effective_listing_status when browsing listings', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ total: 1 }]])
        .mockResolvedValueOnce([
          [
            {
              id: 8,
              seller_id: 8,
              seller_name: 'Rafiq Uddin',
              seller_role: 'prosumer',
              zone_id: 3,
              zone_name: 'Lakeside Cluster',
              quantity_kwh: '25.000',
              remaining_kwh: '25.000',
              price_per_kwh: '8.80',
              stored_status: 'open',
              effective_status: 'expired',
              created_at: '2026-12-07 12:00:00.000',
              updated_at: '2026-12-07 12:00:00.000',
              expires_at: '2026-12-18 12:00:00.000',
            },
          ],
        ]),
    };
    const repo = createMysqlMarketplaceRepository(pool);
    const res = await repo.findListings({ status: 'expired', page: 1, limit: 20 });
    expect(res.total).toBe(1);
    expect(res.items[0].status).toBe('expired');
    const [countSql] = pool.query.mock.calls[0];
    const [rowsSql] = pool.query.mock.calls[1];
    expect(countSql).toContain('FROM vw_marketplace_active_listings');
    expect(rowsSql).toContain('FROM vw_marketplace_active_listings');
    expect(rowsSql).toContain('fn_effective_listing_status');
  });

  it('computes listing capacity using fn_participant_verified_surplus_kwh and fn_effective_listing_status', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ verifiedSurplusKwh: '318.130' }]])
        .mockResolvedValueOnce([[{ committed_kwh: '65.000' }]]),
    };
    const repo = createMysqlMarketplaceRepository(pool);
    const cap = await repo.getListingCapacity(1, { now: NOW });
    expect(cap).toEqual({
      verifiedSurplusKwh: 318.13,
      committedKwh: 65,
      availableKwh: 253.13,
    });
    expect(pool.query.mock.calls[0][0]).toContain('fn_participant_verified_surplus_kwh(?)');
    expect(pool.query.mock.calls[1][0]).toContain('fn_effective_listing_status');
  });
});

describe('createMysqlTradeService via sp_execute_trade & vw_energy_ledger_enriched (Task 13)', () => {
  const buyer = { id: 3, name: 'Selina Karim', role: 'consumer' };
  const sampleLedgerRow = (overrides = {}) => ({
    id: 42,
    entry_type: 'P2P_TRADE',
    listing_id: 2,
    buyer_id: 3,
    seller_id: 1,
    zone_id: 1,
    quantity_kwh: '4.000',
    unit_price: '9.25',
    total_amount: '37.00',
    reverses_ledger_id: null,
    reason: null,
    created_at: '2026-12-20 12:00:00.000',
    buyer_name: 'Selina Karim',
    seller_name: 'Amina Rahman',
    effective_status: 'completed',
    ...overrides,
  });

  it('calls sp_execute_trade without outer JS beginTransaction and reads OUT params + enriched view', async () => {
    const conn = makeMockConn(async (sql) => {
      if (sql.includes('FROM vw_energy_ledger_enriched') && sql.includes('idempotency_key')) {
        return [[]];
      }
      if (sql.startsWith('CALL sp_execute_trade')) {
        return [[]];
      }
      if (sql.includes('SELECT @p_ledger_id')) {
        return [[{ ledgerId: 42, totalAmount: '37.00' }]];
      }
      if (sql.includes('FROM vw_energy_ledger_enriched') && sql.includes('e.ledger_id = ?')) {
        return [[sampleLedgerRow()]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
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
    expect(conn.beginTransaction).not.toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.rollback).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalledOnce();
    const callQuery = conn.query.mock.calls.find(([sql]) => sql.startsWith('CALL sp_execute_trade'));
    expect(callQuery[1]).toEqual([2, 3, '4.000', 'idem-key-0001']);
  });

  it('replays matching idempotency key before calling sp_execute_trade and rejects payload mismatch', async () => {
    const conn = makeMockConn(async (sql) => {
      if (sql.includes('FROM vw_energy_ledger_enriched') && sql.includes('idempotency_key')) {
        return [[sampleLedgerRow()]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    const replay = await svc.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-dup1');
    expect(replay.replayed).toBe(true);
    expect(replay.trade.tradeId).toBe(42);
    expect(conn.query.mock.calls.some(([sql]) => sql.startsWith('CALL sp_execute_trade'))).toBe(false);

    await expect(
      svc.execute(buyer, { listingId: 2, quantityKwh: '6.000' }, 'idem-key-dup1'),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
  });

  it('handles concurrent ER_DUP_ENTRY from sp_execute_trade as idempotent replay or conflict', async () => {
    const dupErr = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
    let lookupCount = 0;
    const conn = makeMockConn(async (sql) => {
      if (sql.includes('FROM vw_energy_ledger_enriched') && sql.includes('idempotency_key')) {
        lookupCount += 1;
        return lookupCount === 1 ? [[]] : [[sampleLedgerRow()]];
      }
      if (sql.startsWith('CALL sp_execute_trade')) {
        throw dupErr;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    const replay = await svc.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-race');
    expect(replay.replayed).toBe(true);
    expect(replay.trade.tradeId).toBe(42);
    expect(conn.release).toHaveBeenCalledOnce();
  });

  it('maps SQLSTATE 45000 signal messages from sp_execute_trade cleanly to TradeError codes', async () => {
    const cases = [
      ['Insufficient wallet balance.', 'INSUFFICIENT_BALANCE', 409],
      ['Insufficient energy remaining on listing.', 'INSUFFICIENT_QUANTITY', 409],
      ['Listing is not open for trading.', 'LISTING_UNAVAILABLE', 409],
      ['Listing not found.', 'LISTING_NOT_FOUND', 404],
      ['Self-trading is not allowed.', 'SELF_TRADE_NOT_ALLOWED', 403],
      ['Buyer cannot execute trades.', 'OPERATOR_CANNOT_TRADE', 403],
    ];

    for (const [message, code, status] of cases) {
      const sigErr = Object.assign(new Error(message), { sqlState: '45000', errno: 1644, sqlMessage: message });
      const conn = makeMockConn(async (sql) => {
        if (sql.includes('idempotency_key')) return [[]];
        if (sql.startsWith('CALL sp_execute_trade')) throw sigErr;
        throw new Error(`Unexpected SQL: ${sql}`);
      });
      const pool = { getConnection: vi.fn().mockResolvedValue(conn), query: vi.fn() };
      const svc = createMysqlTradeService({ pool, clock: () => NOW });

      await expect(
        svc.execute(buyer, { listingId: 2, quantityKwh: '4.000' }, 'idem-key-sig1'),
      ).rejects.toMatchObject({ code, status });
      expect(conn.release).toHaveBeenCalledOnce();
    }
  });

  it('reads listTrades, getTrade, and listLedger from vw_energy_ledger_enriched', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[sampleLedgerRow()]]) // listTrades
        .mockResolvedValueOnce([[sampleLedgerRow()]]) // getTrade
        .mockResolvedValueOnce([[{ total: 1 }]]) // listLedger count
        .mockResolvedValueOnce([[sampleLedgerRow()]]) // listLedger rows
        .mockResolvedValueOnce([[{ bought_kwh: '4.000', sold_kwh: '0.000', spent_credits: '37.00', earned_credits: '0.00' }]]), // listLedger summary
    };
    const svc = createMysqlTradeService({ pool, clock: () => NOW });

    const trades = await svc.listTrades(buyer);
    expect(trades.trades).toHaveLength(1);
    const trade = await svc.getTrade(buyer, 42);
    expect(trade.tradeId).toBe(42);
    const ledger = await svc.listLedger(buyer);
    expect(ledger.total).toBe(1);
    expect(ledger.summary.spentCredits).toBe(37);

    for (const [sql] of pool.query.mock.calls) {
      expect(sql).toContain('vw_energy_ledger_enriched');
    }
  });
});

describe('createMysqlReportingSource (SQL-backed analytics)', () => {
  it('pushes energy aggregation to MySQL with day/week/month buckets and zero-fills empty periods', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ id: 1 }]]) // assertZoneExists
        .mockResolvedValueOnce([
          [
            {
              period_start: '2026-12-01',
              reading_count: 3,
              generated_kwh: '45.500',
              consumed_kwh: '20.250',
            },
          ],
        ]),
    };
    const svc = createMysqlReportingSource({ pool, now: () => NOW, aliasSalt: 'test-salt' });
    const q = parseReportQuery({ from: '2026-12-01', to: '2026-12-03', groupBy: 'day', zoneId: '1' }, { now: NOW });
    const res = await svc.getEnergy(q);

    expect(res.meta.demoData).toBe(false);
    expect(res.meta.demoLabel).toBeNull();
    expect(res.data.periods).toHaveLength(3);
    expect(res.data.periods[0]).toMatchObject({
      periodStart: '2026-12-01',
      generatedKwh: 45.5,
      consumedKwh: 20.25,
      surplusKwh: 25.25,
      readingCount: 3,
    });
    expect(res.data.periods[1].readingCount).toBe(0);
    expect(res.data.totals).toEqual({
      generatedKwh: 45.5,
      consumedKwh: 20.25,
      surplusKwh: 25.25,
      readingCount: 3,
    });
    expect(pool.query.mock.calls[1][0]).toContain('GROUP BY period_start');
    expect(pool.query.mock.calls[1][0]).toContain('SUM(m.generated_kwh)');

    // Week and month bucketing expressions
    const weekPool = { query: vi.fn().mockResolvedValue([[]]) };
    const weekSvc = createMysqlReportingSource({ pool: weekPool, now: () => NOW });
    await weekSvc.getEnergy(parseReportQuery({ from: '2026-12-01', to: '2026-12-14', groupBy: 'week' }, { now: NOW }));
    expect(weekPool.query.mock.calls[0][0]).toContain('WEEKDAY(m.recorded_at)');

    const monthPool = { query: vi.fn().mockResolvedValue([[]]) };
    const monthSvc = createMysqlReportingSource({ pool: monthPool, now: () => NOW });
    await monthSvc.getEnergy(parseReportQuery({ from: '2026-11-01', to: '2026-12-31', groupBy: 'month' }, { now: NOW }));
    expect(monthPool.query.mock.calls[0][0]).toContain("'%Y-%m-01'");
  });

  it('aggregates completed trades via vw_energy_ledger_enriched using SUM, COUNT, AVG', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue([
        [
          {
            period_start: '2026-12-02',
            trade_count: 2,
            traded_kwh: '10.000',
            settlement_amount: '85.00',
            avg_unit_price: '8.50',
          },
        ],
      ]),
    };
    const svc = createMysqlReportingSource({ pool, now: () => NOW });
    const q = parseReportQuery({ from: '2026-12-01', to: '2026-12-03', groupBy: 'day' }, { now: NOW });
    const res = await svc.getTrades(q);

    expect(res.data.totals).toEqual({
      tradedKwh: 10,
      settlementAmount: 85,
      tradeCount: 2,
      averagePricePerKwh: 8.5,
    });
    const sql = pool.query.mock.calls[0][0];
    expect(sql).toContain('vw_energy_ledger_enriched');
    expect(sql).toContain('AVG(e.unit_price)');
    expect(sql).toContain('GROUP BY period_start');
  });

  it('runs separate SQL aggregations for activity, zones, and aliased participant summaries', async () => {
    const pool = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM energy_listings l') && sql.includes('GROUP BY period_start')) {
          return [[{ period_start: '2026-12-01', listings_created: 2, offered_kwh: '50.000' }]];
        }
        if (sql.includes('fn_effective_listing_status')) {
          return [[{ effective_status: 'open', listing_count: 2, offered_kwh: '50.000', remaining_kwh: '40.000' }]];
        }
        if (sql.includes('FROM energy_ledger orig')) {
          return [[{ effective_status: 'completed', trade_count: 1, energy_kwh: '10.000', settlement_amount: '80.00' }]];
        }
        if (sql.includes('FROM microgrid_zones z')) {
          return [
            [
              {
                zone_id: 1,
                zone_name: 'Riverside Cluster',
                generated_kwh: '100.000',
                consumed_kwh: '60.000',
                traded_kwh: '10.000',
                trade_count: 1,
                settlement_amount: '80.00',
                listings_created: 2,
                offered_kwh: '50.000',
              },
            ],
          ];
        }
        if (sql.includes('FROM participants p')) {
          return [
            [
              {
                participant_id: 1,
                generated_kwh: '60.000',
                consumed_kwh: '20.000',
                sold_kwh: '10.000',
                bought_kwh: '0.000',
                completed_trades: 1,
                listings_created: 1,
              },
              {
                participant_id: 2,
                generated_kwh: '40.000',
                consumed_kwh: '15.000',
                sold_kwh: '0.000',
                bought_kwh: '10.000',
                completed_trades: 1,
                listings_created: 0,
              },
            ],
          ];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }),
    };
    const svc = createMysqlReportingSource({ pool, now: () => NOW, aliasSalt: 'salt-1' });
    const q = parseReportQuery({ from: '2026-12-01', to: '2026-12-02', limit: '1' }, { now: NOW });

    const activity = await svc.getActivity(q);
    expect(activity.data.totals).toEqual({ listingsCreated: 2, offeredKwh: 50, tradesRecorded: 1 });
    expect(activity.data.listingStatusSummary.find((s) => s.status === 'open').remainingKwh).toBe(40);

    const zones = await svc.getZoneComparison(q);
    expect(zones.data.zones[0].zoneName).toBe('Riverside Cluster');
    expect(zones.data.totals.surplusKwh).toBe(40);

    const participants = await svc.getParticipantSummary(q, { role: 'operator', participantId: 10 });
    expect(participants.meta.truncated).toBe(true);
    expect(participants.meta.scope).toBe('all-participants-aliased');
    expect(participants.data.participants).toHaveLength(1);
    expect(participants.data.participants[0].participantRef).toMatch(/^P-[A-F0-9]{6}$/);
    const participantSql = pool.query.mock.calls.find(([s]) => s.includes('FROM participants p'))[0];
    expect(participantSql).not.toContain('full_name');
    expect(participantSql).not.toContain('email');
    expect(participantSql).not.toContain('wallet_balance');

    await expect(
      svc.getParticipantSummary(q, { role: 'participant', participantId: null }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('routes /api/analytics in app.js directly to MySQL reporting SQL without calling findReadings', async () => {
    const okPool = {
      query: vi.fn().mockResolvedValue([[]]),
    };
    const energyRepo = createMysqlEnergyRepository(okPool);
    const findReadingsSpy = vi.spyOn(energyRepo, 'findReadings');
    const app = createApp({
      repository: energyRepo,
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

    const res = await request(app).get('/api/analytics/energy?from=2026-12-01&to=2026-12-03');
    expect(res.status).toBe(200);
    expect(res.body.meta.demoData).toBe(false);
    expect(findReadingsSpy).not.toHaveBeenCalled();
    expect(okPool.query.mock.calls[0][0]).toContain('GROUP BY period_start');
  });
});
