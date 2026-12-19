// kWh arithmetic done in integer milli-kWh so that sums never drift
// (for example 0.1 + 0.2 stays exactly 0.3). All API values are kWh with at
// most three decimal places.

const SCALE = 1000;

export function toMilliKwh(kwh) {
  return Math.round(kwh * SCALE);
}

export function fromMilliKwh(milliKwh) {
  return milliKwh / SCALE;
}

export function sumKwh(values) {
  return fromMilliKwh(values.reduce((total, value) => total + toMilliKwh(value), 0));
}

export function subtractKwh(minuend, subtrahend) {
  return fromMilliKwh(toMilliKwh(minuend) - toMilliKwh(subtrahend));
}

export function hasAtMostThreeDecimals(value) {
  return Math.abs(value * SCALE - Math.round(value * SCALE)) < 1e-6;
}
