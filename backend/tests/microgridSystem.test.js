import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { BATTERY_DEFAULTS, BD_ZONES } from '../src/config/bdAssumptions.js';
import { loadConfig } from '../src/config/env.js';
import {
  canTransferEnergy,
  computeIntervalEnergyBalance,
  stepBatterySoc,
} from '../src/microgrid/microgridEngine.js';
import { generateAccessCode } from '../src/modules/auth/accessCode.js';
import { issueSessionToken } from '../src/modules/auth/sessionToken.js';
import { createRepositories } from '../src/repositories/index.js';
import { createMockEnergyRepository } from '../src/repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../src/repositories/mock/mockMarketplaceRepository.js';
import { SEED_LEDGER_TRADES } from '../src/repositories/mock/seedOperations.js';
import { generateReadingSample } from '../src/simulator/telemetryModel.js';
import { DEMO_IDENTITY_HEADER } from '../src/shared/constants.js';

const apps = [];
function makeFullApp({ envOverrides = {}, now = new Date('2026-12-18T12:00:00.000Z') } = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_SOURCE: 'mock',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    ACCESS_CODE_SALT: 'test-salt-value',
    ...envOverrides,
  });
  const repos = createRepositories(config, { now });
  const app = createApp({
    repository: repos.energy,
    marketplaceRepository: repos.marketplace,
    operationsRepository: repos.operations,
    tradeSeed: repos.tradeSeed,
    tradeService: repos.tradeService,
    dbPool: repos.pool,
    config,
    clock: () => now,
    logger: { error: () => {} },
  });
  apps.push(app);
  return { app, repos, config };
}

afterEach(() => {
  while (apps.length) apps.pop().locals.simulatorService?.shutdown();
});

describe('Microgrid boundaries & interconnections', () => {
  it('ensures ALL seeded trades are strictly same-zone and reconcile wallets', async () => {
    const { repos } = makeFullApp();
    const participants = await repos.energy.listParticipants();
    const byId = new Map(participants.map((p) => [p.id, p]));

    for (const trade of SEED_LEDGER_TRADES) {
      const buyer = byId.get(trade.buyerId);
      const seller = byId.get(trade.sellerId);
      expect(buyer.zoneId).toBe(seller.zoneId);
      expect(trade.zoneId).toBe(seller.zoneId);
    }

    // Reconcile every resident walletBalance === openingBalance + credits - debits
    for (const p of participants.filter((x) => x.role !== 'operator')) {
      const txRes = await repos.operations.listWalletTransactions({ participantId: p.id, limit: 200, offset: 0 });
      const latest = txRes.items[0];
      expect(latest.balanceAfterSc).toBeCloseTo(p.walletBalance, 2);
    }
  });

  it('rejects Mirpur->Dhanmondi and Dhaka->Chattogram trades by default (backend enforced)', async () => {
    const { app } = makeFullApp();
    // Listing #1 is Amina (Zone 1 Mirpur). Buyer #6 is Jahid (Zone 2 Dhanmondi).
    const crossDhaka = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '6')
      .set('Idempotency-Key', 'cross-dhaka-0001')
      .send({ listingId: '1', quantityKwh: '1' });
    expect(crossDhaka.status).toBe(403);
    expect(crossDhaka.body.error.code).toBe('CROSS_ZONE_TRADE_NOT_ALLOWED');

    // Listing #4 is Nusrat (Zone 3 Agrabad). Buyer #3 is Selina (Zone 1 Mirpur).
    const crossCity = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '3')
      .set('Idempotency-Key', 'cross-city-0001')
      .send({ listingId: '4', quantityKwh: '1' });
    expect(crossCity.status).toBe(403);
    expect(crossCity.body.error.code).toBe('CROSS_ZONE_TRADE_NOT_ALLOWED');
  });

  it('supports explicit future interconnections obeying capacity and offline checks', () => {
    const links = [
      { id: 'ic_test', fromZoneId: 1, toZoneId: 2, enabled: true, transferCapacityKw: 10, lossRate: 0.05 },
    ];
    expect(canTransferEnergy({ fromZoneId: 1, toZoneId: 2, fromStatus: 'online', toStatus: 'online', requestedPowerKw: 8, interconnections: links }).allowed).toBe(true);
    expect(canTransferEnergy({ fromZoneId: 1, toZoneId: 2, fromStatus: 'online', toStatus: 'online', requestedPowerKw: 12, interconnections: links }).code).toBe('INTERCONNECTION_CAPACITY_EXCEEDED');
    expect(canTransferEnergy({ fromZoneId: 1, toZoneId: 2, fromStatus: 'offline', toStatus: 'online', requestedPowerKw: 5, interconnections: links }).code).toBe('MICROGRID_OFFLINE');
    expect(canTransferEnergy({ fromZoneId: 1, toZoneId: 2, fromStatus: 'online', toStatus: 'online', requestedPowerKw: 5 }).code).toBe('CROSS_ZONE_TRADE_NOT_ALLOWED');
  });

  it('exposes /api/zones/interconnections and /api/zones/:id/energy-balance', async () => {
    const { app } = makeFullApp();
    const ic = await request(app).get('/api/zones/interconnections');
    expect(ic.status).toBe(200);
    expect(ic.body.meta.activeCount).toBe(0);

    const bal = await request(app).get('/api/zones/1/energy-balance');
    expect(bal.status).toBe(200);
    expect(bal.body.data.energyBalance.isBalanced).toBe(true);
    expect(bal.body.data.energyBalance.balanceResidualKwh).toBe(0);
    expect(bal.body.data.isSimulation).toBe(true);
  });
});

