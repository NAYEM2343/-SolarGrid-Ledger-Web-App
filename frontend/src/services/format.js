import { CURRENCY_CODE } from './constants.js';

const numberFormat = (digits) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatKwh = (value) => `${numberFormat(1).format(value)} kWh`;
export const formatKg = (value) => `${numberFormat(1).format(value)} kg`;
export const formatMoney = (value) => `${CURRENCY_CODE} ${numberFormat(2).format(value)}`;
export const formatPercent = (value) => `${numberFormat(0).format(value)}%`;

export function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date);
}
