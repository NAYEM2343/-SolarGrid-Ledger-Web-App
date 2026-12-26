import { MAX_KWH_PER_READING } from '../shared/constants.js';
import { AppError } from '../shared/errors.js';

export const WEATHER_OPTIONS = Object.freeze(['sunny', 'partly_cloudy', 'overcast']);

export const WEATHER_FACTORS = Object.freeze({
  sunny: 1.0,
  partly_cloudy: 0.68,
  overcast: 0.32,
});

export const GRID_STATUS_FACTORS = Object.freeze({
  online: 1.0,
  degraded: 0.55,
  offline: 0.0,
});

const MIN_BATTERY_SOC = 15;
const MAX_BATTERY_SOC = 99;

function round3(value) {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value) {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHour(rawHour) {
  const hour = Number(rawHour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return 12;
  return hour;
}

function solarIrradianceFactor(solarHour) {
  // Night hours produce strictly zero solar output.
  if (solarHour <= 5 || solarHour >= 19) return 0;
  // Smooth sine bell curve across daylight (06:00–18:00), peaking near 12:00.
  const angle = ((solarHour - 5.5) / 13) * Math.PI;
  return Math.max(0, Math.sin(angle));
}

function householdLoadKwh({ participantId, solarHour, random }) {
  const baseLoad = 0.65 + ((participantId * 13) % 7) * 0.06;
  let timeOfDayAddon = 0.05;

  if (solarHour >= 7 && solarHour <= 9) {
    // Morning appliance & kitchen demand peak.
    timeOfDayAddon = 0.75 + 0.35 * (1 - Math.abs(solarHour - 8) / 1.5);
  } else if (solarHour >= 18 && solarHour <= 22) {
    // Evening lighting, cooling & cooking peak.
    timeOfDayAddon = 1.05 + 0.45 * (1 - Math.abs(solarHour - 20) / 2.5);
  } else if (solarHour >= 10 && solarHour <= 17) {
    timeOfDayAddon = 0.25 + ((solarHour + participantId) % 3) * 0.12;
  }

  const jitter = 0.9 + random() * 0.2;
  return round3(clamp((baseLoad + timeOfDayAddon) * jitter, 0.35, MAX_KWH_PER_READING));
}

function nextBatterySoc({ participantId, previousBatterySoc, netKwh, random }) {
  const fallbackSoc = 48 + ((participantId * 17) % 30);
  const prev =
    typeof previousBatterySoc === 'number' && Number.isFinite(previousBatterySoc)
      ? clamp(previousBatterySoc, MIN_BATTERY_SOC, MAX_BATTERY_SOC)
      : fallbackSoc;

  // Approximate 13.5 kWh home battery adjusted gently per simulated tick (~3.8% per net kWh).
  const ripple = (random() - 0.5) * 0.8;
  const deltaPct = netKwh * 3.8 + ripple;
  return round2(clamp(prev + deltaPct, MIN_BATTERY_SOC, MAX_BATTERY_SOC));
}

/**
 * Pure physics-inspired generator for a single simulated smart-meter reading.
 *
 * Strictly enforces:
 * - Operators never produce meter readings (403 OPERATOR_NO_METER).
 * - Consumers always generate exactly 0.000 kWh and report null battery SoC.
 * - Night hours (0..5, 19..23) and offline zones generate exactly 0.000 kWh.
 * - Degraded zones output 55% of nominal generation; weather scales irradiance.
 * - Precision obeys DB constraints (kWh 3dp within 0..10000, battery SoC 2dp within 0..100).
 */
export function generateReadingSample({
  participant,
  zone,
  meter = null,
  solarHour = 12,
  weather = 'sunny',
  previousBatterySoc = null,
  random = Math.random,
} = {}) {
  if (!participant || (participant.role !== 'prosumer' && participant.role !== 'consumer')) {
    throw new AppError(
      403,
      'OPERATOR_NO_METER',
      'Operators do not own smart meters; readings can only be generated for prosumers or consumers.',
    );
  }

  const participantId = Math.max(1, Number(participant.id) || 1);
  const hour = normalizeHour(solarHour);
  const normalizedWeather = WEATHER_FACTORS[weather] !== undefined ? weather : 'sunny';
  const weatherFactor = WEATHER_FACTORS[normalizedWeather];
  const gridStatus = GRID_STATUS_FACTORS[zone?.gridStatus] !== undefined ? zone.gridStatus : 'online';
  const gridFactor = GRID_STATUS_FACTORS[gridStatus];
  const meterStatus = meter?.meterStatus ?? 'active';
  const meterFactor = meterStatus === 'maintenance' || meterStatus === 'faulty' ? 0 : 1;

  const consumedKwh = householdLoadKwh({ participantId, solarHour: hour, random });

  let generatedKwh = 0;
  let batteryStateOfChargePct = null;

  if (participant.role === 'prosumer') {
    const irradiance = solarIrradianceFactor(hour);
    if (irradiance > 0 && gridFactor > 0 && meterFactor > 0) {
      // Deterministic rooftop array capacity per home (~4.0–6.7 kWh peak per slot).
      const rooftopPeakKwh = 4.0 + ((participantId * 19) % 28) / 10;
      const jitter = 0.94 + random() * 0.12;
      generatedKwh = round3(
        clamp(rooftopPeakKwh * irradiance * weatherFactor * gridFactor * meterFactor * jitter, 0, MAX_KWH_PER_READING),
      );
    } else {
      generatedKwh = 0;
    }

    const netKwh = generatedKwh - consumedKwh;
    batteryStateOfChargePct = nextBatterySoc({
      participantId,
      previousBatterySoc,
      netKwh,
      random,
    });
  }

  return {
    generatedKwh,
    consumedKwh,
    batteryStateOfChargePct,
    solarHour: hour,
    weather: normalizedWeather,
    gridStatus,
    meterStatus,
  };
}
