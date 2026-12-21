import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { H, makeMarketApp } from './marketHelpers.js';

const { app } = makeMarketApp();
const list = (query = '', headers = {}) => request(app).get(`/api/listings${query}`).set(headers);
const ids = (res) => res.body.data.map((listing) => listing.id);

describe('GET /api/listings - browsing', () => {
  it('lists every listing, newest first, in the documented envelope', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([4, 3, 2, 1, 7, 6, 5]);
    expect(res.body).toEqual({
      success: true,
      data: expect.any(Array),
      meta: {
        page: 1,
        limit: 20,
        total: 7,
        totalPages: 1,
        sort: 'newest',
        filters: {
          zoneId: null, sellerId: null, status: null, minKwh: null, maxKwh: null,
          minPrice: null, maxPrice: null, q: null,
        },
        unit: 'kWh',
        currency: 'credits',
        actingAs: null,
        dataSource: 'mock',
        isDemoData: true,
      },
    });
  });

  it('shows seller, zone, available kWh, price, value and status for each listing', async () => {
    const res = await list('?sellerId=1&status=open&sort=price_desc');
    expect(res.body.data[0]).toEqual({
      id: 2,
      seller: { id: 1, name: 'P One', role: 'prosumer' },
      zone: { id: 1, name: 'Alpha' },
      quantityKwh: 4,
      remainingKwh: 1,
      soldKwh: 3,
      pricePerKwh: 9.25,
      remainingValue: 9.25,
      status: 'open',
      storedStatus: 'open',
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
      expiresAt: '2026-12-22T00:00:00.000Z',
      actions: { canEdit: false, canCancel: false },
    });
  });

  it('computes the remaining value on the server, in whole cents', async () => {
    const res = await list('?sellerId=3&status=open');
    expect(res.body.data[0]).toMatchObject({ remainingKwh: 6, pricePerKwh: 7.75, remainingValue: 46.5 });
  });
});

describe('GET /api/listings - status and effective expiry', () => {
  it.each([
    ['open', [4, 3, 2, 1]],
    ['filled', [5]],
    ['cancelled', [6]],
    ['expired', [7]],
  ])('filters by status=%s', async (status, expected) => {
    expect(ids(await list(`?status=${status}`))).toEqual(expected);
  });

  it('reports a lapsed open listing as expired without any background job', async () => {
    const res = await list('?status=expired');
    expect(res.body.data[0]).toMatchObject({ id: 7, status: 'expired' });
  });
});

describe('GET /api/listings - filters', () => {
  it('filters by zone', async () => {
    expect(ids(await list('?zoneId=2'))).toEqual([4]);
    expect(ids(await list('?zoneId=1'))).toEqual([3, 2, 1, 7, 6, 5]);
    expect(ids(await list('?zoneId=3'))).toEqual([]);
  });

  it('filters by seller', async () => {
    expect(ids(await list('?sellerId=3'))).toEqual([3, 6]);
  });

  it('searches seller names, ignoring case and surrounding spaces', async () => {
    expect(ids(await list('?q=%20p%20THREE%20'))).toEqual([3, 6]);
    expect(ids(await list('?q=zzz'))).toEqual([]);
  });

  it('filters by available quantity range (remaining kWh, inclusive)', async () => {
    expect(ids(await list('?minKwh=3'))).toEqual([4, 3, 1, 6]);
    expect(ids(await list('?maxKwh=1'))).toEqual([2, 7, 5]);
    expect(ids(await list('?minKwh=3&maxKwh=5'))).toEqual([4, 1, 6]);
  });

  it('filters by price range (inclusive)', async () => {
    expect(ids(await list('?minPrice=7&maxPrice=8'))).toEqual([3, 6, 5]);
  });

  it('combines filters', async () => {
    expect(ids(await list('?status=open&maxPrice=8&sort=price_asc'))).toEqual([4, 3]);
    expect(ids(await list('?zoneId=1&status=open&minKwh=2'))).toEqual([3, 1]);
  });

  it('echoes applied filters in meta', async () => {
    const res = await list('?zoneId=1&status=open&minKwh=2&maxKwh=9&minPrice=1&maxPrice=9.5&q=one&sort=price_asc');
    expect(res.body.meta.filters).toEqual({
      zoneId: 1, sellerId: null, status: 'open', minKwh: 2, maxKwh: 9, minPrice: 1, maxPrice: 9.5, q: 'one',
    });
    expect(res.body.meta.sort).toBe('price_asc');
  });

  it('returns an empty list, not an error, when nothing matches', async () => {
    const res = await list('?status=open&minPrice=100');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toMatchObject({ total: 0, totalPages: 0 });
  });
});

describe('GET /api/listings - sorting', () => {
  it.each([
    ['newest', [4, 3, 2, 1, 7, 6, 5]],
    ['price_asc', [4, 5, 3, 6, 1, 7, 2]],
    ['price_desc', [2, 7, 1, 6, 3, 5, 4]],
    ['quantity_asc', [5, 2, 7, 4, 6, 1, 3]],
    ['quantity_desc', [3, 1, 4, 6, 2, 7, 5]],
    ['expiry_soonest', [7, 5, 6, 2, 1, 4, 3]],
  ])('sorts by %s', async (sort, expected) => {
    expect(ids(await list(`?sort=${sort}`))).toEqual(expected);
  });
});

