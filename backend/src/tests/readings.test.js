import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';
import { buildFixture, makeApp } from './helpers.js';

const ids = (res) => res.body.data.map((reading) => reading.id);

describe('GET /api/readings', () => {
  const seed = buildFixture();
  seed.participants.push({ id: 90, name: 'Grid Op', role: 'operator', zoneId: 1 });
  const { app } = makeApp({ repository: createMockEnergyRepository({ seed }) });
  const list = (query = '', as = '90') =>
    request(app).get(`/api/readings${query}`).set(DEMO_IDENTITY_HEADER, String(as));

  it('blocks unauthenticated and cross-resident reading inspection', async () => {
    expect((await request(app).get('/api/readings')).status).toBe(401);
    expect((await list('?participantId=1', 2)).status).toBe(403);
  });

  it('returns the newest readings first with the documented envelope', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(res.body).toMatchObject({
      success: true,
      meta: {
        page: 1,
        limit: 20,
        total: 7,
        totalPages: 1,
        unit: 'kWh',
        filters: { zoneId: null, participantId: null, from: null, to: null, status: null },
        dataSource: 'mock',
        isDemoData: true,
      },
    });
  });

  it('includes participant and zone context and a derived net value', async () => {
    const res = await list('?participantId=1&limit=1');
    expect(res.body.data[0]).toEqual({
      id: 2,
      participantId: 1,
      participantName: 'P One',
      participantRole: 'prosumer',
      zoneId: 1,
      zoneName: 'Alpha',
      recordedAt: '2026-12-02T10:00:00.000Z',
      generatedKwh: 12.125,
      consumedKwh: 5,
      netKwh: 7.125,
      batteryStateOfChargePct: 75,
      verificationStatus: 'verified',
      verifiedBy: null,
      verifiedAt: null,
    });
  });

  it('paginates and reports totals', async () => {
    const page2 = await list('?limit=3&page=2');
    expect(ids(page2)).toEqual([4, 3, 2]);
    expect(page2.body.meta).toMatchObject({ page: 2, limit: 3, total: 7, totalPages: 3 });

    const beyond = await list('?limit=3&page=9');
    expect(beyond.status).toBe(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.meta.total).toBe(7);
  });

  it('filters by zone, participant, date range and status', async () => {
    expect(ids(await list('?zoneId=2'))).toEqual([7, 6]);
    expect(ids(await list('?participantId=3'))).toEqual([5, 4]);
    expect(ids(await list('?from=2026-12-02&to=2026-12-03'))).toEqual([5, 4, 3, 2]);
    expect(ids(await list('?status=unverified'))).toEqual([7, 4]);
    expect(ids(await list('?zoneId=1&status=verified&from=2026-12-02'))).toEqual([5, 3, 2]);
  });

  it('returns an empty list (not an error) for an empty period', async () => {
    const res = await list('?from=2026-01-01&to=2026-01-31');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toMatchObject({ total: 0, totalPages: 0 });
  });

  const invalid = [
    ['limit above the maximum', '?limit=101', 'limit'],
    ['zero limit', '?limit=0', 'limit'],
    ['non-numeric page', '?page=first', 'page'],
    ['zero page', '?page=0', 'page'],
    ['bad participantId', '?participantId=-2', 'participantId'],
    ['bad zoneId', '?zoneId=one', 'zoneId'],
    ['bad date', '?from=2026-13-01', 'from'],
    ['bad status', '?status=maybe', 'status'],
    ['unknown parameter', '?sort=asc', 'sort'],
  ];

  it.each(invalid)('rejects %s', async (_label, query, field) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it('rejects an inverted date range', async () => {
    const res = await list('?from=2026-12-05&to=2026-12-01');
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown zone or participant', async () => {
    const zone = await list('?zoneId=99');
    expect(zone.status).toBe(404);
    expect(zone.body.error.code).toBe('NOT_FOUND');

    const participant = await list('?participantId=99');
    expect(participant.status).toBe(404);
    expect(participant.body.error.code).toBe('NOT_FOUND');
  });
});

