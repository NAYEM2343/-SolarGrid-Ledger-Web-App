import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { buildSeedData } from '../repositories/mock/seedData.js';
import { fromMilliKwh, hasAtMostThreeDecimals, subtractKwh, sumKwh, toMilliKwh } from '../shared/energy.js';
import { isRealDate, toUtcRange } from '../shared/validation.js';
import { makeApp, silentLogger } from './helpers.js';

describe('app foundations', () => {
  it('answers GET /health with the success envelope', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { status: 'ok' },
      meta: { dataSource: 'mock', isDemoData: true },
    });
  });

  it('returns the error envelope for unknown routes', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: expect.any(String), details: [] },
    });
  });

  it('allows the configured CORS origin only', async () => {
    const { app } = makeApp();
    const allowed = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await request(app).get('/health').set('Origin', 'http://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('hides internal details on unexpected errors', async () => {
    const repository = createMockEnergyRepository();
    repository.listZones = async () => {
      throw new Error('database password is hunter2');
    };
    const logger = { error: vi.fn() };
    const app = createApp({
      repository,
      config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
      logger,
    });

    const res = await request(app).get('/api/zones');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.', details: [] },
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(logger.error).toHaveBeenCalledOnce();
  });
});

describe('demonstration seed data', () => {
  it('is deterministic', () => {
    expect(buildSeedData()).toEqual(buildSeedData());
  });

  it('is labelled as demonstration data by the API', async () => {
    const app = createApp({
      repository: createMockEnergyRepository(),
      config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
      logger: silentLogger,
    });
    const res = await request(app).get('/api/zones/summary');
    expect(res.body.meta).toMatchObject({ dataSource: 'mock', isDemoData: true });
  });

  it('summary totals match an independent recomputation from the raw seed', async () => {
    const seed = buildSeedData();
    const app = createApp({
      repository: createMockEnergyRepository({ seed }),
      config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
      logger: silentLogger,
    });
    const { data } = (await request(app).get('/api/zones/summary')).body;

    const generatedMilli = seed.readings.reduce((sum, r) => sum + toMilliKwh(r.generatedKwh), 0);
    const consumedMilli = seed.readings.reduce((sum, r) => sum + toMilliKwh(r.consumedKwh), 0);
    expect(data.totals.generatedKwh).toBe(fromMilliKwh(generatedMilli));
    expect(data.totals.consumedKwh).toBe(fromMilliKwh(consumedMilli));
    expect(data.totals.readingCount).toBe(seed.readings.length);
    expect(data.totals.participantCount).toBe(seed.participants.length);

    for (const zone of data.zones) {
      const zoneReadings = seed.readings.filter(
        (r) => seed.participants.find((p) => p.id === r.participantId).zoneId === zone.zoneId,
      );
      expect(zone.readingCount).toBe(zoneReadings.length);
      expect(zone.generatedKwh).toBe(
        fromMilliKwh(zoneReadings.reduce((sum, r) => sum + toMilliKwh(r.generatedKwh), 0)),
      );
    }
  });
});

describe('kWh arithmetic', () => {
  it('does not drift the way floating point does', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumKwh([0.1, 0.2])).toBe(0.3);
    expect(subtractKwh(0.3, 0.1)).toBe(0.2);
  });

  it('detects more than three decimals', () => {
    expect(hasAtMostThreeDecimals(1.234)).toBe(true);
    expect(hasAtMostThreeDecimals(1.2345)).toBe(false);
  });
});

describe('date helpers', () => {
  it('accepts only real calendar dates', () => {
    expect(isRealDate('2026-12-31')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true);
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(isRealDate('2026-04-31')).toBe(false);
    expect(isRealDate('2026-1-5')).toBe(false);
  });

  it('builds a half-open UTC range', () => {
    const range = toUtcRange({ from: '2026-12-01', to: '2026-12-03' });
    expect(range.from.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(range.endExclusive.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(toUtcRange({})).toEqual({ from: null, endExclusive: null });
  });
});

describe('config', () => {
  it('uses safe defaults', () => {
    expect(loadConfig({})).toEqual({
      port: 5000,
      nodeEnv: 'development',
      corsOrigin: ['http://localhost:5173'],
      dataSource: 'mock',
      demoMode: true,
      sessionSecret: 'solargrid-dev-session-secret-change-in-production',
      accessCodeSalt: 'change-me-demo-salt',
      db: {
        host: '127.0.0.1',
        port: 3306,
        user: '',
        password: '',
        database: 'solargrid_ledger',
        poolSize: 10,
      },
      reportingAliasSalt: 'change-me-demo-salt',
      tariffLimits: {
        minPricePerKwh: 4.63,
        maxPricePerKwh: 17.35,
      },
      autoTelemetry: {
        enabled: true,
        intervalSec: 30,
        maxTicks: 40,
      },
    });
  });

  it('keeps DEMO_MODE off by default in production and test', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).demoMode).toBe(false);
    expect(
      loadConfig({
        NODE_ENV: 'production',
        SESSION_SECRET: 'prod-secret-value-at-least-24-chars',
        ACCESS_CODE_SALT: 'prod-salt-value',
      }).demoMode,
    ).toBe(false);
  });

  it('accepts several CORS origins', () => {
    expect(loadConfig({ CORS_ORIGIN: 'http://a.test, http://b.test' }).corsOrigin).toEqual([
      'http://a.test',
      'http://b.test',
    ]);
  });

  it('rejects invalid values', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadConfig({ PORT: '70000' })).toThrow(/PORT/);
    expect(() => loadConfig({ DATA_SOURCE: 'oracle' })).toThrow(/DATA_SOURCE/);
  });
});
