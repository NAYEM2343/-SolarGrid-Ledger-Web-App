import { describe, expect, it } from 'vitest';
import {
  BD_ZONES,
  DEFAULT_CO2_FACTOR_KG_PER_KWH,
  HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH,
} from '../src/config/bdAssumptions.js';
import { createMockEnergyRepository } from '../src/repositories/mock/mockEnergyRepository.js';
import { createMockOperationsRepository } from '../src/repositories/mock/mockOperationsRepository.js';
import { buildSeedData } from '../src/repositories/mock/seedData.js';
import { SEED_SMART_METERS, SEED_TARIFF_PLANS } from '../src/repositories/mock/seedOperations.js';
import {
  generateReadingSample,
  getSeasonalAtmosphereFactor,
  getSeasonalSunWindow,
} from '../src/simulator/telemetryModel.js';

describe('Phase 3: Bangladesh solar realism', () => {
  const fixedRng = () => 0.5;
  const onlineZone = { id: 1, gridStatus: 'online' };
  const prosumer = { id: 1, role: 'prosumer', zoneId: 1 };
  const meter5kw = { id: 1, participantId: 1, ratedCapacityKw: 5.0, meterStatus: 'active' };
  const meter8kw = { id: 7, participantId: 7, ratedCapacityKw: 8.0, meterStatus: 'active' };

  it('uses Mirpur (Dhaka), Dhanmondi (Dhaka), and Agrabad (Chattogram) marked as sample locations', () => {
    expect(BD_ZONES.map((z) => z.name)).toEqual([
      'Mirpur (Dhaka)',
      'Dhanmondi (Dhaka)',
      'Agrabad (Chattogram)',
    ]);
    for (const z of BD_ZONES) {
      expect(z.location.toLowerCase()).toContain('sample location');
    }
  });

  it('uses 0.62 kg/kWh CO2 factor for tariffs while preserving historical 0.45 on issued seed certificates', async () => {
    expect(DEFAULT_CO2_FACTOR_KG_PER_KWH).toBe(0.62);
    for (const plan of SEED_TARIFF_PLANS) {
      expect(plan.co2FactorKgPerKwh).toBe(0.62);
    }

    const seed = buildSeedData();
    const energyRepository = createMockEnergyRepository({ seed });
    const ops = createMockOperationsRepository({
      energyRepository,
      seedParticipants: seed.participants,
      seedReadings: seed.readings,
    });
    const certs = await ops.listCertificates();
    expect(certs.length).toBeGreaterThan(0);
    for (const cert of certs) {
      expect(cert.co2FactorKgPerKwh).toBe(HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH);
    }
  });

  it('produces strictly 0 kWh at night in actual Dhaka time and shifts sunrise/sunset seasonally', () => {
    // 2026-12-20T14:00:00Z = 20:00 Dhaka time (night)
    const nightEvening = generateReadingSample({
      participant: prosumer,
      zone: onlineZone,
      meter: meter5kw,
      recordedAt: '2026-12-20T14:00:00.000Z',
      intervalHours: 1,
      random: fixedRng,
    });
    expect(nightEvening.generatedKwh).toBe(0);

    // 2026-12-20T23:30:00Z = 05:30 Dhaka time (before winter sunrise ~06:36)
    const beforeWinterSunrise = generateReadingSample({
      participant: prosumer,
      zone: onlineZone,
      meter: meter5kw,
      recordedAt: '2026-12-20T23:30:00.000Z',
      intervalHours: 1,
      random: fixedRng,
    });
    expect(beforeWinterSunrise.generatedKwh).toBe(0);

    const summer = getSeasonalSunWindow(172); // June solstice
    const winter = getSeasonalSunWindow(355); // Dec solstice
    expect(summer.sunriseHour).toBeLessThan(winter.sunriseHour);
    expect(summer.sunsetHour).toBeGreaterThan(winter.sunsetHour);
  });

  it('applies monsoon (Jun-Sep) and winter morning fog (Dec-Jan) attenuation', () => {
    expect(getSeasonalAtmosphereFactor({ month: 7, decimalHour: 12 })).toBeLessThan(1);
    expect(getSeasonalAtmosphereFactor({ month: 3, decimalHour: 12 })).toBe(1);
    expect(getSeasonalAtmosphereFactor({ month: 1, decimalHour: 7.5 })).toBeLessThan(
      getSeasonalAtmosphereFactor({ month: 1, decimalHour: 12 }),
    );
  });

  it('uses ratedCapacityKw and never exceeds capacity × intervalHours (even on 30s ticks)', () => {
    const intervalHours = 30 / 3600; // 30-second tick
    const sample5 = generateReadingSample({
      participant: prosumer,
      zone: onlineZone,
      meter: meter5kw,
      recordedAt: '2026-03-21T06:00:00.000Z', // 12:00 Dhaka time
      intervalHours,
      weather: 'sunny',
      random: () => 1.0,
    });
    const sample8 = generateReadingSample({
      participant: { id: 7, role: 'prosumer', zoneId: 1 },
      zone: onlineZone,
      meter: meter8kw,
      recordedAt: '2026-03-21T06:00:00.000Z',
      intervalHours,
      weather: 'sunny',
      random: () => 1.0,
    });

    expect(sample5.generatedKwh).toBeLessThanOrEqual(5.0 * intervalHours + 1e-3);
    expect(sample8.generatedKwh).toBeLessThanOrEqual(8.0 * intervalHours + 1e-3);
    expect(sample8.generatedKwh).toBeGreaterThan(sample5.generatedKwh);
  });

  it('keeps seed daily prosumer generation realistic (~1,200 kWh/kWp/year average)', () => {
    const seed = buildSeedData();
    const meterByPid = new Map(SEED_SMART_METERS.map((m) => [m.participantId, m]));
    for (const p of seed.participants.filter((x) => x.role === 'prosumer')) {
      const ratedKw = meterByPid.get(p.id).ratedCapacityKw;
      const rows = seed.readings.filter((r) => r.participantId === p.id);
      const totalGen = rows.reduce((s, r) => s + r.generatedKwh, 0);
      const yieldPerKwpPerDay = totalGen / rows.length / ratedKw;
      // 1,200 kWh/kWp/yr ≈ 3.29 kWh/kWp/day; allow weather variance across 28 days.
      expect(yieldPerKwpPerDay).toBeGreaterThan(2.5);
      expect(yieldPerKwpPerDay).toBeLessThan(4.2);
      for (const r of rows) {
        expect(r.generatedKwh).toBeLessThanOrEqual(ratedKw * 24);
      }
    }
  });

  it('enforces Option A: rolling 7-day Dhaka window for sellable surplus', async () => {
    const seed = {
      zones: [{ id: 1, name: 'Mirpur (Dhaka)', location: 'Mirpur, Dhaka (sample location)', capacityKw: 250, gridStatus: 'online' }],
      participants: [{ id: 1, name: 'Amina Rahman', role: 'prosumer', zoneId: 1, walletBalance: 400, isActive: true }],
      readings: [
        // 2026-12-12 23:59:59 Dhaka time -> OUTSIDE 7-day window ending 2026-12-19
        { id: 1, participantId: 1, recordedAt: '2026-12-12T17:59:59.999Z', generatedKwh: 50, consumedKwh: 5, verificationStatus: 'verified' },
        // 2026-12-13 00:00:00 Dhaka time -> INSIDE 7-day window ending 2026-12-19
        { id: 2, participantId: 1, recordedAt: '2026-12-12T18:00:00.000Z', generatedKwh: 15, consumedKwh: 5, verificationStatus: 'verified' },
      ],
    };
    const { createMockMarketplaceRepository } = await import('../src/repositories/mock/mockMarketplaceRepository.js');
    const energy = createMockEnergyRepository({ seed });
    const market = createMockMarketplaceRepository({ energyRepository: energy, seedListings: [] });
    const cap = await market.getListingCapacity(1, { now: new Date('2026-12-19T12:00:00.000Z') });
    expect(cap.windowDays).toBe(7);
    expect(cap.verifiedSurplusKwh).toBe(10); // excludes the 45 kWh surplus from outside the 7-day window
    expect(cap.availableKwh).toBe(10);
  });
});
