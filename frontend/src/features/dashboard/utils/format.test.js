import { describe, expect, it } from 'vitest';
import {
  describePeriod,
  describeSurplus,
  formatCount,
  formatDate,
  formatDateTimeUtc,
  formatKwh,
  formatSignedKwh,
} from './format.js';

describe('formatKwh', () => {
  it('groups thousands and keeps at least two decimals', () => {
    expect(formatKwh(1234.5)).toBe('1,234.50');
    expect(formatKwh(0.1)).toBe('0.10');
    expect(formatKwh(0)).toBe('0.00');
  });

  it('keeps up to three decimals', () => {
    expect(formatKwh(1234.567)).toBe('1,234.567');
  });

  it('never shows negative zero', () => {
    expect(formatKwh(-0)).toBe('0.00');
  });
});

describe('formatSignedKwh', () => {
  it('shows an explicit direction', () => {
    expect(formatSignedKwh(221.56)).toBe('+221.56');
    expect(formatSignedKwh(-437.09)).toBe('−437.09');
    expect(formatSignedKwh(0)).toBe('0.00');
  });
});

describe('formatCount', () => {
  it('formats whole numbers', () => {
    expect(formatCount(252)).toBe('252');
    expect(formatCount(12345)).toBe('12,345');
  });
});

describe('date formatting', () => {
  it('formats API timestamps in UTC', () => {
    expect(formatDate('2026-12-18T18:00:00.000Z')).toBe('2026-12-18');
    expect(formatDateTimeUtc('2026-12-18T18:00:00.000Z')).toBe('2026-12-18 18:00 UTC');
  });
});

describe('describePeriod', () => {
  const bounds = {
    firstReadingAt: '2026-11-21T18:00:00.000Z',
    lastReadingAt: '2026-12-18T18:00:00.000Z',
  };

  it('describes a closed range', () => {
    expect(describePeriod({ from: '2026-12-01', to: '2026-12-07', ...bounds })).toBe(
      '2026-12-01 to 2026-12-07 (UTC days)',
    );
  });

  it('describes open-ended ranges', () => {
    expect(describePeriod({ from: '2026-12-01', to: null, ...bounds })).toBe(
      '2026-12-01 onwards (UTC days)',
    );
    expect(describePeriod({ from: null, to: '2026-12-07', ...bounds })).toBe(
      'up to 2026-12-07 (UTC days)',
    );
  });

  it('uses the first and last reading when unfiltered', () => {
    expect(describePeriod({ from: null, to: null, ...bounds })).toBe(
      'all available readings, 2026-11-21 to 2026-12-18 (UTC days)',
    );
  });

  it('copes with no readings at all', () => {
    expect(
      describePeriod({ from: null, to: null, firstReadingAt: null, lastReadingAt: null }),
    ).toBe('all available readings');
  });
});

describe('describeSurplus', () => {
  it('names surplus, deficit and balance in words', () => {
    expect(describeSurplus(5)).toMatchObject({ tone: 'positive' });
    expect(describeSurplus(5).hint).toMatch(/^Surplus/);
    expect(describeSurplus(-5)).toMatchObject({ tone: 'negative' });
    expect(describeSurplus(-5).hint).toMatch(/^Deficit/);
    expect(describeSurplus(0).hint).toMatch(/^Balanced/);
  });
});
