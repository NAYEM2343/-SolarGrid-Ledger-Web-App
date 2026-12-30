import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { H, makeMarketApp, NOW } from './marketHelpers.js';

const valid = { quantityKwh: 2, pricePerKwh: 8.25 };

function setup() {
  const ctx = makeMarketApp();
  const api = {
    ...ctx,
    create: (body, as) => {
      const req = request(ctx.app).post('/api/listings');
      return (as ? req.set(H, String(as)) : req).send(body);
    },
    edit: (id, body, as) => {
      const req = request(ctx.app).patch(`/api/listings/${id}`);
      return (as ? req.set(H, String(as)) : req).send(body);
    },
    cancel: (id, as) => {
      const req = request(ctx.app).patch(`/api/listings/${id}/cancel`);
      return as ? req.set(H, String(as)) : req;
    },
    get: (id) => request(ctx.app).get(`/api/listings/${id}`),
    total: async () => (await request(ctx.app).get('/api/listings')).body.meta.total,
    capacity: async (id) =>
      (
        await request(ctx.app)
          .get(`/api/participants/${id}/listing-capacity`)
          .set(H, String(id))
      ).body.data,
  };
  return api;
}

describe('POST /api/listings - creating', () => {
  it('creates a listing; seller, zone, value, status and expiry are set by the server', async () => {
    const api = setup();
    const res = await api.create(valid, 1);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      success: true,
      data: {
        id: 8,
        seller: { id: 1, name: 'P One', role: 'prosumer' },
        zone: { id: 1, name: 'Alpha' },
        quantityKwh: 2,
        remainingKwh: 2,
        soldKwh: 0,
        pricePerKwh: 8.25,
        remainingValue: 16.5,
        status: 'open',
        storedStatus: 'open',
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        expiresAt: '2026-12-26T00:00:00.000Z', // default: 7 days
        actions: { canEdit: true, canCancel: true },
      },
      meta: {
        unit: 'kWh',
        currency: 'BDT',
        actingAs: { id: 1, name: 'P One' },
        dataSource: 'mock',
        isDemoData: true,
      },
    });
    expect((await api.get(8)).status).toBe(200);
  });

  it('accepts an explicit expiry and normalises it to UTC', async () => {
    const api = setup();
    const res = await api.create({ ...valid, expiresAt: '2026-12-25T12:00:00+06:00' }, 1);
    expect(res.status).toBe(201);
    expect(res.body.data.expiresAt).toBe('2026-12-25T06:00:00.000Z');
  });

  it('reduces the seller\'s available capacity by the listed amount', async () => {
    const api = setup();
    expect(await api.capacity(1)).toMatchObject({ availableKwh: 2.375, committedKwh: 11 });
    await api.create(valid, 1).expect(201);
    expect(await api.capacity(1)).toMatchObject({ availableKwh: 0.375, committedKwh: 13 });
  });

  it('allows exactly the available surplus but not one milli-kWh more', async () => {
    const api = setup();
    const over = await api.create({ ...valid, quantityKwh: 2.376 }, 1);
    expect(over.status).toBe(409);
    expect(over.body).toEqual({
      success: false,
      error: {
        code: 'INSUFFICIENT_SURPLUS',
        message: expect.stringContaining('2.375'),
        details: [{ field: 'quantityKwh', message: 'At most 2.375 kWh is available to list.' }],
      },
    });
    expect(await api.total()).toBe(7);

    await api.create({ ...valid, quantityKwh: 2.375 }, 1).expect(201);
  });

  it('rejects a seller whose verified surplus is zero or negative', async () => {
    const api = setup();
    const deficit = await api.create({ ...valid, quantityKwh: 1 }, 4);
    expect(deficit.status).toBe(409);
    expect(deficit.body.error.code).toBe('INSUFFICIENT_SURPLUS');

    const full = await api.create({ ...valid, quantityKwh: 1 }, 3); // all 6 kWh already listed
    expect(full.status).toBe(409);
  });

  it('counts only VERIFIED readings towards surplus', async () => {
    const api = setup();
    // P3 has an unverified +(-0.1) reading and an unverified... only verified 6 kWh counts.
    expect((await api.capacity(3)).verifiedSurplusKwh).toBe(6);
    expect((await api.capacity(4)).verifiedSurplusKwh).toBe(-7.5);
  });

  it('frees energy when a listing lapses (expired listings commit only what was sold)', async () => {
    const api = setup();
    // Listing 7 (1 kWh, raw status open) is expired at NOW, so it commits 0.
    expect((await api.capacity(1)).committedKwh).toBe(11);
  });

  it('rejects participants who are not prosumers', async () => {
    const api = setup();
    const res = await api.create(valid, 2);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: 'FORBIDDEN' });
    expect(await api.total()).toBe(7);
  });

  it('requires a demo identity', async () => {
    const api = setup();
    const none = await api.create(valid);
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('AUTH_TOKEN_REQUIRED');

    for (const id of ['abc', '0', '99', '1.5', '1 2']) {
      const bad = await api.create(valid, id);
      expect(bad.status).toBe(401);
      expect(bad.body.error.code).toBe('DEMO_IDENTITY_INVALID');
    }
    expect(await api.total()).toBe(7);
  });

  it('never accepts server-owned fields or a client-supplied total', async () => {
    const api = setup();
    const forged = {
      sellerId: 3, participantId: 3, zoneId: 2, status: 'filled', remainingKwh: 99,
      totalPrice: 0.01, totalValue: 0.01, total: 0.01, amount: 0.01, remainingValue: 0.01,
      id: 1, createdAt: '2020-01-01T00:00:00Z',
    };
    for (const [field, value] of Object.entries(forged)) {
      const res = await api.create({ ...valid, [field]: value }, 1);
      expect(res.status, field).toBe(400);
      expect(res.body.error.details).toContainEqual({
        field,
        message: 'Not accepted: this value is set by the server.',
      });
    }
    expect(await api.total()).toBe(7);
  });

  const badBodies = [
    ['zero quantity', { quantityKwh: 0 }, 'quantityKwh'],
    ['negative quantity', { quantityKwh: -1 }, 'quantityKwh'],
    ['text quantity', { quantityKwh: '2' }, 'quantityKwh'],
    ['null quantity', { quantityKwh: null }, 'quantityKwh'],
    ['quantity with 4 decimals', { quantityKwh: 1.2345 }, 'quantityKwh'],
    ['quantity above the maximum', { quantityKwh: 100001 }, 'quantityKwh'],
    ['quantity below the minimum', { quantityKwh: 0.0004 }, 'quantityKwh'],
    ['zero price', { pricePerKwh: 0 }, 'pricePerKwh'],
    ['negative price', { pricePerKwh: -3 }, 'pricePerKwh'],
    ['text price', { pricePerKwh: 'free' }, 'pricePerKwh'],
    ['price with 3 decimals', { pricePerKwh: 8.255 }, 'pricePerKwh'],
    ['price above the maximum', { pricePerKwh: 1000.01 }, 'pricePerKwh'],
    ['expiry in the past', { expiresAt: '2026-12-18T00:00:00Z' }, 'expiresAt'],
    ['expiry exactly now', { expiresAt: '2026-12-19T00:00:00Z' }, 'expiresAt'],
    ['expiry beyond 30 days', { expiresAt: '2027-01-19T00:00:01Z' }, 'expiresAt'],
    ['expiry without a time zone', { expiresAt: '2026-12-25T10:00:00' }, 'expiresAt'],
    ['expiry on an impossible date', { expiresAt: '2026-02-30T10:00:00Z' }, 'expiresAt'],
    ['expiry that is not a string', { expiresAt: 1788000000 }, 'expiresAt'],
    ['unknown field', { colour: 'green' }, 'colour'],
  ];

  it.each(badBodies)('rejects %s', async (_label, patch, field) => {
    const api = setup();
    const res = await api.create({ ...valid, ...patch }, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
    expect(await api.total()).toBe(7);
  });

  it('reports every missing required field', async () => {
    const api = setup();
    const res = await api.create({}, 1);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['pricePerKwh', 'quantityKwh']);
  });

  it('rejects a body that is not a JSON object, and malformed JSON', async () => {
    const api = setup();
    const arr = await request(api.app).post('/api/listings').set(H, '1').send([1]);
    expect(arr.status).toBe(400);
    expect(arr.body.error.details[0].field).toBe('body');

    const broken = await request(api.app)
      .post('/api/listings').set(H, '1').set('Content-Type', 'application/json').send('{"quantityKwh": ');
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('MALFORMED_JSON');
  });

  it('cannot oversell when requests arrive at the same time', async () => {
    const api = setup();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => api.create({ ...valid, quantityKwh: 1 }, 1)),
    );
    const statuses = results.map((r) => r.status).sort();
    // 2.375 kWh available: exactly two 1-kWh listings fit.
    expect(statuses).toEqual([201, 201, 409, 409, 409, 409]);
    expect(await api.capacity(1)).toMatchObject({ availableKwh: 0.375 });
    expect(await api.total()).toBe(9);
  });
});

