import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createMockEnergyRepository } from '../src/repositories/mock/mockEnergyRepository.js';
import { DEMO_IDENTITY_HEADER } from '../src/shared/constants.js';
import { generateReadingSample } from '../src/simulator/telemetryModel.js';

const silentLogger = { error() {} };

function makeSimFixture() {
  return {
    zones: [
      { id: 1, name: 'Online Zone', location: 'North', capacityKw: 200, gridStatus: 'online' },
      { id: 2, name: 'Degraded Zone', location: 'East', capacityKw: 150, gridStatus: 'degraded' },
      { id: 3, name: 'Offline Zone', location: 'South', capacityKw: 100, gridStatus: 'offline' },
    ],
    participants: [
      { id: 1, name: 'Active Prosumer', role: 'prosumer', zoneId: 1, walletBalance: 100, isActive: true },
      { id: 2, name: 'Degraded Prosumer', role: 'prosumer', zoneId: 2, walletBalance: 100, isActive: true },
      { id: 3, name: 'Offline Prosumer', role: 'prosumer', zoneId: 3, walletBalance: 100, isActive: true },
      { id: 4, name: 'Active Consumer', role: 'consumer', zoneId: 1, walletBalance: 50, isActive: true },
      { id: 5, name: 'Suspended Prosumer', role: 'prosumer', zoneId: 1, walletBalance: 80, isActive: false },
      { id: 10, name: 'Grid Operator', role: 'operator', zoneId: 1, walletBalance: 0, isActive: true },
    ],
    readings: [
      {
        id: 1,
        participantId: 1,
        recordedAt: '2026-12-18T12:00:00.000Z',
        generatedKwh: 20,
        consumedKwh: 5,
        batteryStateOfChargePct: 60,
        verificationStatus: 'verified',
      },
    ],
  };
}

const FIXED_NOW = new Date('2026-12-26T10:00:00.000Z');
const appsToClose = [];

function createTestApp({ clock = () => FIXED_NOW } = {}) {
  const repository = createMockEnergyRepository({ seed: makeSimFixture() });
  const app = createApp({
    repository,
    config: { corsOrigin: ['http://localhost:5173'], nodeEnv: 'test' },
    clock,
    logger: silentLogger,
  });
  appsToClose.push(app);
  return { app, repository };
}

afterEach(() => {
  while (appsToClose.length > 0) {
    const app = appsToClose.pop();
    app.locals.simulatorService?.shutdown();
  }
});