describe('POST /api/readings', () => {
  const valid = {
    participantId: 4,
    recordedAt: '2026-12-18T18:00:00Z',
    generatedKwh: 15.5,
    consumedKwh: 6.25,
    batteryStateOfChargePct: 62,
  };
  const postAs = (app, actorId = '4') =>
    request(app).post('/api/readings').set(DEMO_IDENTITY_HEADER, actorId);

  it('rejects anonymous meter submissions with 401 DEMO_IDENTITY_REQUIRED', async () => {
    const { app } = makeApp();
    const res = await request(app).post('/api/readings').send(valid);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_TOKEN_REQUIRED');
  });

  it('creates a reading, deriving zone, net and status on the server', async () => {
    const { app } = makeApp();
    const res = await postAs(app, '4').send(valid);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      success: true,
      data: {
        id: 8,
        participantId: 4,
        participantName: 'P Four',
        participantRole: 'prosumer',
        zoneId: 2,
        zoneName: 'Beta',
        recordedAt: '2026-12-18T18:00:00.000Z',
        generatedKwh: 15.5,
        consumedKwh: 6.25,
        netKwh: 9.25,
        batteryStateOfChargePct: 62,
        verificationStatus: 'unverified',
        verifiedBy: null,
        verifiedAt: null,
      },
      meta: { unit: 'kWh', dataSource: 'mock', isDemoData: true },
    });
  });

  it('derives participantId from req.actor when omitted by a resident', async () => {
    const { app } = makeApp();
    const { participantId: _omitted, ...body } = valid;
    const res = await postAs(app, '4').send(body);
    expect(res.status).toBe(201);
    expect(res.body.data.participantId).toBe(4);
  });

  it('is reflected in later summaries', async () => {
    const { app } = makeApp();
    await postAs(app, '4').send(valid).expect(201);
    const { data } = (await request(app).get('/api/zones/summary?zoneId=2')).body;
    expect(data.totals).toMatchObject({ generatedKwh: 37.5, consumedKwh: 23.75, readingCount: 3 });
  });

  it('normalises offsets to UTC and treats battery as optional', async () => {
    const { app } = makeApp();
    const { batteryStateOfChargePct, ...withoutBattery } = valid;
    const res = await postAs(app, '4').send({ ...withoutBattery, recordedAt: '2026-12-18T18:00:00+06:00' });
    expect(res.status).toBe(201);
    expect(res.body.data.recordedAt).toBe('2026-12-18T12:00:00.000Z');
    expect(res.body.data.batteryStateOfChargePct).toBeNull();
  });

  it('reports every missing required field (operator must supply participantId)', async () => {
    const seed = buildFixture();
    seed.participants.push({ id: 6, name: 'Grid Op', role: 'operator', zoneId: 1 });
    const { app } = makeApp({ repository: createMockEnergyRepository({ seed }) });
    const res = await postAs(app, '6').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual([
      'consumedKwh',
      'generatedKwh',
      'participantId',
      'recordedAt',
    ]);
  });

  const badBodies = [
    ['negative generated energy', { generatedKwh: -1 }, 'generatedKwh'],
    ['text instead of a number', { consumedKwh: '5' }, 'consumedKwh'],
    ['more than 3 decimals', { generatedKwh: 1.2345 }, 'generatedKwh'],
    ['energy above the per-reading maximum', { generatedKwh: 10001 }, 'generatedKwh'],
    ['battery above 100', { batteryStateOfChargePct: 101 }, 'batteryStateOfChargePct'],
    ['battery below 0', { batteryStateOfChargePct: -5 }, 'batteryStateOfChargePct'],
    ['battery with more than 2 decimals', { batteryStateOfChargePct: 50.123 }, 'batteryStateOfChargePct'],
    ['timestamp without a time zone', { recordedAt: '2026-12-18T18:00:00' }, 'recordedAt'],
    ['impossible calendar date', { recordedAt: '2026-02-30T10:00:00Z' }, 'recordedAt'],
    ['timestamp in the future', { recordedAt: '2026-12-20T00:00:00Z' }, 'recordedAt'],
    ['fractional participantId', { participantId: 1.5 }, 'participantId'],
    ['unknown participant', { participantId: 99 }, 'participantId'],
    ['client-supplied zoneId', { zoneId: 3 }, 'zoneId'],
    ['client-supplied verificationStatus', { verificationStatus: 'verified' }, 'verificationStatus'],
    ['unknown field', { color: 'red' }, 'color'],
  ];

  it.each(badBodies)('rejects %s', async (_label, patch, field) => {
    const seed = buildFixture();
    seed.participants.push({ id: 6, name: 'Grid Op', role: 'operator', zoneId: 1 });
    const { app } = makeApp({ repository: createMockEnergyRepository({ seed }) });
    const res = await postAs(app, '6').send({ ...valid, ...patch });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it('rejects a body that is not a JSON object', async () => {
    const { app } = makeApp();
    const res = await postAs(app, '4').send([1, 2, 3]);
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('body');
  });

  it('rejects malformed JSON with its own error code', async () => {
    const { app } = makeApp();
    const res = await postAs(app, '4')
      .set('Content-Type', 'application/json')
      .send('{"participantId": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
  });

  it('returns 409 for a duplicate participant and time', async () => {
    const { app } = makeApp();
    await postAs(app, '4').send(valid).expect(201);
    const res = await postAs(app, '4').send(valid);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'CONFLICT',
        message: expect.any(String),
        details: [expect.objectContaining({ field: 'recordedAt' })],
      },
    });
  });
});

