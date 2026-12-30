import { describe, expect, it } from 'vitest';
import {
  BD_CURRENCY,
  BD_TIME_ZONE,
  DEFAULT_MAX_PRICE_PER_KWH,
  DEFAULT_MIN_PRICE_PER_KWH,
} from '../src/config/bdAssumptions.js';
import { formatIsoDate, parseIsoDate } from '../src/modules/analytics/reporting/reporting.dates.js';
import { buildSeedListings } from '../src/repositories/mock/seedListings.js';
import { SEED_TARIFF_PLANS } from '../src/repositories/mock/seedOperations.js';
import { formatTaka, toPaisa, valueOf } from '../src/shared/money.js';

describe('Phase 2: Bangladesh money (taka) & Dhaka time', () => {
  it('formats taka with ৳ prefix and en-IN grouping', () => {
    expect(BD_CURRENCY.code).toBe('BDT');
    expect(BD_CURRENCY.symbol).toBe('৳');
    expect(formatTaka(123456.78)).toBe('৳1,23,456.78');
    expect(formatTaka(0)).toBe('৳0.00');
    expect(formatTaka(-93.66)).toBe('-৳93.66');
    expect(formatTaka(1000)).toBe('৳1,000.00');
    expect(formatTaka(1234567.5)).toBe('৳12,34,567.50');
  });

  it('keeps integer-paisa arithmetic without floating-point drift', () => {
    expect(toPaisa(19.99)).toBe(1999);
    expect(valueOf(10.125, 9.25)).toBe(93.66);
    expect(valueOf(4.875, 9.25)).toBe(45.09);
    expect(valueOf(12, 7.2)).toBe(86.4);
  });

  it('keeps seed tariff plans and seed listings inside ৳4.63–৳17.35/kWh', () => {
    expect(DEFAULT_MIN_PRICE_PER_KWH).toBe(4.63);
    expect(DEFAULT_MAX_PRICE_PER_KWH).toBe(17.35);

    for (const plan of SEED_TARIFF_PLANS) {
      expect(plan.minPricePerKwh).toBe(4.63);
      expect(plan.maxPricePerKwh).toBe(17.35);
    }

    for (const listing of buildSeedListings()) {
      expect(listing.pricePerKwh).toBeGreaterThanOrEqual(DEFAULT_MIN_PRICE_PER_KWH);
      expect(listing.pricePerKwh).toBeLessThanOrEqual(DEFAULT_MAX_PRICE_PER_KWH);
    }
  });

  it('parses and formats calendar dates in Asia/Dhaka (UTC+06:00)', () => {
    expect(BD_TIME_ZONE).toBe('Asia/Dhaka');
    // 2026-12-02 00:00:00 Dhaka time === 2026-12-01T18:00:00.000Z
    const ms = parseIsoDate('2026-12-02');
    expect(new Date(ms).toISOString()).toBe('2026-12-01T18:00:00.000Z');
    expect(formatIsoDate(Date.parse('2026-12-01T17:59:59.999Z'))).toBe('2026-12-01');
    expect(formatIsoDate(Date.parse('2026-12-01T18:00:00.000Z'))).toBe('2026-12-02');
  });
});
