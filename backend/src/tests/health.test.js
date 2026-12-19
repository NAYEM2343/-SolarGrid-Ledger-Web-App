process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';

import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../app.js';

test('GET /api/health returns the success envelope with status ok', async () => {
  const res = await request(app).get('/api/health');

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, 'ok');
  assert.equal(res.body.data.service, 'solargrid-ledger-backend');
  assert.ok(res.body.meta && typeof res.body.meta === 'object');
});

test('GET /api/unknown-route returns the 404 error envelope', async () => {
  const res = await request(app).get('/api/unknown-route');

  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('POST /api/health with malformed JSON returns the 400 error envelope', async () => {
  const res = await request(app)
    .post('/api/health')
    .set('Content-Type', 'application/json')
    .send('{ not valid json');

  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});