describe('PATCH /api/listings/:id - editing', () => {
  it('lets the seller change the price; the value is recomputed on the server', async () => {
    const api = setup();
    const res = await api.edit(1, { pricePerKwh: 9 }, 1);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 1, pricePerKwh: 9, remainingValue: 45, status: 'open' });
    expect(res.body.data.updatedAt).toBe(NOW.toISOString());
  });

  it('lets the seller extend the expiry (within 30 days of now)', async () => {
    const api = setup();
    const res = await api.edit(1, { expiresAt: '2027-01-10T00:00:00Z' }, 1);
    expect(res.status).toBe(200);
    expect(res.body.data.expiresAt).toBe('2027-01-10T00:00:00.000Z');
  });

  it('grows the quantity only within the seller\'s available surplus', async () => {
    const api = setup();
    // Excluding listing 1 itself: 13.375 - (4 + 2) = 7.375 may back this listing.
    const ok = await api.edit(1, { quantityKwh: 7.375 }, 1);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ quantityKwh: 7.375, remainingKwh: 7.375 });

    const tooMuch = setup();
    const over = await tooMuch.edit(1, { quantityKwh: 7.376 }, 1);
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('INSUFFICIENT_SURPLUS');
  });

  it('keeps the sold amount when quantity changes, and never drops to or below it', async () => {
    const api = setup();
    const ok = await api.edit(2, { quantityKwh: 3.5 }, 1); // 3 already sold
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ quantityKwh: 3.5, soldKwh: 3, remainingKwh: 0.5 });

    for (const quantityKwh of [3, 2, 0.5]) {
      const bad = await api.edit(2, { quantityKwh }, 1);
      expect(bad.status).toBe(400);
      expect(bad.body.error.details[0]).toMatchObject({ field: 'quantityKwh' });
    }
  });

  it('allows shrinking an unsold listing', async () => {
    const api = setup();
    const res = await api.edit(1, { quantityKwh: 1 }, 1);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ quantityKwh: 1, remainingKwh: 1 });
    expect((await api.capacity(1)).committedKwh).toBe(7);
  });

  it('only the seller may edit', async () => {
    const api = setup();
    const other = await api.edit(1, { pricePerKwh: 1 }, 3);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('FORBIDDEN');
    const consumer = await api.edit(1, { pricePerKwh: 1 }, 2);
    expect(consumer.status).toBe(403);
    expect((await api.get(1)).body.data.pricePerKwh).toBe(8.5);
  });

  it('requires a demo identity', async () => {
    const api = setup();
    expect((await api.edit(1, { pricePerKwh: 1 })).status).toBe(401);
  });

  it.each([
    [5, 'filled'],
    [6, 'cancelled'],
    [7, 'expired'],
  ])('refuses to edit listing %i because it is %s', async (id, status) => {
    const api = setup();
    const seller = id === 6 ? 3 : 1;
    const res = await api.edit(id, { pricePerKwh: 5 }, seller);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'LISTING_NOT_OPEN' });
    expect(res.body.error.message).toContain(status);
  });

  it('returns 404 for an unknown listing and 400 for a bad id', async () => {
    const api = setup();
    expect((await api.edit(999, { pricePerKwh: 5 }, 1)).status).toBe(404);
    expect((await api.edit('abc', { pricePerKwh: 5 }, 1)).status).toBe(400);
  });

  const badEdits = [
    ['an empty body', {}, 'body'],
    ['a negative price', { pricePerKwh: -1 }, 'pricePerKwh'],
    ['a zero quantity', { quantityKwh: 0 }, 'quantityKwh'],
    ['a past expiry', { expiresAt: '2026-12-01T00:00:00Z' }, 'expiresAt'],
    ['a forged status', { status: 'filled' }, 'status'],
    ['a forged seller', { sellerId: 3 }, 'sellerId'],
    ['a forged remaining quantity', { remainingKwh: 100 }, 'remainingKwh'],
    ['a client total', { totalPrice: 1 }, 'totalPrice'],
  ];

  it.each(badEdits)('rejects %s', async (_label, body, field) => {
    const api = setup();
    const res = await api.edit(1, body, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
    expect((await api.get(1)).body.data).toMatchObject({ pricePerKwh: 8.5, quantityKwh: 5, status: 'open' });
  });
});

