import {
  BATTERY_DEFAULTS,
  BD_UTC_OFFSET_MS,
  SOLAR_ASSUMPTIONS,
} from '../config/bdAssumptions.js';
import { stepBatterySoc } from '../microgrid/microgridEngine.js';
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

const DEFAULT_FALLBACK_CAPACITY_KW = 5.0;

// Truncate DOWN to 3 decimal places so rounded energy can NEVER exceed physical capacity * intervalHours.
function floor3(value) {
  const floored = Math.floor((Number(value) || 0) * 1000 + 1e-9) / 1000;
  return Object.is(floored, -0) ? 0 : Math.max(0, floored);
}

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

/** Converts a UTC timestamp (or Date/ms) into calendar & clock parts in Asia/Dhaka (UTC+06:00). */
export function getDhakaTimeParts(recordedAt) {
  const ms = recordedAt instanceof Date ? recordedAt.getTime() : Date.parse(String(recordedAt));
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + BD_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1; // 1..12
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const startOfYear = Date.UTC(year, 0, 0);
  const dayOfYear = Math.floor((shifted.getTime() - startOfYear) / 86_400_000);
  const decimalHour = hour + minute / 60 + second / 3600;
  return { year, month, day, dayOfYear, hour, minute, second, decimalHour };
}

/**
 * Seasonal sunrise and sunset hours in Asia/Dhaka (approximate 23.8°N latitude, demo assumption).
 * - June 21 (DOY ~172): sunrise ~05:14, sunset ~18:46
 * - Dec 21  (DOY ~355): sunrise ~06:46, sunset ~17:14
 */
export function getSeasonalSunWindow(dayOfYear = 172) {
  const phase = ((dayOfYear - 172) / 365) * 2 * Math.PI;
  const seasonal = Math.cos(phase); // +1 at summer solstice, -1 at winter solstice
  const halfDayHours = 6.0 + 0.77 * seasonal;
  const solarNoon = 12.0;
  return {
    sunriseHour: round2(solarNoon - halfDayHours),
    sunsetHour: round2(solarNoon + halfDayHours),
  };
}

/** Returns seasonal atmospheric & thermal factor for Bangladesh (monsoon, winter fog, summer heat derating). */
export function getSeasonalAtmosphereFactor({ month, decimalHour }) {
  let factor = 1.0;
  if (SOLAR_ASSUMPTIONS.monsoonMonths.includes(month)) {
    factor *= SOLAR_ASSUMPTIONS.monsoonFactor;
  }
  if (
    SOLAR_ASSUMPTIONS.winterFogMonths.includes(month) &&
    decimalHour >= SOLAR_ASSUMPTIONS.winterFogStartHour &&
    decimalHour <= SOLAR_ASSUMPTIONS.winterFogEndHour
  ) {
    factor *= SOLAR_ASSUMPTIONS.winterFogFactor;
  }
  if (SOLAR_ASSUMPTIONS.summerMonths.includes(month)) {
    factor *= SOLAR_ASSUMPTIONS.summerTempDeratingFactor;
  }
  return factor;
}

export function solarIrradianceFactor(decimalHour, dayOfYear = 80) {
  const { sunriseHour, sunsetHour } = getSeasonalSunWindow(dayOfYear);
  if (decimalHour <= sunriseHour || decimalHour >= sunsetHour) return 0;
  const angle = ((decimalHour - sunriseHour) / (sunsetHour - sunriseHour)) * Math.PI;
  return Math.max(0, Math.sin(angle));
}

function householdLoadKwh({ participantId, solarHour, intervalHours, random }) {
  const baseLoadKw = 0.65 + ((participantId * 13) % 7) * 0.06;
  let timeOfDayAddonKw = 0.05;

  if (solarHour >= 7 && solarHour <= 9) {
    timeOfDayAddonKw = 0.75 + 0.35 * (1 - Math.abs(solarHour - 8) / 1.5);
  } else if (solarHour >= 18 && solarHour <= 22) {
    timeOfDayAddonKw = 1.05 + 0.45 * (1 - Math.abs(solarHour - 20) / 2.5);
  } else if (solarHour >= 10 && solarHour <= 17) {
    timeOfDayAddonKw = 0.25 + ((solarHour + participantId) % 3) * 0.12;
  }

  const jitter = 0.9 + random() * 0.2;
  const rawKwh = (baseLoadKw + timeOfDayAddonKw) * intervalHours * jitter;
  return round3(clamp(rawKwh, 0, MAX_KWH_PER_READING));
}