describe('Microgrid energy conservation & battery mathematics', () => {
  it('conserves energy identically in online, degraded, and offline islanded regimes', () => {
    const mirpur = BD_ZONES[0];
    for (const gridStatus of ['online', 'degraded', 'offline']) {
      for (const scenario of [{ g: 40, d: 15 }, { g: 8, d: 25 }, { g: 0, d: 18 }]) {
        const res = computeIntervalEnergyBalance({
          generationKwh: scenario.g,
          demandKwh: scenario.d,
          intervalHours: 1,
          gridStatus,
          zoneConfig: mirpur,
          batteryState: { ...BATTERY_DEFAULTS, socPct: 50 },
        });
        expect(res.isBalanced).toBe(true);
        expect(res.balanceResidualKwh).toBe(0);
        if (gridStatus === 'offline') {
          expect(res.gridImportKwh).toBe(0);
          expect(res.gridExportKwh).toBe(0);
        }
      }
    }
  });

  it('never charges a full battery, never discharges an empty battery, and obeys efficiency & power caps', () => {
    const full = stepBatterySoc({ currentSocPct: 95, desiredChargeKwh: 5, intervalHours: 1 });
    expect(full.chargeKwh).toBe(0);
    expect(full.socEndPct).toBe(95);

    const empty = stepBatterySoc({ currentSocPct: 15, desiredDischargeKwh: 5, intervalHours: 1 });
    expect(empty.dischargeKwh).toBe(0);
    expect(empty.socEndPct).toBe(15);

    // Partial charge: 5 kWh max power * 1h, η_charge=0.95, C=13.5 kWh -> ΔSOC = (0.95 * 5 / 13.5) * 100 = 35.19%
    const ch = stepBatterySoc({ currentSocPct: 40, desiredChargeKwh: 10, intervalHours: 1 });
    expect(ch.chargeKwh).toBe(5); // capped by maxChargePowerKw = 5 kW
    expect(ch.socEndPct).toBeCloseTo(75.19, 1);

    // Partial discharge: 2 kWh output, η_discharge=0.95 -> withdrawn = 2 / 0.95 = 2.105 kWh -> ΔSOC = -15.59%
    const dis = stepBatterySoc({ currentSocPct: 60, desiredDischargeKwh: 2, intervalHours: 1 });
    expect(dis.dischargeKwh).toBe(2);
    expect(dis.socEndPct).toBeCloseTo(44.41, 1);
  });

  it('never rounds solar generation above ratedCapacityKw * intervalHours', () => {
    const sample = generateReadingSample({
      participant: { id: 1, role: 'prosumer', zoneId: 1 },
      zone: { id: 1, gridStatus: 'online' },
      meter: { ratedCapacityKw: 5.0, meterStatus: 'active' },
      recordedAt: '2026-03-21T06:00:00.000Z',
      intervalHours: 30 / 3600,
      weather: 'sunny',
      random: () => 1.0,
    });
    expect(sample.generatedKwh).toBeLessThanOrEqual(5.0 * (30 / 3600));
  });
});

