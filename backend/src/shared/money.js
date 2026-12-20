import { toMilliKwh } from './energy.js';

// Prices have at most 2 decimals; values are computed in integer cents so a
// total never drifts. The SERVER is the only place a listing value is
// calculated; clients may show a preview but never submit a total.

export function toCents(price) {
  return Math.round(price * 100);
}

export function hasAtMostTwoDecimals(value) {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

// kWh * price-per-kWh, rounded to the nearest cent.
export function valueOf(kwh, pricePerKwh) {
  return Math.round((toMilliKwh(kwh) * toCents(pricePerKwh)) / 1000) / 100;
}
