import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createReportingRouter } from '../../modules/analytics/reporting/reporting.routes.js';
import { createReportingService } from '../../modules/analytics/reporting/reporting.service.js';
import { createMockReportingSource } from '../../modules/analytics/reporting/reporting.mockSource.js';

const NOW = new Date('2026-12-20T10:00:00Z');

async function withServer(options, run) {
  const source = createMockReportingSource({ anchor: NOW, days: 60 });
  const service = createReportingService({ source, now: () => NOW });
  const app = express();
  app.use('/api/analytics', createReportingRouter({ service, now: () => NOW, ...options }));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/analytics`);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET /energy returns the contract shape with demo label and units', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/energy?from=2026-12-01&to=2026-12-07&groupBy=day`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.periods.length, 7);
    assert.equal(body.meta.demoData, true);
    assert.equal(body.meta.units.energy, 'kWh');
    assert.equal(body.meta.timezone, 'Asia/Dhaka');
    assert.equal(body.meta.timezoneLabel, 'Dhaka time');
  });
});

test('future range returns 200 with zero-filled periods, not an error', async () => {
  await withServer({}, async (base) => {
    const body = await (await fetch(`${base}/trades?from=2027-03-01&to=2027-03-03`)).json();
    assert.equal(body.success, true);
    assert.equal(body.data.totals.tradeCount, 0);
    assert.equal(body.data.periods.length, 3);
  });
});

test('invalid query returns 400 with the standard error body', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/energy?from=2026-12-09&to=2026-12-01`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(body.error.details));
  });
});

test('unknown zone returns 404', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/energy?zoneId=zone-missing`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'NOT_FOUND');
  });
});

test('/zones reconciles with /energy and /trades totals', async () => {
  await withServer({}, async (base) => {
    const qs = 'from=2026-11-01&to=2026-12-15';
    const [z, e, t] = await Promise.all(
      ['zones', 'energy', 'trades'].map(async (p) => (await fetch(`${base}/${p}?${qs}`)).json()),
    );
    assert.equal(z.data.totals.generatedKwh, e.data.totals.generatedKwh);
    assert.equal(z.data.totals.tradedKwh, t.data.totals.tradedKwh);
    assert.equal(z.data.zones.length, 4);
  });
});

test('/participants never exposes names and returns 403 without participant identity', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/participants?from=2026-12-01&to=2026-12-15`);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!text.includes('Demo Household') && !text.includes('Demo Shop'));
  });
  await withServer({ viewerResolver: () => ({ role: 'participant', participantId: null }) }, async (base) => {
    const res = await fetch(`${base}/participants`);
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error.code, 'FORBIDDEN');
  });
});

test('unexpected source failures return a generic 500 without internals', async () => {
  const service = createReportingService({
    source: { getZones: async () => [], getReadings: async () => { throw new Error('db password=secret'); } },
  });
  const app = express();
  app.use('/api/analytics', createReportingRouter({ service, now: () => NOW }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/analytics/energy`);
    const text = await res.text();
    assert.equal(res.status, 500);
    assert.ok(!text.includes('secret'));
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
