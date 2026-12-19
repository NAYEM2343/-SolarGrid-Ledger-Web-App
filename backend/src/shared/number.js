/** Round to 2 decimal places (kWh and credits are both displayed to 2dp). */
export function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Sum an array of numbers, treating an empty array as 0. */
export function sum(values) {
  return values.reduce((total, v) => total + v, 0);
}
