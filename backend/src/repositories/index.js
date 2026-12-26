import { createMysqlPool } from '../config/db.js';
import { createMockEnergyRepository } from './mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from './mock/mockMarketplaceRepository.js';
import { createMockOperationsRepository } from './mock/mockOperationsRepository.js';
import { buildSeedData } from './mock/seedData.js';
import { SEED_LEDGER_TRADES, SEED_SMART_METERS } from './mock/seedOperations.js';
import { createMysqlEnergyRepository } from './mysql/mysqlEnergyRepository.js';
import { createMysqlMarketplaceRepository } from './mysql/mysqlMarketplaceRepository.js';
import { createMysqlTradeService } from './mysql/mysqlTradeRepository.js';

/**
 * Chooses repository implementations strictly from DATA_SOURCE.
 * Never silently falls back to mock data when DATA_SOURCE=mysql.
 */
export function createRepositories(config, { now = new Date(), pool: suppliedPool } = {}) {
  if (config.dataSource === 'mock') {
    const seed = buildSeedData();
    const meterIdByParticipant = new Map(
      SEED_SMART_METERS.map((m) => [m.participantId, m.id]),
    );
    seed.readings = seed.readings.map((r) => ({
      ...r,
      meterId: meterIdByParticipant.get(r.participantId) ?? null,
    }));

    const energy = createMockEnergyRepository({ seed });
    const marketplace = createMockMarketplaceRepository({ energyRepository: energy, now });
    const operations = createMockOperationsRepository({
      energyRepository: energy,
      seedParticipants: seed.participants,
      seedReadings: seed.readings,
    });

    const initialTrades = SEED_LEDGER_TRADES.map((e) => ({
      id: e.tradeId,
      listingId: e.listingId,
      buyerId: e.buyerId,
      buyerName: e.buyerName,
      sellerId: e.sellerId,
      sellerName: e.sellerName,
      zoneId: e.zoneId,
      quantityKwh: e.quantityKwh,
      pricePerKwh: e.pricePerKwh,
      totalCredits: e.totalCredits,
      totalCents: e.totalCents,
      unit: e.unit,
      status: 'completed',
      createdAt: e.createdAt,
    }));
    const initialLedger = SEED_LEDGER_TRADES.map((e) => ({ ...e }));

    return {
      energy,
      marketplace,
      operations,
      tradeSeed: { initialTrades, initialLedger },
      tradeService: null,
      pool: null,
    };
  }

  if (config.dataSource === 'mysql') {
    const pool = suppliedPool ?? createMysqlPool(config.db);
    const energy = createMysqlEnergyRepository(pool);
    const marketplace = createMysqlMarketplaceRepository(pool);
    const tradeService = createMysqlTradeService({ pool });
    return { energy, marketplace, operations: null, tradeSeed: null, tradeService, pool };
  }

  throw new Error(
    `Unsupported DATA_SOURCE="${config.dataSource}". Use "mock" or "mysql".`,
  );
}

// Kept for Task 06 callers that only need the energy repository.
export function createRepository(config) {
  return createRepositories(config).energy;
}
