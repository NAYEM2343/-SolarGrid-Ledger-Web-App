// Bangladesh origin defaults & demo assumptions.
// Values marked "demo assumption" are placeholder course-simulation parameters
// and NOT official BERC, BPDB, DESCO, DPDC, NESCO, BREB, or SREDA data.

export const BD_CURRENCY = Object.freeze({
  code: 'BDT',
  symbol: '৳',
  locale: 'en-IN',
  subunit: 'paisa',
  label: 'BDT (demo money)',
  isDemoMoney: true,
});

export const BD_TIME_ZONE = 'Asia/Dhaka';
export const BD_TIME_ZONE_LABEL = 'Dhaka time';
// Bangladesh observes permanent UTC+06:00 with no Daylight Saving Time.
export const BD_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

// Listing price limits (demo assumption: reference band in BDT/kWh).
export const DEFAULT_MIN_PRICE_PER_KWH = 4.63;
export const DEFAULT_MAX_PRICE_PER_KWH = 17.35;

// Sellable surplus rolling window (Option A — Dhaka calendar days).
export const SELLABLE_SURPLUS_WINDOW_DAYS = 7;

// Grid emission factor (demo assumption: kg CO2 avoided per eligible displaced kWh).
export const DEFAULT_CO2_FACTOR_KG_PER_KWH = 0.62;
// Kept strictly so previously issued seed certificates are never rewritten.
export const HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH = 0.45;

// Home battery physics defaults (demo assumptions, consistent units: kWh, kW, %).
export const BATTERY_DEFAULTS = Object.freeze({
  capacityKwh: 13.5, // usable storage capacity (kWh)
  minSocPct: 15, // reserve floor (%)
  maxSocPct: 95, // charge ceiling (%)
  maxChargePowerKw: 5.0, // max charging power (kW)
  maxDischargePowerKw: 5.0, // max discharging power (kW)
  chargeEfficiency: 0.95, // η_charge
  dischargeEfficiency: 0.95, // η_discharge
});

// Solar yield & seasonal atmosphere parameters (demo assumptions for Dhaka/Chattogram ~22–24°N).
export const SOLAR_ASSUMPTIONS = Object.freeze({
  targetAnnualYieldKwhPerKwp: 1200, // ~3.29 kWh / kWp / day average
  monsoonMonths: Object.freeze([6, 7, 8, 9]), // June–September
  monsoonFactor: 0.62, // demo assumption: heavy cloud/rain attenuation
  winterFogMonths: Object.freeze([12, 1]), // December–January
  winterFogStartHour: 5.0,
  winterFogEndHour: 9.5,
  winterFogFactor: 0.55, // demo assumption: morning fog attenuation
  // Peak clear-sky irradiance multiplier (kW output per kWp rated) calibrated
  // so seasonal + monsoon + winter-fog + weather averages ~1,200 kWh/kWp/year.
  peakClearSkyOutputRatio: 0.78,
  // Ambient temperature derating assumption (approx. -0.35%/°C above 25°C cell-ref proxy).
  summerMonths: Object.freeze([4, 5, 6, 7, 8, 9]),
  summerTempDeratingFactor: 0.94,
  inverterEfficiency: 0.96,
});

// Three independent localized microgrids (sample locations, no shared feeder assumed).
// kW values measure instantaneous power capacity; kWh values measure storage energy capacity.
export const BD_ZONES = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'Mirpur (Dhaka)',
    location: 'Mirpur, Dhaka (sample location)',
    capacityKw: 250, // maximum distribution power capacity (kW)
    installedSolarKw: 11.0, // sum of assigned prosumer smart meters (5.0 + 6.0 kW)
    batteryCapacityKwh: 27.0, // 2 homes × 13.5 kWh
    gridImportLimitKw: 200, // utility substation import limit (kW)
    gridExportLimitKw: 120, // utility feeder export limit (kW)
    degradedTransferRatio: 0.55, // explicit capacity ceiling during voltage sag/degradation
    distributionLossRate: 0.04, // demo assumption: 4% local feeder line loss
    supportsIslanding: true, // grid-forming inverter + battery allows local islanded operation
    gridStatus: 'online',
  }),
  Object.freeze({
    id: 2,
    name: 'Dhanmondi (Dhaka)',
    location: 'Dhanmondi, Dhaka (sample location)',
    capacityKw: 180,
    installedSolarKw: 10.0, // 6.5 + 3.5 kW
    batteryCapacityKwh: 13.5, // 1 home × 13.5 kWh
    gridImportLimitKw: 150,
    gridExportLimitKw: 90,
    degradedTransferRatio: 0.55,
    distributionLossRate: 0.04,
    supportsIslanding: true,
    gridStatus: 'online',
  }),
  Object.freeze({
    id: 3,
    name: 'Agrabad (Chattogram)',
    location: 'Agrabad, Chattogram (sample location)',
    capacityKw: 320,
    installedSolarKw: 13.5, // 8.0 + 5.5 kW
    batteryCapacityKwh: 13.5, // 1 home × 13.5 kWh
    gridImportLimitKw: 260,
    gridExportLimitKw: 160,
    degradedTransferRatio: 0.55,
    distributionLossRate: 0.05, // slightly higher coastal feeder loss assumption
    supportsIslanding: true,
    gridStatus: 'degraded',
  }),
]);

// Explicit future microgrid interconnection descriptors (config-only so CSE 384
// stays at exactly 1 participants table + 10 counted domain tables).
// ALL interconnections are DISABLED by default: Mirpur, Dhanmondi, and Agrabad
// are electrically isolated microgrids.
export const DEFAULT_INTERCONNECTIONS = Object.freeze([
  Object.freeze({
    id: 'ic_mirpur_dhanmondi',
    fromZoneId: 1,
    toZoneId: 2,
    enabled: false,
    transferCapacityKw: 25,
    lossRate: 0.06,
    reason: 'Isolated feeders by default; no active distribution tie-line modeled.',
  }),
  Object.freeze({
    id: 'ic_mirpur_agrabad',
    fromZoneId: 1,
    toZoneId: 3,
    enabled: false,
    transferCapacityKw: 0,
    lossRate: 0.12,
    reason: 'Separate regional grids (Dhaka vs Chattogram); local P2P transfer prohibited.',
  }),
  Object.freeze({
    id: 'ic_dhanmondi_agrabad',
    fromZoneId: 2,
    toZoneId: 3,
    enabled: false,
    transferCapacityKw: 0,
    lossRate: 0.12,
    reason: 'Separate regional grids (Dhaka vs Chattogram); local P2P transfer prohibited.',
  }),
]);

export const BD_SIMULATION_DISCLAIMER =
  'Peer-to-peer energy trading in this app is a course simulation, not an approved Bangladesh utility service.';
