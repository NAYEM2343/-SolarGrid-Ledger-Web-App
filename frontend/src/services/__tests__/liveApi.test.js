import { describe, expect, it } from 'vitest';
import { credits, formatExpiry, formatHealthStatus, formatUtcDateTime, makeKey } from '../liveApi.js';

describe('liveApi formatting helpers', () => {
  it('formats demo credits with SC unit (not BDT symbol)', () => {
    expect(credits(123.4)).toBe('123.40 SC');
    expect(credits(0)).toBe('0.00 SC');
    expect(credits(123.4)).not.toContain('৳');
  });

  it('formats UTC dates and relative expiries safely', () => {
    expect(formatUtcDateTime('2026-12-20T14:35:10.000Z')).toBe('2026-12-20 14:35 UTC');
    expect(formatUtcDateTime(null)).toBe('—');
    const now = Date.parse('2026-12-20T00:00:00Z');
    expect(formatExpiry('2026-12-19T00:00:00Z', now)).toBe('Expired');
    expect(formatExpiry('2026-12-22T03:00:00Z', now)).toBe('2d 3h left');
    expect(formatExpiry('2026-12-20T05:00:00Z', now)).toBe('5h left');
  });

  it('maps health statuses and generates valid idempotency keys', () => {
    expect(formatHealthStatus({ dataSource: 'mysql' })).toEqual({ label: 'MySQL Live', tone: 'ok' });
    expect(formatHealthStatus({ dataSource: 'mock' })).toEqual({ label: 'Mock API', tone: 'warn' });
    expect(formatHealthStatus({ dataSource: 'offline' })).toEqual({ label: 'Offline', tone: 'err' });
    expect(makeKey('p2p')).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });
});
