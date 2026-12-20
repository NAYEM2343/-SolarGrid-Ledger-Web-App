import { describe, expect, it } from 'vitest';
import { defaultRange, formatNumber, formatPrice, validateRange } from '../analyticsFormat.js';

describe('analyticsFormat', () => {
  it('defaultRange is an inclusive 30-day UTC window', () => {
    expect(defaultRange(30, new Date('2026-12-20T10:00:00Z'))).toEqual({ from: '2026-11-21', to: '2026-12-20' });
  });
  it('validateRange rejects reversed, missing and oversized ranges', () => {
    expect(validateRange('2026-12-05', '2026-12-01')).toMatch(/on or before/);
    expect(validateRange('', '2026-12-01')).toMatch(/both/);
    expect(validateRange('2025-01-01', '2026-12-20')).toMatch(/366/);
    expect(validateRange('2026-12-01', '2026-12-20')).toBeNull();
  });
  it('formats numbers and missing prices', () => {
    expect(formatNumber(1234.5)).toBe('1,234.50');
    expect(formatNumber(undefined)).toBe('0.00');
    expect(formatPrice(null)).toBe('–');
  });
});
