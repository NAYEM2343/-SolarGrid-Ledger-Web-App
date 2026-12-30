import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createMockEnergyRepository } from '../src/repositories/mock/mockEnergyRepository.js';
import { createReadingsService } from '../src/modules/readings/readings.service.js';
import { DEMO_IDENTITY_HEADER } from '../src/shared/constants.js';
import { createSimulatorService } from '../src/simulator/simulator.service.js';
import { generateReadingSample } from '../src/simulator/telemetryModel.js';

const silentLogger = { error() {}, log() {} };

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
        recordedAt: '2026-12-25T12:00:00.000Z',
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
const servicesToClose = [];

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
    appsToClose.pop().locals.simulatorService?.shutdown();
  }
  while (servicesToClose.length > 0) {
    servicesToClose.pop().shutdown();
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

describe('Automatic background telemetry & read-only /api/simulator/status', () => {
  it('defaults AUTO_TELEMETRY_ENABLED safely based on NODE_ENV and clamps interval', () => {
    const testCfg = loadConfig({ NODE_ENV: 'test', DATA_SOURCE: 'mock', AUTO_TELEMETRY_ENABLED: 'true' });
    expect(testCfg.autoTelemetry.enabled).toBe(false);

    const devCfg = loadConfig({ NODE_ENV: 'development', DATA_SOURCE: 'mock', AUTO_TELEMETRY_INTERVAL_SEC: '2' });
    expect(devCfg.autoTelemetry.enabled).toBe(true);
    expect(devCfg.autoTelemetry.intervalSec).toBe(10);
    expect(devCfg.autoTelemetry.maxTicks).toBe(40);
  });

  it('exposes only read-only GET /api/simulator/status (manual HTTP triggers removed)', async () => {
    const { app } = createTestApp();

    expect((await request(app).get('/api/simulator/status')).status).toBe(401);

    const status = await request(app)
      .get('/api/simulator/status')
      .set(DEMO_IDENTITY_HEADER, '10');
    expect(status.status).toBe(200);
    expect(status.body.success).toBe(true);
    expect(status.body.data).toMatchObject({
      running: false,
      ticksCompleted: 0,
      totalReadingsGenerated: 0,
      currentSolarHour: 12,
      weather: 'sunny',
    });

    for (const path of ['/api/simulator/start', '/api/simulator/stop', '/api/simulator/tick', '/api/simulator/generate-self']) {
      const res = await request(app).post(path).set(DEMO_IDENTITY_HEADER, '10').send({});
      expect(res.status).toBe(404);
    }
  });

  it('never starts background timers when nodeEnv is test', () => {
    const { app } = createTestApp();
    const res = app.locals.simulatorService.startAutomaticFeed({ enabled: true, intervalSec: 10, maxTicks: 5 });
    expect(res.data.running).toBe(false);
  });

  it('runs automatic boot tick in non-test mode, saves unverified rows, and shuts down cleanly', async () => {
    const repository = createMockEnergyRepository({ seed: makeSimFixture() });
    const readingsService = createReadingsService(repository);
    const service = createSimulatorService({
      repository,
      readingsService,
      nodeEnv: 'development',
      clock: () => FIXED_NOW,
      logger: silentLogger,
      random: () => 0.5,
    });
    servicesToClose.push(service);

    const started = service.startAutomaticFeed({
      enabled: true,
      intervalSec: 60,
      maxTicks: 10,
      initialDelayMs: 15,
    });
    expect(started.data.running).toBe(true);

    // Wait for initial delayed auto-tick to persist readings.
    await new Promise((resolve) => setTimeout(resolve, 120));

    const st = service.getStatus().data;
    expect(st.ticksCompleted).toBe(1);
    expect(st.totalReadingsGenerated).toBe(4); // active residents #1..#4 (excludes suspended #5 & operator #10)
    // FIXED_NOW is 2026-12-26T10:00:00.000Z === 16:00 Dhaka time, so nextSolarHour is 17.
    expect(st.currentSolarHour).toBe(17);

    const stored = await repository.findReadings({ status: 'unverified', page: 1, limit: 20 });
    expect(stored.total).toBe(4);
    for (const r of stored.items) {
      expect(r.verificationStatus).toBe('unverified');
      expect(r.verifiedBy).toBeNull();
      expect(r.verifiedAt).toBeNull();
      expect(Date.parse(r.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());
    }

    const byParticipant = new Map(stored.items.map((r) => [r.participantId, r]));
    expect(byParticipant.has(5)).toBe(false);
    expect(byParticipant.has(10)).toBe(false);
    expect(byParticipant.get(3).generatedKwh).toBe(0);
    expect(byParticipant.get(4).generatedKwh).toBe(0);
    expect(byParticipant.get(4).batteryStateOfChargePct).toBeNull();

    service.shutdown();
    expect(service.getStatus().data.running).toBe(false);
    expect(service.getStatus().data.stoppedReason).toBe('server_shutdown');
  });

  it('persists collision-safe unique <= now timestamps and preserves listing capacity until verified', async () => {
    const { app } = createTestApp();
    const sim = app.locals.simulatorService;

    const beforeCap = await request(app)
      .get('/api/participants/1/listing-capacity')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(beforeCap.body.data.verifiedSurplusKwh).toBe(15);

    const t1 = await sim.runGridTick({ weather: 'sunny', solarHour: 12 });
    const t2 = await sim.runGridTick({ weather: 'overcast', solarHour: 13 });
    expect(t1.data.createdCount).toBe(4);
    expect(t2.data.createdCount).toBe(4);

    const p1r1 = t1.data.readings.find((r) => r.participantId === 1);
    const p1r2 = t2.data.readings.find((r) => r.participantId === 1);
    expect(p1r1.recordedAt).not.toBe(p1r2.recordedAt);
    expect(Date.parse(p1r1.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());
    expect(Date.parse(p1r2.recordedAt)).toBeLessThanOrEqual(FIXED_NOW.getTime());

    // Capacity stays 15 while unverified.
    expect(
      (
        await request(app)
          .get('/api/participants/1/listing-capacity')
          .set(DEMO_IDENTITY_HEADER, '1')
      ).body.data.verifiedSurplusKwh,
    ).toBe(15);

    // Operator verification unlocks the surplus.
    await request(app).patch(`/api/readings/${p1r1.id}/verify`).set(DEMO_IDENTITY_HEADER, '10');
    const afterCap = await request(app)
      .get('/api/participants/1/listing-capacity')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(afterCap.body.data.verifiedSurplusKwh).toBeCloseTo(15 + p1r1.netKwh, 3);
  });
});
