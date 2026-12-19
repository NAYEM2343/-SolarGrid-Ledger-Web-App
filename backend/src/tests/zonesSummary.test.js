import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeApp } from './helpers.js';

const { app } = makeApp();
const getSummary = (query = '') => request(app).get(`/api/zones/summary${query}`);

describe('GET /api/zones/summary - aggregation', () => {
  it('sums each zone once, without multiplying by participant count', async () => {
    const res = await getSummary();
    expect(res.status).toBe(200);

    const byId = Object.fromEntries(res.body.data.zones.map((zone) => [zone.zoneId, zone]));
    expect(byId[1]).toMatchObject({
      generatedKwh: 29.725,
      consumedKwh: 13.55,
      surplusKwh: 16.175,
      readingCount: 5,
      participantCount: 3,
    });
    expect(byId[2]).toMatchObject({
      generatedKwh: 22,
      consumedKwh: 17.5,
      surplusKwh: 4.5,
      readingCount: 2,
      participantCount: 1,
    });
  });

  it('returns totals equal to the sum of the zone rows', async () => {
    const { data } = (await getSummary()).body;
    expect(data.totals).toEqual({
      generatedKwh: 51.725,
      consumedKwh: 31.05,
      surplusKwh: 20.675,
      readingCount: 7,
      participantCount: 5,
      zoneCount: 3,
    });
  });

  it('keeps zones that have no readings, with zero energy', async () => {
    const { data } = (await getSummary()).body;
    const gamma = data.zones.find((zone) => zone.zoneId === 3);
    expect(gamma).toMatchObject({
      generatedKwh: 0,
      consumedKwh: 0,
      surplusKwh: 0,
      readingCount: 0,
      participantCount: 1,
    });
  });

  it('reports the first and last reading in the matched data', async () => {
    const { period } = (await getSummary()).body.data;
    expect(period).toEqual({
      from: null,
      to: null,
      firstReadingAt: '2026-12-01T10:00:00.000Z',
      lastReadingAt: '2026-12-05T08:00:00.000Z',
    });
  });

  it('allows a negative surplus (deficit)', async () => {
    const { data } = (await getSummary('?from=2026-12-04&to=2026-12-04')).body;
    expect(data.totals).toMatchObject({ generatedKwh: 2, consumedKwh: 9.5, surplusKwh: -7.5 });
  });
});

describe('GET /api/zones/summary - filters', () => {
  it('filters by zone and returns only that zone', async () => {
    const { data } = (await getSummary('?zoneId=2')).body;
    expect(data.zones).toHaveLength(1);
    expect(data.zones[0].zoneId).toBe(2);
    expect(data.totals).toMatchObject({ generatedKwh: 22, consumedKwh: 17.5, zoneCount: 1 });
  });

  it('treats from and to as inclusive UTC calendar days', async () => {
    const { data } = (await getSummary('?from=2026-12-02&to=2026-12-03')).body;
    // Readings 2, 3, 4 and 5. Reading 5 is at 23:59:59.999 on the "to" day
    // (included); reading 6 is at 00:00:00.000 the next day (excluded).
    expect(data.totals).toMatchObject({
      generatedKwh: 19.225,
      consumedKwh: 9.3,
      surplusKwh: 9.925,
      readingCount: 4,
    });
    expect(data.period).toMatchObject({ from: '2026-12-02', to: '2026-12-03' });
  });

  it('supports an open-ended range with only "from"', async () => {
    const { data } = (await getSummary('?from=2026-12-04')).body;
    expect(data.totals).toMatchObject({ generatedKwh: 22, consumedKwh: 17.5, readingCount: 2 });
  });

  it('supports an open-ended range with only "to"', async () => {
    const { data } = (await getSummary('?to=2026-12-01')).body;
    expect(data.totals).toMatchObject({ generatedKwh: 10.5, consumedKwh: 4.25, readingCount: 1 });
  });

  it('filters by verification status, and the two halves add up to the whole', async () => {
    const verified = (await getSummary('?status=verified')).body.data.totals;
    const unverified = (await getSummary('?status=unverified')).body.data.totals;
    expect(verified).toMatchObject({ generatedKwh: 31.625, consumedKwh: 22.85, readingCount: 5 });
    expect(unverified).toMatchObject({ generatedKwh: 20.1, consumedKwh: 8.2, surplusKwh: 11.9, readingCount: 2 });
    expect(verified.generatedKwh + unverified.generatedKwh).toBeCloseTo(51.725, 9);
  });

  it('combines filters', async () => {
    const { data } = (await getSummary('?zoneId=1&status=unverified&from=2026-12-03&to=2026-12-03')).body;
    expect(data.totals).toMatchObject({ generatedKwh: 0.1, consumedKwh: 0.2, surplusKwh: -0.1, readingCount: 1 });
  });
});

