import { describe, expect, it } from 'vitest';
import {
  credits,
  dhakaInputToUtcIso,
  formatDhakaDateTime,
  formatExpiry,
  formatHealthStatus,
  formatTaka,
  formatUtcDateTime,
  makeKey,
} from '../liveApi.js';

describe('liveApi formatting helpers', () => {
  it('formats demo money in Bangladesh taka with en-IN grouping', () => {
    expect(formatTaka(123456.78)).toBe('৳1,23,456.78');
    expect(credits(123.4)).toBe('৳123.40');
    expect(credits(0)).toBe('৳0.00');
    expect(credits(-93.66)).toBe('-৳93.66');
    expect(credits(123.4)).not.toContain('SC');
  });

  it('formats timestamps in Asia/Dhaka ("Dhaka time") and converts Dhaka input to UTC', () => {
    expect(formatDhakaDateTime('2026-12-20T14:35:10.000Z')).toBe('2026-12-20 20:35 Dhaka time');
    expect(formatDhakaDateTime('2026-12-20T19:05:00.000Z')).toBe('2026-12-21 01:05 Dhaka time');
    expect(formatUtcDateTime('2026-12-20T14:35:10.000Z')).toBe('2026-12-20 20:35 Dhaka time');
    expect(formatDhakaDateTime(null)).toBe('—');
    expect(dhakaInputToUtcIso('2026-12-20T20:35')).toBe('2026-12-20T14:35:00.000Z');
  });

  it('formats relative expiries safely', () => {
    const now = Date.parse('2026-12-20T00:00:00Z');
    expect(formatExpiry('2026-12-19T00:00:00Z', now)).toBe('Expired');
    expect(formatExpiry('2026-12-22T03:00:00Z', now)).toBe('2d 3h left');
    expect(formatExpiry('2026-12-20T05:00:00Z', now)).toBe('5h left');
  });

  it('maps health statuses and generates valid idempotency keys', () => {
    expect(formatHealthStatus({ dataSource: 'mysql' })).toEqual({ label: 'MySQL Live', tone: 'ok' });
    expect(formatHealthStatus({ dataSource: 'mock' })).toEqual({ label: 'Simulated (Mock)', tone: 'warn' });
    expect(formatHealthStatus({ dataSource: 'offline' })).toEqual({ label: 'Offline', tone: 'err' });
    expect(makeKey('p2p')).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });
});