/**
 * Pure physics-inspired generator for a single simulated smart-meter reading (Bangladesh profile).
 *
 * Strictly enforces:
 * - Operators never produce meter readings (403 OPERATOR_NO_METER).
 * - Consumers always generate exactly 0.000 kWh and report null battery SoC.
 * - Uses actual Asia/Dhaka time (seasonal sunrise/sunset, strictly 0 at night).
 * - Applies monsoon (Jun–Sep), winter fog (Dec–Jan mornings), summer temp derating & inverter efficiency.
 * - Respects grid-following vs islanded-capable operation during offline events.
 * - Hard-capped via floor3 so generatedKwh NEVER exceeds ratedCapacityKw * intervalHours.
 * - Battery SOC uses exact energy balance: SOC_next = SOC + ((η_c * E_ch - E_dis / η_d) / C) * 100.
 */
export function generateReadingSample({
  participant,
  zone,
  meter = null,
  recordedAt = null,
  solarHour = null,
  intervalHours = 1,
  weather = 'sunny',
  previousBatterySoc = null,
  battery = BATTERY_DEFAULTS,
  supportsIslanding = false,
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
  const dhaka = recordedAt ? getDhakaTimeParts(recordedAt) : null;
  const hour = dhaka ? dhaka.hour : normalizeHour(solarHour ?? 12);
  const decimalHour = dhaka ? dhaka.decimalHour : hour;
  const month = dhaka ? dhaka.month : 3;
  const dayOfYear = dhaka ? dhaka.dayOfYear : 80;
  const rawDt = Number(intervalHours);
  const safeIntervalHours = Number.isFinite(rawDt) && rawDt >= 0 ? clamp(rawDt, 0, 24) : 1;

  const normalizedWeather = WEATHER_FACTORS[weather] !== undefined ? weather : 'sunny';
  const weatherFactor = WEATHER_FACTORS[normalizedWeather];
  const gridStatus = GRID_STATUS_FACTORS[zone?.gridStatus] !== undefined ? zone.gridStatus : 'online';
  // Grid-following inverters drop to 0 when main grid is offline; islanded inverters keep serving local load.
  const gridFactor =
    gridStatus === 'offline'
      ? supportsIslanding || zone?.supportsIslanding === true
        ? 1.0
        : 0.0
      : GRID_STATUS_FACTORS[gridStatus];
  const meterStatus = meter?.meterStatus ?? 'active';
  const meterFactor = meterStatus === 'maintenance' || meterStatus === 'faulty' ? 0 : 1;

  const consumedKwh =
    safeIntervalHours === 0
      ? 0
      : householdLoadKwh({
          participantId,
          solarHour: hour,
          intervalHours: safeIntervalHours,
          random,
        });

  let generatedKwh = 0;
  let batteryStateOfChargePct = null;
  let batteryStep = null;

  if (participant.role === 'prosumer') {
    const ratedKw =
      meter && meter.ratedCapacityKw !== undefined && meter.ratedCapacityKw !== null
        ? Math.max(0, Number(meter.ratedCapacityKw) || 0)
        : DEFAULT_FALLBACK_CAPACITY_KW;
    const maxPossibleKwh = ratedKw * safeIntervalHours;
    const irradiance = solarIrradianceFactor(decimalHour, dayOfYear);

    if (ratedKw > 0 && safeIntervalHours > 0 && irradiance > 0 && gridFactor > 0 && meterFactor > 0) {
      const atmosphereFactor = getSeasonalAtmosphereFactor({ month, decimalHour });
      const jitter = 0.94 + random() * 0.12;
      const simulated =
        ratedKw *
        safeIntervalHours *
        SOLAR_ASSUMPTIONS.peakClearSkyOutputRatio *
        SOLAR_ASSUMPTIONS.inverterEfficiency *
        irradiance *
        atmosphereFactor *
        weatherFactor *
        gridFactor *
        meterFactor *
        jitter;
      generatedKwh = floor3(clamp(Math.min(simulated, maxPossibleKwh), 0, MAX_KWH_PER_READING));
    } else {
      generatedKwh = 0;
    }

    const fallbackSoc = 48 + ((participantId * 17) % 30);
    const currentSoc =
      typeof previousBatterySoc === 'number' && Number.isFinite(previousBatterySoc)
        ? previousBatterySoc
        : fallbackSoc;
    const netKwh = generatedKwh - consumedKwh;

    batteryStep = stepBatterySoc({
      currentSocPct: currentSoc,
      desiredChargeKwh: netKwh > 0 ? netKwh : 0,
      desiredDischargeKwh: netKwh < 0 ? -netKwh : 0,
      intervalHours: safeIntervalHours,
      battery,
    });
    batteryStateOfChargePct = batteryStep.socEndPct;
  }

  return {
    generatedKwh,
    consumedKwh,
    batteryStateOfChargePct,
    batteryStep,
    solarHour: hour,
    intervalHours: safeIntervalHours,
    weather: normalizedWeather,
    gridStatus,
    meterStatus,
  };
}