describe('telemetryModel.generateReadingSample', () => {
  const fixedRng = () => 0.5;
  const prosumer = { id: 1, role: 'prosumer', zoneId: 1 };
  const consumer = { id: 4, role: 'consumer', zoneId: 1 };
  const onlineZone = { id: 1, gridStatus: 'online' };
  const degradedZone = { id: 2, gridStatus: 'degraded' };
  const offlineZone = { id: 3, gridStatus: 'offline' };

  it('produces strictly 0.000 kWh solar generation at night hours', () => {
    for (const hour of [0, 2, 5, 19, 21, 23]) {
      const sample = generateReadingSample({
        participant: prosumer,
        zone: onlineZone,
        solarHour: hour,
        weather: 'sunny',
        previousBatterySoc: 70,
        random: fixedRng,
      });
      expect(sample.generatedKwh).toBe(0);
      expect(sample.consumedKwh).toBeGreaterThan(0);
      expect(sample.batteryStateOfChargePct).toBeLessThan(70);
    }
  });

  it('peaks during midday and scales down with weather and degraded grid status', () => {
    const sunny = generateReadingSample({ participant: prosumer, zone: onlineZone, solarHour: 12, weather: 'sunny', previousBatterySoc: 50, random: fixedRng });
    const partly = generateReadingSample({ participant: prosumer, zone: onlineZone, solarHour: 12, weather: 'partly_cloudy', previousBatterySoc: 50, random: fixedRng });
    const overcast = generateReadingSample({ participant: prosumer, zone: onlineZone, solarHour: 12, weather: 'overcast', previousBatterySoc: 50, random: fixedRng });
    const degraded = generateReadingSample({ participant: prosumer, zone: degradedZone, solarHour: 12, weather: 'sunny', previousBatterySoc: 50, random: fixedRng });
    const offline = generateReadingSample({ participant: prosumer, zone: offlineZone, solarHour: 12, weather: 'sunny', previousBatterySoc: 50, random: fixedRng });

    expect(sunny.generatedKwh).toBeGreaterThan(partly.generatedKwh);
    expect(partly.generatedKwh).toBeGreaterThan(overcast.generatedKwh);
    expect(degraded.generatedKwh).toBeCloseTo(sunny.generatedKwh * 0.55, 2);
    expect(offline.generatedKwh).toBe(0);
    expect(offline.consumedKwh).toBeGreaterThan(0);
    expect(sunny.batteryStateOfChargePct).toBeGreaterThan(50);
  });

  it('always outputs 0.000 kWh generation and null battery SoC for consumers', () => {
    const sample = generateReadingSample({
      participant: consumer,
      zone: onlineZone,
      solarHour: 12,
      weather: 'sunny',
      previousBatterySoc: 90,
      random: fixedRng,
    });
    expect(sample.generatedKwh).toBe(0);
    expect(sample.batteryStateOfChargePct).toBeNull();
    expect(sample.consumedKwh).toBeGreaterThan(0);
  });

  it('clamps battery SoC to 15.00..99.00 and respects decimal precision bounds', () => {
    const low = generateReadingSample({ participant: prosumer, zone: offlineZone, solarHour: 20, weather: 'overcast', previousBatterySoc: 15, random: fixedRng });
    const high = generateReadingSample({ participant: prosumer, zone: onlineZone, solarHour: 12, weather: 'sunny', previousBatterySoc: 98.5, random: fixedRng });
    expect(low.batteryStateOfChargePct).toBeGreaterThanOrEqual(15);
    expect(high.batteryStateOfChargePct).toBeLessThanOrEqual(99);
    expect(Math.abs(low.generatedKwh * 1000 - Math.round(low.generatedKwh * 1000))).toBeLessThan(1e-6);
    expect(Math.abs(high.batteryStateOfChargePct * 100 - Math.round(high.batteryStateOfChargePct * 100))).toBeLessThan(1e-6);
  });

  it('rejects operator accounts with 403 OPERATOR_NO_METER', () => {
    expect(() =>
      generateReadingSample({
        participant: { id: 10, role: 'operator', zoneId: 1 },
        zone: onlineZone,
      }),
    ).toThrow(/Operators do not own smart meters/);
  });
});