describe('GET /api/zones/summary - empty periods', () => {
  it('returns zeros, not errors, when nothing matches', async () => {
    const res = await getSummary('?from=2026-01-01&to=2026-01-31');
    expect(res.status).toBe(200);
    expect(res.body.data.totals).toEqual({
      generatedKwh: 0,
      consumedKwh: 0,
      surplusKwh: 0,
      readingCount: 0,
      participantCount: 5,
      zoneCount: 3,
    });
    expect(res.body.data.zones).toHaveLength(3);
    expect(res.body.data.period).toMatchObject({
      from: '2026-01-01',
      to: '2026-01-31',
      firstReadingAt: null,
      lastReadingAt: null,
    });
  });

  it('returns zeros for a zone that has no readings', async () => {
    const res = await getSummary('?zoneId=3');
    expect(res.status).toBe(200);
    expect(res.body.data.totals).toMatchObject({ generatedKwh: 0, consumedKwh: 0, readingCount: 0 });
  });
});

describe('GET /api/zones/summary - invalid filters', () => {
  const invalid = [
    ['non-numeric zoneId', '?zoneId=abc', 'zoneId'],
    ['zero zoneId', '?zoneId=0', 'zoneId'],
    ['negative zoneId', '?zoneId=-1', 'zoneId'],
    ['decimal zoneId', '?zoneId=1.5', 'zoneId'],
    ['empty zoneId', '?zoneId=', 'zoneId'],
    ['repeated zoneId', '?zoneId=1&zoneId=2', 'zoneId'],
    ['nested zoneId', '?zoneId[a]=1', 'zoneId'],
    ['malformed from', '?from=12-01-2026', 'from'],
    ['impossible from date', '?from=2026-02-30', 'from'],
    ['malformed to', '?to=yesterday', 'to'],
    ['datetime instead of date', '?from=2026-12-01T00:00:00Z', 'from'],
    ['unknown status', '?status=approved', 'status'],
    ['unknown parameter', '?zone_id=1', 'zone_id'],
  ];

  it.each(invalid)('rejects %s with a documented error envelope', async (_label, query, field) => {
    const res = await getSummary(query);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted fields.',
        details: expect.arrayContaining([
          expect.objectContaining({ field, message: expect.any(String) }),
        ]),
      },
    });
  });

  it('rejects a range where "from" is after "to"', async () => {
    const res = await getSummary('?from=2026-12-10&to=2026-12-01');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].field).toBe('from');
  });

  it('reports every invalid parameter at once', async () => {
    const res = await getSummary('?zoneId=x&from=nope&status=zzz');
    const fields = res.body.error.details.map((detail) => detail.field).sort();
    expect(fields).toEqual(['from', 'status', 'zoneId']);
  });

  it('returns 404 for a zone that does not exist', async () => {
    const res = await getSummary('?zoneId=999');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('GET /api/zones/summary - response shape', () => {
  it('uses the documented success envelope with explicit units and demo labelling', async () => {
    const res = await getSummary();
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      success: true,
      data: {
        period: {
          from: null,
          to: null,
          firstReadingAt: expect.any(String),
          lastReadingAt: expect.any(String),
        },
        totals: {
          generatedKwh: expect.any(Number),
          consumedKwh: expect.any(Number),
          surplusKwh: expect.any(Number),
          readingCount: expect.any(Number),
          participantCount: expect.any(Number),
          zoneCount: expect.any(Number),
        },
        zones: expect.any(Array),
      },
      meta: {
        unit: 'kWh',
        filters: { zoneId: null, from: null, to: null, status: null },
        dataSource: 'mock',
        isDemoData: true,
      },
    });
    expect(res.body.data.zones[0]).toEqual({
      zoneId: expect.any(Number),
      name: expect.any(String),
      location: expect.any(String),
      capacityKw: expect.any(Number),
      gridStatus: expect.any(String),
      participantCount: expect.any(Number),
      readingCount: expect.any(Number),
      generatedKwh: expect.any(Number),
      consumedKwh: expect.any(Number),
      surplusKwh: expect.any(Number),
    });
  });

  it('echoes the applied filters in meta', async () => {
    const res = await getSummary('?zoneId=1&from=2026-12-01&to=2026-12-02&status=verified');
    expect(res.body.meta.filters).toEqual({
      zoneId: 1,
      from: '2026-12-01',
      to: '2026-12-02',
      status: 'verified',
    });
  });
});

describe('GET /api/zones', () => {
  it('lists zones in the success envelope', async () => {
    const res = await request(app).get('/api/zones');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.data[0]).toEqual({
      id: 1,
      name: 'Alpha',
      location: 'North (test)',
      capacityKw: 100,
      gridStatus: 'online',
    });
    expect(res.body.meta).toEqual({ count: 3, dataSource: 'mock', isDemoData: true });
  });
});
