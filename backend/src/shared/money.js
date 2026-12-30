import { BD_CURRENCY } from '../config/bdAssumptions.js';
import { toMilliKwh } from './energy.js';

// Prices have at most 2 decimals; values are computed in integer paisa (1 BDT = 100 paisa)
// so a total never drifts. The SERVER is the only place a listing value is
// calculated; clients may show a preview but never submit a total.

const TAKA_NUMBER_FORMAT = new Intl.NumberFormat(BD_CURRENCY.locale, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function toPaisa(price) {
  return Math.round(price * 100);
}

// Legacy alias kept so existing repository/service imports continue working.
export const toCents = toPaisa;

export function hasAtMostTwoDecimals(value) {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

// kWh * price-per-kWh, rounded to the nearest paisa.
export function valueOf(kwh, pricePerKwh) {
  return Math.round((toMilliKwh(kwh) * toPaisa(pricePerKwh)) / 1000) / 100;
}

// Shared Bangladesh taka formatter: 123456.78 -> "৳1,23,456.78", -93.66 -> "-৳93.66".
export function formatTaka(amount) {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${BD_CURRENCY.symbol}${TAKA_NUMBER_FORMAT.format(Math.abs(safe))}`;
}