describe('PATCH /api/listings/:id/cancel - cancelling', () => {
  it('lets the seller cancel an open listing', async () => {
    const api = setup();
    const res = await api.cancel(1, 1);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 1, status: 'cancelled' });
    expect(res.body.data.actions).toEqual({ canEdit: false, canCancel: false });
    expect((await api.get(1)).body.data.status).toBe('cancelled');
  });

  it('removes the listing from the open results and frees the unsold energy', async () => {
    const api = setup();
    await api.cancel(1, 1).expect(200);
    const open = await request(api.app).get('/api/listings?status=open');
    expect(open.body.data.map((l) => l.id)).toEqual([4, 3, 2]);
    expect(await api.capacity(1)).toMatchObject({ committedKwh: 6, availableKwh: 7.375 });
  });

  it('keeps already-sold energy committed when a partly sold listing is cancelled', async () => {
    const api = setup();
    await api.cancel(2, 1).expect(200); // 4 kWh listing, 3 sold
    expect(await api.capacity(1)).toMatchObject({ committedKwh: 5 + 3 + 2 });
  });

  it('cannot be cancelled twice', async () => {
    const api = setup();
    await api.cancel(1, 1).expect(200);
    const again = await api.cancel(1, 1);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('LISTING_NOT_OPEN');
  });

  it('cannot be edited after cancelling', async () => {
    const api = setup();
    await api.cancel(1, 1).expect(200);
    expect((await api.edit(1, { pricePerKwh: 1 }, 1)).status).toBe(409);
  });

  it.each([
    [5, 1, 'filled'],
    [6, 3, 'cancelled'],
    [7, 1, 'expired'],
  ])('refuses to cancel listing %i (%s)', async (id, seller, status) => {
    const api = setup();
    const res = await api.cancel(id, seller);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain(status);
    expect((await api.get(id)).body.data.status).toBe(status);
  });

  it('only the seller may cancel', async () => {
    const api = setup();
    expect((await api.cancel(1, 3)).status).toBe(403);
    expect((await api.cancel(1, 2)).status).toBe(403);
    expect((await api.get(1)).body.data.status).toBe('open');
  });

  it('requires a demo identity, an existing listing and a valid id', async () => {
    const api = setup();
    expect((await api.cancel(1)).status).toBe(401);
    expect((await api.cancel(999, 1)).status).toBe(404);
    expect((await api.cancel('abc', 1)).status).toBe(400);
  });
});

describe('listing lifecycle over time', () => {
  it('turns a listing into "expired" once its expiry passes, then refuses changes', async () => {
    const api = setup();
    const created = await api.create({ ...valid, expiresAt: '2026-12-19T06:00:00Z' }, 1);
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect((await api.get(id)).body.data.status).toBe('open');

    api.now.value = new Date('2026-12-19T06:00:01.000Z'); // time passes

    const after = await api.get(id);
    expect(after.body.data).toMatchObject({ status: 'expired', actions: { canEdit: false, canCancel: false } });
    const openList = await request(api.app).get('/api/listings?status=open');
    expect(openList.body.data.map((l) => l.id)).not.toContain(id);

    expect((await api.edit(id, { pricePerKwh: 5 }, 1)).status).toBe(409);
    expect((await api.cancel(id, 1)).status).toBe(409);
    // The lapsed listing no longer holds the seller's energy.
    expect((await api.capacity(1)).availableKwh).toBe(2.375);
  });
});
