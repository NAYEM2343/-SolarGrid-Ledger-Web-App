// Bangladesh origin defaults & demo assumptions.
// Values marked "demo assumption" are placeholder course-simulation parameters
// and not official BERC / utility tariffs or measurements.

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

// Sellable surplus rule (Option A): only verified surplus from the last 7 Dhaka calendar days.
export const SELLABLE_SURPLUS_WINDOW_DAYS = 7;

// Grid emission factor (demo assumption: Bangladesh grid kg CO2 per kWh).
export const DEFAULT_CO2_FACTOR_KG_PER_KWH = 0.62;
// Kept strictly so previously issued seed certificates are never rewritten.
export const HISTORICAL_CERT_CO2_FACTOR_KG_PER_KWH = 0.45;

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
});

export const BD_ZONES = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'Mirpur (Dhaka)',
    location: 'Mirpur, Dhaka (sample location)',
    capacityKw: 250,
    gridStatus: 'online',
  }),
  Object.freeze({
    id: 2,
    name: 'Dhanmondi (Dhaka)',
    location: 'Dhanmondi, Dhaka (sample location)',
    capacityKw: 180,
    gridStatus: 'online',
  }),
  Object.freeze({
    id: 3,
    name: 'Agrabad (Chattogram)',
    location: 'Agrabad, Chattogram (sample location)',
    capacityKw: 320,
    gridStatus: 'degraded',
  }),
]);

export const BD_SIMULATION_DISCLAIMER =
  'Peer-to-peer energy trading in this app is a course simulation, not an approved Bangladesh utility service.';