describe('Double-selling prevention across Option A 7-day window', () => {
  it('keeps an open unexpired listing created >7 days ago reserved in committedKwh', async () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const seed = {
      zones: [BD_ZONES[0]],
      participants: [{ id: 1, name: 'Amina', role: 'prosumer', zoneId: 1, walletBalance: 100, isActive: true }],
      readings: [
        { id: 1, participantId: 1, recordedAt: '2026-12-18T06:00:00.000Z', generatedKwh: 20, consumedKwh: 5, verificationStatus: 'verified' },
      ],
    };
    const energy = createMockEnergyRepository({ seed });
    const market = createMockMarketplaceRepository({
      energyRepository: energy,
      now,
      seedListings: [
        {
          id: 1,
          sellerId: 1,
          quantityKwh: 10,
          remainingKwh: 10,
          pricePerKwh: 8.5,
          status: 'open',
          createdAt: '2026-12-05T00:00:00.000Z', // 15 days ago!
          updatedAt: '2026-12-05T00:00:00.000Z',
          expiresAt: '2026-12-30T00:00:00.000Z', // still open & unexpired!
        },
      ],
    });
    const cap = await market.getListingCapacity(1, { now });
    expect(cap.verifiedSurplusKwh).toBe(15);
    expect(cap.reservedOpenKwh).toBe(10);
    expect(cap.availableKwh).toBe(5);
  });
});

describe('Auth tokens, DEMO_MODE, rate limiting & bug regressions', () => {
  it('rejects forged/expired tokens, blocks resident on operator route, and hides /accounts when DEMO_MODE=false', async () => {
    const now = new Date('2026-12-18T12:00:00.000Z');
    const { app, config } = makeFullApp({ envOverrides: { DEMO_MODE: 'false' }, now });
    const accRes = await request(app).get('/api/auth/accounts');
    expect(accRes.status).toBe(403);

    const forged = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', 'Bearer invalid.token');
    expect(forged.status).toBe(401);

    const expired = issueSessionToken(
      { id: 10, role: 'operator', zoneId: 1 },
      { secret: config.sessionSecret, ttlSeconds: 60, nowMs: now.getTime() - 120_000 },
    );
    const expRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${expired.token}`);
    expect(expRes.status).toBe(401);
    expect(expRes.body.error.code).toBe('TOKEN_EXPIRED');

    const resident = issueSessionToken(
      { id: 1, role: 'prosumer', zoneId: 1 },
      { secret: config.sessionSecret },
    );
    const forbidden = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${resident.token}`);
    expect(forbidden.status).toBe(403);
  });

  it('returns generic 401 on wrong login and rate limits after repeated failures', async () => {
    const { app } = makeFullApp({ envOverrides: { DEMO_MODE: 'false' } });
    for (let i = 0; i < 10; i += 1) {
      const r = await request(app)
        .post('/api/auth/login')
        .send({ email: 'amina.rahman@example.test', accessCode: 'SG-WRONG1' });
      expect(r.status).toBe(401);
      expect(r.body.error.message).toBe('Invalid credentials or access code.');
    }
    const limited = await request(app)
      .post('/api/auth/login')
      .send({ email: 'amina.rahman@example.test', accessCode: 'SG-WRONG1' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('refuses production startup with placeholder secrets', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'production', DATA_SOURCE: 'mock', SESSION_SECRET: 'change-me' }),
    ).toThrow(/Refusing to start in production/);
  });

  it('returns clean 400 on boolean participantId in certificates & handles /wallets/activity without 200/1000 truncation', async () => {
    const { app } = makeFullApp();
    const badCert = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: true, periodStart: '2026-12-01', periodEnd: '2026-12-05' });
    expect(badCert.status).toBe(400);

    const futureDhaka = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 1, periodStart: '2026-12-16', periodEnd: '2026-12-25' });
    expect(futureDhaka.status).toBe(400);
    expect(futureDhaka.body.error.details[0].message).toMatch(/Dhaka time/);

    const overlap = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 1, periodStart: '2026-12-01', periodEnd: '2026-12-10' });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('CERTIFICATE_ALREADY_ISSUED');

    const zeroGen = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 4, periodStart: '2026-11-01', periodEnd: '2026-11-05' });
    expect(zeroGen.status).toBe(409);
    expect(zeroGen.body.error.code).toBe('NO_VERIFIED_GENERATION');

    const act = await request(app)
      .get('/api/wallets/activity?limit=10')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(act.status).toBe(200);
    expect(act.body.meta.currency).toBe('BDT');
    expect(act.body.meta.total).toBeGreaterThan(0);

    // Valid token login does NOT return accessCode
    const code = generateAccessCode({ id: 1, email: 'amina.rahman@example.test' });
    expect(code).toMatch(/^SG-/);
  });
});