describe('DELETE /api/readings/:id', () => {
  it('requires demo identity', async () => {
    const { app } = makeApp();
    const res = await request(app).delete('/api/readings/4');
    expect(res.status).toBe(401);
  });

  it('rejects non-positive-integer ids', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .delete('/api/readings/abc')
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when reading does not exist', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .delete('/api/readings/999')
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 403 when actor is neither the reading owner nor an operator', async () => {
    const { app } = makeApp();
    // Reading 4 belongs to participant 3 and is unverified.
    const res = await request(app)
      .delete('/api/readings/4')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 409 CANNOT_DELETE_VERIFIED_READING when deleting a verified reading', async () => {
    const { app } = makeApp();
    // Reading 1 belongs to participant 1 and is verified.
    const res = await request(app)
      .delete('/api/readings/1')
      .set(DEMO_IDENTITY_HEADER, '1');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CANNOT_DELETE_VERIFIED_READING');
  });

  it('allows the owner to delete their own unverified reading', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .delete('/api/readings/4')
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { id: 4, deleted: true },
    });

    const listRes = await request(app)
      .get('/api/readings?participantId=3')
      .set(DEMO_IDENTITY_HEADER, '3');
    expect(listRes.body.data.map((r) => r.id)).not.toContain(4);
  });

  it('allows an operator to delete another participant unverified reading', async () => {
    const seed = buildFixture();
    seed.participants.push({ id: 6, name: 'Grid Op', role: 'operator', zoneId: 1 });
    const { app } = makeApp({ repository: createMockEnergyRepository({ seed }) });

    const res = await request(app)
      .delete('/api/readings/7')
      .set(DEMO_IDENTITY_HEADER, '6');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { id: 7, deleted: true },
    });

    const listRes = await request(app)
      .get('/api/readings?participantId=4')
      .set(DEMO_IDENTITY_HEADER, '6');
    expect(listRes.body.data.map((r) => r.id)).not.toContain(7);
  });

  it('prevents an operator from deleting a verified reading', async () => {
    const seed = buildFixture();
    seed.participants.push({ id: 6, name: 'Grid Op', role: 'operator', zoneId: 1 });
    const { app } = makeApp({ repository: createMockEnergyRepository({ seed }) });

    const res = await request(app)
      .delete('/api/readings/1')
      .set(DEMO_IDENTITY_HEADER, '6');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CANNOT_DELETE_VERIFIED_READING');
  });
});