describe('GET /api/listings - pagination', () => {
  it('pages through results and reports totals', async () => {
    const page2 = await list('?limit=3&page=2');
    expect(ids(page2)).toEqual([1, 7, 6]);
    expect(page2.body.meta).toMatchObject({ page: 2, limit: 3, total: 7, totalPages: 3 });
    expect(ids(await list('?limit=3&page=3'))).toEqual([5]);
  });

  it('returns an empty page beyond the last one', async () => {
    const res = await list('?limit=3&page=9');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(7);
  });
});

describe('GET /api/listings - invalid query parameters', () => {
  const invalid = [
    ['unknown parameter', '?colour=red', 'colour'],
    ['non-numeric zoneId', '?zoneId=abc', 'zoneId'],
    ['zero sellerId', '?sellerId=0', 'sellerId'],
    ['unknown status', '?status=sold', 'status'],
    ['negative minKwh', '?minKwh=-1', 'minKwh'],
    ['text minKwh', '?minKwh=lots', 'minKwh'],
    ['minKwh above the maximum', '?minKwh=100001', 'minKwh'],
    ['too many kWh decimals', '?maxKwh=1.2345', 'maxKwh'],
    ['negative minPrice', '?minPrice=-0.5', 'minPrice'],
    ['too many price decimals', '?maxPrice=1.234', 'maxPrice'],
    ['price above the maximum', '?maxPrice=1001', 'maxPrice'],
    ['unknown sort', '?sort=cheapest', 'sort'],
    ['zero page', '?page=0', 'page'],
    ['limit above the maximum', '?limit=101', 'limit'],
    ['repeated parameter', '?zoneId=1&zoneId=2', 'zoneId'],
    ['search text that is too long', `?q=${'a'.repeat(101)}`, 'q'],
    ['empty status', '?status=', 'status'],
  ];

  it.each(invalid)('rejects %s', async (_label, query, field) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted fields.',
        details: expect.arrayContaining([expect.objectContaining({ field, message: expect.any(String) })]),
      },
    });
  });

  it('rejects inverted quantity and price ranges', async () => {
    expect((await list('?minKwh=5&maxKwh=1')).body.error.details[0].field).toBe('minKwh');
    expect((await list('?minPrice=9&maxPrice=1')).body.error.details[0].field).toBe('minPrice');
  });

  it('reports every invalid parameter at once', async () => {
    const res = await list('?zoneId=x&status=zzz&sort=nope');
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['sort', 'status', 'zoneId']);
  });

  it('does not accept a missing seller identity as a filter bypass', async () => {
    const res = await list('?sellerId=1', { [H]: 'not-a-number' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('DEMO_IDENTITY_INVALID');
  });
});

describe('GET /api/listings/:id - details and unavailable listings', () => {
  it('returns one listing with the same shape as the list', async () => {
    const res = await request(app).get('/api/listings/1');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: 1,
      seller: { id: 1, name: 'P One' },
      zone: { id: 1, name: 'Alpha' },
      remainingKwh: 5,
      pricePerKwh: 8.5,
      status: 'open',
    });
    expect(res.body.meta).toMatchObject({ unit: 'kWh', currency: 'credits', isDemoData: true });
  });

  it.each([
    [5, 'filled'],
    [6, 'cancelled'],
    [7, 'expired'],
  ])('still shows unavailable listing %i as %s, with no actions', async (id, status) => {
    const res = await request(app).get(`/api/listings/${id}`).set(H, '1');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe(status);
    expect(res.body.data.actions).toEqual({ canEdit: false, canCancel: false });
  });

  it('returns 404 for an unknown listing', async () => {
    const res = await request(app).get('/api/listings/999');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: expect.any(String), details: [] },
    });
  });

  it.each(['abc', '0', '-1', '1.5', '01'])('rejects the malformed id %s', async (id) => {
    const res = await request(app).get(`/api/listings/${id}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('actions are decided by the server, per acting participant', () => {
  it('flags only the acting seller\'s open listings as editable and cancellable', async () => {
    const res = await list('', { [H]: '1' });
    const flags = Object.fromEntries(res.body.data.map((l) => [l.id, l.actions.canEdit]));
    expect(flags).toEqual({ 1: true, 2: true, 3: false, 4: false, 5: false, 6: false, 7: false });
    expect(res.body.meta.actingAs).toEqual({ id: 1, name: 'P One' });
  });

  it('gives no actions without a demo identity', async () => {
    const res = await list();
    expect(res.body.data.every((l) => !l.actions.canEdit && !l.actions.canCancel)).toBe(true);
  });

  it('gives a buyer-only participant no actions', async () => {
    const res = await list('', { [H]: '2' });
    expect(res.body.data.every((l) => !l.actions.canEdit)).toBe(true);
  });
});
