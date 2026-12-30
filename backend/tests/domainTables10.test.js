import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createRepositories } from '../src/repositories/index.js';
import { DEMO_IDENTITY_HEADER } from '../src/shared/constants.js';

const appsToStop = [];

function createFullMockApp() {
  const config = loadConfig({ NODE_ENV: 'test', DATA_SOURCE: 'mock' });
  const now = new Date('2026-12-26T12:00:00.000Z');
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
  appsToStop.push(app);
  return { app, repos, now };
}

afterEach(() => {
  while (appsToStop.length > 0) {
    appsToStop.pop().locals.simulatorService?.shutdown();
  }
});

describe('10 counted domain tables (mock mode + login intact)', () => {
  it('reconciles seeded wallet_transactions balanceAfterSc with every resident walletBalance', async () => {
    const { app } = createFullMockApp();
    const partsRes = await request(app)
      .get('/api/participants?limit=50')
      .set(DEMO_IDENTITY_HEADER, '10');
    const residents = partsRes.body.data.filter((p) => p.role !== 'operator');
    expect(residents).toHaveLength(9);

    for (const r of residents) {
      const txRes = await request(app)
        .get(`/api/wallets/transactions?participantId=${r.id}&limit=100`)
        .set(DEMO_IDENTITY_HEADER, '10');
      expect(txRes.status).toBe(200);
      expect(txRes.body.data.length).toBeGreaterThanOrEqual(1);
      // Newest transaction balanceAfterSc must match participants.walletBalance strictly.
      expect(txRes.body.data[0].balanceAfterSc).toBeCloseTo(Number(r.walletBalance), 2);
    }

    // Unified activity feed (UNION model) combines energy_ledger + wallet_transactions.
    const actRes = await request(app)
      .get('/api/wallets/activity?limit=50')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(actRes.status).toBe(200);
    const sources = new Set(actRes.body.data.map((row) => row.source));
    expect(sources.has('wallet_transactions')).toBe(true);
    expect(sources.has('energy_ledger')).toBe(true);
    expect(actRes.body.meta.unionSources).toEqual(['energy_ledger', 'wallet_transactions']);
  });

  it('manages smart_meters (DISTINCT models, meterId on readings, auto maintenance log, simulator halt)', async () => {
    const { app } = createFullMockApp();

    const opMeters = await request(app).get('/api/meters').set(DEMO_IDENTITY_HEADER, '10');
    expect(opMeters.status).toBe(200);
    expect(opMeters.body.data).toHaveLength(9);

    // Distinct inverter models endpoint.
    const models = await request(app).get('/api/meters/models').set(DEMO_IDENTITY_HEADER, '1');
    expect(models.status).toBe(200);
    expect(models.body.data).toEqual([
      'Fronius Primo 6.0',
      'GridPulse Consumer-M1',
      'Huawei SUN2000',
      'SunGrow SG5K',
    ]);

    // Resident scoped to own meter unless viewing own zone.
    const selfMeter = await request(app).get('/api/meters').set(DEMO_IDENTITY_HEADER, '1');
    expect(selfMeter.body.data).toHaveLength(1);
    expect(selfMeter.body.data[0].serialNumber).toBe('SM-MIR-001');

    const crossBlock = await request(app).get('/api/meters?participantId=2').set(DEMO_IDENTITY_HEADER, '1');
    expect(crossBlock.status).toBe(403);

    // Seeded & newly created readings carry meterId.
    const seededReading = await request(app)
      .get('/api/readings?participantId=1&limit=1')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(seededReading.body.data[0].meterId).toBe(1);

    const newReading = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ recordedAt: '2026-12-26T10:00:00.000Z', generatedKwh: 5.5, consumedKwh: 1.2 });
    expect(newReading.status).toBe(201);
    expect(newReading.body.data.meterId).toBe(1);

    // Mark Amina's meter faulty -> auto-appends maintenance log & simulator emits 0.000 kWh.
    const beforeLogs = await request(app).get('/api/maintenance').set(DEMO_IDENTITY_HEADER, '10');
    const faultRes = await request(app)
      .patch('/api/meters/1/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ meterStatus: 'faulty' });
    expect(faultRes.status).toBe(200);
    expect(faultRes.body.data.meterStatus).toBe('faulty');

    const afterLogs = await request(app).get('/api/maintenance').set(DEMO_IDENTITY_HEADER, '10');
    expect(afterLogs.body.data.length).toBe(beforeLogs.body.data.length + 1);
    expect(afterLogs.body.data[0].eventType).toBe('METER_FAULT');

    const simSelf = await app.locals.simulatorService.generateForParticipant(
      { id: 1, role: 'prosumer', isActive: true },
      { weather: 'sunny', solarHour: 12 },
    );
    expect(simSelf.data.reading.generatedKwh).toBe(0);
    expect(simSelf.data.telemetry.meterStatus).toBe('faulty');
  });

  it('enforces tariff_plans price bands on listing create and edit', async () => {
    const { app } = createFullMockApp();

    const upd = await request(app)
      .patch('/api/tariffs/1')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ minPricePerKwh: 5.0, maxPricePerKwh: 15.0 });
    expect(upd.status).toBe(200);

    const invalidCreate = await request(app)
      .post('/api/listings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ quantityKwh: 2, pricePerKwh: 25.0 });
    expect(invalidCreate.status).toBe(400);
    expect(invalidCreate.body.error.code).toBe('TARIFF_PRICE_OUT_OF_RANGE');

    // Add a recent verified reading inside the 7-day Dhaka window for seller #1.
    const recent = await request(app)
      .post('/api/readings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ recordedAt: '2026-12-25T10:00:00.000Z', generatedKwh: 40, consumedKwh: 2 });
    await request(app)
      .patch(`/api/readings/${recent.body.data.id}/verify`)
      .set(DEMO_IDENTITY_HEADER, '10')
      .expect(200);

    const validCreate = await request(app)
      .post('/api/listings')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ quantityKwh: 2, pricePerKwh: 10.0 });
    expect(validCreate.status).toBe(201);

    const invalidEdit = await request(app)
      .patch(`/api/listings/${validCreate.body.data.id}`)
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ pricePerKwh: 2.0 });
    expect(invalidEdit.status).toBe(400);
    expect(invalidEdit.body.error.code).toBe('TARIFF_PRICE_OUT_OF_RANGE');
  });

  it('auto-logs zone transitions into grid_maintenance_logs and supports create/resolve', async () => {
    const { app } = createFullMockApp();

    const zChange = await request(app)
      .patch('/api/zones/2/status')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ gridStatus: 'offline' });
    expect(zChange.status).toBe(200);

    const logs = await request(app).get('/api/maintenance?zoneId=2&openOnly=true').set(DEMO_IDENTITY_HEADER, '10');
    expect(logs.status).toBe(200);
    expect(logs.body.data[0].eventType).toBe('OUTAGE');

    const resolve1 = await request(app)
      .patch(`/api/maintenance/${logs.body.data[0].id}/resolve`)
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(resolve1.status).toBe(200);
    expect(resolve1.body.data.resolvedAt).not.toBeNull();

    const resolve2 = await request(app)
      .patch(`/api/maintenance/${logs.body.data[0].id}/resolve`)
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(resolve2.status).toBe(409);
  });

  it('appends wallet_transactions on trade + reversal and handles dispute create/delete/resolve-reverse', async () => {
    const { app } = createFullMockApp();

    // Execute new trade: buyer #3 (Selina) buys 2 kWh from listing #1 (Amina, 8.50 SC = 17.00 SC).
    const tradeRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '3')
      .set('Idempotency-Key', 'domain10-trade-001')
      .send({ listingId: '1', quantityKwh: 2 });
    expect(tradeRes.status).toBe(201);

    const ledgerRes = await request(app).get('/api/ledger?limit=5').set(DEMO_IDENTITY_HEADER, '3');
    const latestLedgerId = ledgerRes.body.data.entries[0].entryId;

    // Duplicate open dispute on seeded ledger #3 rejected.
    const dup = await request(app)
      .post('/api/disputes')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ ledgerId: '3', reason: 'Duplicate check' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DISPUTE_ALREADY_OPEN');

    // Raise dispute on new trade, withdraw via real DELETE, then raise again & resolve with reversal.
    const d1 = await request(app)
      .post('/api/disputes')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ ledgerId: latestLedgerId, reason: 'Testing withdrawal' });
    expect(d1.status).toBe(201);

    const del = await request(app)
      .delete(`/api/disputes/${d1.body.data.id}`)
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(del.status).toBe(200);
    expect(del.body.data.deleted).toBe(true);

    const d2 = await request(app)
      .post('/api/disputes')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ ledgerId: latestLedgerId, reason: 'Confirmed meter mismatch' });
    expect(d2.status).toBe(201);

    const resolved = await request(app)
      .patch(`/api/disputes/${d2.body.data.id}/resolve`)
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ action: 'reverse', resolutionNote: 'Approved reversal via dispute' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('resolved_reversed');
    expect(resolved.body.data.reversalLedgerId).toBeTruthy();

    // Confirm append-only wallet_transactions recorded both TRADE and REVERSAL entries.
    const buyerWallets = await request(app)
      .get('/api/wallets/transactions?participantId=3&limit=10')
      .set(DEMO_IDENTITY_HEADER, '3');
    const types = buyerWallets.body.data.map((w) => w.txType);
    expect(types).toContain('TRADE_DEBIT');
    expect(types).toContain('REVERSAL_REFUND');

    const sellerWallets = await request(app)
      .get('/api/wallets/transactions?participantId=1&limit=10')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(sellerWallets.body.data.map((w) => w.txType)).toContain('REVERSAL_CLAWBACK');

    // Raising a dispute on an already-reversed trade returns 409 TRADE_ALREADY_REVERSED.
    const onReversed = await request(app)
      .post('/api/disputes')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ ledgerId: latestLedgerId, reason: 'Already reversed' });
    expect(onReversed.status).toBe(409);
    expect(onReversed.body.error.code).toBe('TRADE_ALREADY_REVERSED');
  });

  it('issues carbon_certificates, rejects duplicates/consumers, and enforces HAVING summary threshold', async () => {
    const { app } = createFullMockApp();

    const listAll = await request(app).get('/api/certificates').set(DEMO_IDENTITY_HEADER, '10');
    expect(listAll.status).toBe(200);
    expect(listAll.body.data).toHaveLength(3);

    // Duplicate period rejected.
    const dup = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 1, periodStart: '2026-11-21', periodEnd: '2026-12-15' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CERTIFICATE_ALREADY_ISSUED');

    // Consumer rejected.
    const cons = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 3, periodStart: '2026-12-01', periodEnd: '2026-12-15' });
    expect(cons.status).toBe(409);
    expect(cons.body.error.code).toBe('NO_VERIFIED_GENERATION');

    // Valid new period for prosumer #2 (Tariq Hossain).
    const issued = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 2, periodStart: '2026-12-01', periodEnd: '2026-12-15' });
    expect(issued.status).toBe(201);
    expect(issued.body.data.co2OffsetKg).toBe(
      Math.round(issued.body.data.verifiedGeneratedKwh * issued.body.data.co2FactorKgPerKwh * 1000) / 1000,
    );

    // HAVING summary threshold filter.
    const summaryAll = await request(app).get('/api/certificates/summary?minOffsetKg=0').set(DEMO_IDENTITY_HEADER, '10');
    expect(summaryAll.body.data.length).toBe(3);

    const summaryHigh = await request(app).get('/api/certificates/summary?minOffsetKg=99999').set(DEMO_IDENTITY_HEADER, '10');
    expect(summaryHigh.body.data).toEqual([]);
  });

  it('requires a demo identity for participant summaries', async () => {
    const { app } = createFullMockApp();
    const anon = await request(app).get('/api/analytics/participants');
    expect(anon.status).toBe(401);
    const operator = await request(app).get('/api/analytics/participants').set(DEMO_IDENTITY_HEADER, '10');
    expect(operator.status).toBe(200);
  });

  it('rejects a certificate period that overlaps an issued one', async () => {
    const { app } = createFullMockApp();
    const res = await request(app)
      .post('/api/certificates/issue')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ participantId: 1, periodStart: '2026-12-01', periodEnd: '2026-12-20' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CERTIFICATE_ALREADY_ISSUED');
  });

  it('closes a dispute as reversed when the trade was already reversed from the ledger', async () => {
    const { app } = createFullMockApp();
    await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, '3')
      .set('Idempotency-Key', 'dispute-after-reversal')
      .send({ listingId: '1', quantityKwh: 1 });
    const ledger = await request(app).get('/api/ledger?limit=1').set(DEMO_IDENTITY_HEADER, '3');
    const ledgerId = ledger.body.data.entries[0].entryId;
    const dispute = await request(app)
      .post('/api/disputes')
      .set(DEMO_IDENTITY_HEADER, '3')
      .send({ ledgerId, reason: 'Meter mismatch' });
    const reversal = await request(app)
      .post(`/api/ledger/${ledgerId}/reverse`)
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ reason: 'Reversed from audit ledger' });
    expect(reversal.status).toBe(201);

    const resolved = await request(app)
      .patch(`/api/disputes/${dispute.body.data.id}/resolve`)
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ action: 'reverse', resolutionNote: 'Already refunded' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('resolved_reversed');
    expect(resolved.body.data.reversalLedgerId).toBe(reversal.body.data.entryId);
  });
});
