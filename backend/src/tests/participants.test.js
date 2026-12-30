import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeMarketApp } from './marketHelpers.js';

const { app } = makeMarketApp();
const list = (query = '') => request(app).get(`/api/participants${query}`);

describe('GET /api/participants', () => {
  it('lists participants alphabetically with zone context', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.name)).toEqual(['P Five', 'P Four', 'P One', 'P Three', 'P Two']);
    expect(res.body.data[2]).toEqual({
      id: 1, name: 'P One', role: 'prosumer', zone: { id: 1, name: 'Alpha' },
    });
    expect(res.body).toMatchObject({
      success: true,
      meta: {
        page: 1, limit: 50, total: 5, totalPages: 1,
        filters: { role: null, zoneId: null, q: null },
        dataSource: 'mock', isDemoData: true,
      },
    });
  });

  it('filters by role, zone and name', async () => {
    expect((await list('?role=prosumer')).body.data.map((p) => p.id)).toEqual([4, 1, 3]);
    expect((await list('?zoneId=1')).body.data.map((p) => p.id)).toEqual([1, 3, 2]);
    expect((await list('?q=FOUR')).body.data.map((p) => p.id)).toEqual([4]);
  });

  it('paginates', async () => {
    const res = await list('?limit=2&page=2');
    expect(res.body.data.map((p) => p.id)).toEqual([1, 3]);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 2, total: 5, totalPages: 3 });
  });

  it.each([
    ['?role=admin', 'role'],
    ['?zoneId=abc', 'zoneId'],
    ['?limit=500', 'limit'],
    ['?colour=1', 'colour'],
  ])('rejects %s', async (query, field) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it('returns 404 for an unknown zone', async () => {
    expect((await list('?zoneId=99')).status).toBe(404);
  });
});

describe('GET /api/participants/:id/listing-capacity', () => {
  const capacity = (id) => request(app).get(`/api/participants/${id}/listing-capacity`);

  it('reports surplus, committed and available energy from server data', async () => {
    const res = await capacity(1);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        participantId: 1, role: 'prosumer', verifiedSurplusKwh: 13.375, committedKwh: 11,
        availableKwh: 2.375, canCreateListing: true, windowDays: 7,
        windowStartAt: '2026-12-12T18:00:00.000Z',
      },
      meta: { unit: 'kWh', dataSource: 'mock', isDemoData: true },
    });
  });

  it('says when a participant cannot list', async () => {
    expect((await capacity(4)).body.data).toMatchObject({
      verifiedSurplusKwh: -7.5, availableKwh: 0, canCreateListing: false,
    });
    expect((await capacity(3)).body.data).toMatchObject({ availableKwh: 0, canCreateListing: false });
    expect((await capacity(2)).body.data).toMatchObject({ role: 'consumer', canCreateListing: false });
  });

  it('returns 404 for an unknown participant and 400 for a bad id', async () => {
    expect((await capacity(99)).status).toBe(404);
    expect((await capacity('abc')).status).toBe(400);
  });
});
