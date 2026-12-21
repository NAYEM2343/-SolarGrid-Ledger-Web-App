import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMockEnergyRepository } from '../repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../repositories/mock/mockMarketplaceRepository.js';
import { DEMO_IDENTITY_HEADER } from '../shared/constants.js';

function createRealTestApp() {
  const now = new Date();
  const repository = createMockEnergyRepository();
  const marketplaceRepository = createMockMarketplaceRepository({ energyRepository: repository, now });
  const app = createApp({
    repository,
    marketplaceRepository,
    config: { nodeEnv: 'test', corsOrigin: 'http://localhost:5173' },
    clock: () => now,
    logger: { error: () => {} },
  });
  return { app };
}

describe('trades integration (real app + mockMarketplaceRepository + seed listings)', () => {
  it('executes trade, updates listing remainingKwh, enforces insufficient/self-trade, and replays idempotently', async () => {
    const { app } = createRealTestApp();

    // Seed listing 1: sellerId=1 (Amina Rahman), remainingKwh=40, pricePerKwh=8.5, status='open'
    // Participant 3: Selina Karim (consumer)
    const buyerId = '3';
    const sellerId = '1';

    // 1. Insufficient quantity (> 40 kWh) -> 409 INSUFFICIENT_QUANTITY
    const insuffRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, buyerId)
      .set('Idempotency-Key', 'real-int-insuff-01')
      .send({ listingId: '1', quantityKwh: '50' });
    expect(insuffRes.status).toBe(409);
    expect(insuffRes.body.error.code).toBe('INSUFFICIENT_QUANTITY');

    // 2. Self-trade (seller 1 buying from listing 1) -> 403 SELF_TRADE_NOT_ALLOWED
    const selfRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, sellerId)
      .set('Idempotency-Key', 'real-int-self-01')
      .send({ listingId: '1', quantityKwh: '5' });
    expect(selfRes.status).toBe(403);
    expect(selfRes.body.error.code).toBe('SELF_TRADE_NOT_ALLOWED');

    // 3. Successful trade (5 kWh of listing 1 by buyer 3) -> 201
    const okRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, buyerId)
      .set('Idempotency-Key', 'real-int-ok-01')
      .send({ listingId: '1', quantityKwh: '5' });
    expect(okRes.status).toBe(201);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.replayed).toBe(false);
    expect(okRes.body.data.trade.quantityKwh).toBe(5);
    expect(okRes.body.data.trade.totalCredits).toBe(42.5);

    // Verify GET /api/listings/1 reflects updated remainingKwh (40 - 5 = 35)
    const listingRes = await request(app).get('/api/listings/1');
    expect(listingRes.status).toBe(200);
    expect(listingRes.body.data.remainingKwh).toBe(35);

    // 4. Replay with same Idempotency-Key -> 200, replayed: true, remainingKwh stays 35
    const replayRes = await request(app)
      .post('/api/trades')
      .set(DEMO_IDENTITY_HEADER, buyerId)
      .set('Idempotency-Key', 'real-int-ok-01')
      .send({ listingId: '1', quantityKwh: '5' });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.success).toBe(true);
    expect(replayRes.body.data.replayed).toBe(true);
    expect(replayRes.body.data.trade.tradeId).toBe(okRes.body.data.trade.tradeId);

    const listingAfterReplay = await request(app).get('/api/listings/1');
    expect(listingAfterReplay.body.data.remainingKwh).toBe(35);
  });
});