describe('/api/simulator routes & DBMS integrity rules', () => {
  it('starts paused on boot (never auto-runs in test mode) and enforces authentication', async () => {
    const { app } = createTestApp();
    const unauth = await request(app).get('/api/simulator/status');
    expect(unauth.status).toBe(401);

    const status = await request(app)
      .get('/api/simulator/status')
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(status.status).toBe(200);
    expect(status.body.success).toBe(true);
    expect(status.body.data.running).toBe(false);
    expect(status.body.data.ticksCompleted).toBe(0);
  });

  it('enforces role guards and blocks suspended accounts', async () => {
    const { app } = createTestApp();

    // Operator cannot generate a meter reading for themselves.
    const opSelf = await request(app)
      .post('/api/simulator/generate-self')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ weather: 'sunny', solarHour: 12 });
    expect(opSelf.status).toBe(403);
    expect(opSelf.body.error.code).toBe('OPERATOR_NO_METER');

    // Residents cannot start/stop/tick the grid simulator.
    for (const path of ['/api/simulator/start', '/api/simulator/stop', '/api/simulator/tick']) {
      const res = await request(app)
        .post(path)
        .set(DEMO_IDENTITY_HEADER, '1')
        .send({});
      expect(res.status).toBe(403);
    }

    // Suspended participant is blocked centrally with ACCOUNT_INACTIVE.
    const suspended = await request(app)
      .post('/api/simulator/generate-self')
      .set(DEMO_IDENTITY_HEADER, '5')
      .send({ weather: 'sunny', solarHour: 12 });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('runs a grid tick skipping operators & suspended accounts, storing all rows unverified', async () => {
    const { app } = createTestApp();

    const beforeCap = await request(app).get('/api/participants/1/listing-capacity');
    expect(beforeCap.body.data.verifiedSurplusKwh).toBe(15);

    const tick = await request(app)
      .post('/api/simulator/tick')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ weather: 'sunny', solarHour: 12 });

    expect(tick.status).toBe(201);
    expect(tick.body.success).toBe(true);
    // Eligible active residents: ids 1, 2, 3, 4 (excludes suspended #5 and operator #10).
    expect(tick.body.data.createdCount).toBe(4);
    expect(tick.body.data.skippedCount).toBe(0);
    expect(tick.body.data.nextSolarHour).toBe(13);

    const byParticipant = new Map(tick.body.data.readings.map((r) => [r.participantId, r]));
    expect(byParticipant.has(5)).toBe(false);
    expect(byParticipant.has(10)).toBe(false);

    // Every auto-generated reading MUST enter unverified.
    for (const r of tick.body.data.readings) {
      expect(r.verificationStatus).toBe('unverified');
      expect(r.verifiedBy).toBeNull();
      expect(r.verifiedAt).toBeNull();
      expect(Date.parse(r.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());
    }

    // Offline zone prosumer generates 0, consumer generates 0 with null battery.
    expect(byParticipant.get(3).generatedKwh).toBe(0);
    expect(byParticipant.get(4).generatedKwh).toBe(0);
    expect(byParticipant.get(4).batteryStateOfChargePct).toBeNull();

    // Unverified reading MUST NOT increase sellable listing capacity yet.
    const capWhileUnverified = await request(app).get('/api/participants/1/listing-capacity');
    expect(capWhileUnverified.body.data.verifiedSurplusKwh).toBe(15);

    // Once verified by operator, capacity updates cleanly.
    const generatedId = byParticipant.get(1).id;
    const expectedDelta = byParticipant.get(1).netKwh;
    const verifyRes = await request(app)
      .patch(`/api/readings/${generatedId}/verify`)
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(verifyRes.status).toBe(200);

    const afterCap = await request(app).get('/api/participants/1/listing-capacity');
    expect(afterCap.body.data.verifiedSurplusKwh).toBeCloseTo(15 + expectedDelta, 3);
  });

  it('generates unique <= now timestamps across back-to-back calls under a frozen clock', async () => {
    const { app } = createTestApp();
    const first = await request(app)
      .post('/api/simulator/generate-self')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ weather: 'partly_cloudy', solarHour: 11 });
    const second = await request(app)
      .post('/api/simulator/generate-self')
      .set(DEMO_IDENTITY_HEADER, '1')
      .send({ weather: 'overcast', solarHour: 12 });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.data.reading.recordedAt).not.toBe(second.body.data.reading.recordedAt);
    expect(Date.parse(first.body.data.reading.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());
    expect(Date.parse(second.body.data.reading.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());
  });

  it('validates simulator config and cleanly starts/stops intervals', async () => {
    const { app } = createTestApp();
    const bad = await request(app)
      .post('/api/simulator/start')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ intervalSec: 1, weather: 'stormy', solarHour: 99 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const started = await request(app)
      .post('/api/simulator/start')
      .set(DEMO_IDENTITY_HEADER, '10')
      .send({ intervalSec: 30, weather: 'overcast', solarHour: 15, autoAdvanceHour: true, runImmediately: true });
    expect(started.status).toBe(200);
    expect(started.body.data.running).toBe(true);
    expect(started.body.data.ticksCompleted).toBe(1);
    expect(started.body.data.totalReadingsGenerated).toBe(4);
    expect(started.body.data.solarHour).toBe(16);

    const stopped = await request(app)
      .post('/api/simulator/stop')
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(stopped.status).toBe(200);
    expect(stopped.body.data.running).toBe(false);
    expect(stopped.body.data.stoppedReason).toBe('operator_stopped');
  });
});
