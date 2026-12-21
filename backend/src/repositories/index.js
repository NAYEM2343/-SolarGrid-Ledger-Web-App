import { createMysqlPool } from '../config/db.js';
import { createMockEnergyRepository } from './mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from './mock/mockMarketplaceRepository.js';
import { createMysqlEnergyRepository } from './mysql/mysqlEnergyRepository.js';
import { createMysqlMarketplaceRepository } from './mysql/mysqlMarketplaceRepository.js';
import { createMysqlTradeService } from './mysql/mysqlTradeRepository.js';

/**
 * Chooses repository implementations strictly from DATA_SOURCE.
 * Never silently falls back to mock data when DATA_SOURCE=mysql.
 */
export function createRepositories(config, { now = new Date(), pool: suppliedPool } = {}) {
  if (config.dataSource === 'mock') {
    const energy = createMockEnergyRepository();
    const marketplace = createMockMarketplaceRepository({ energyRepository: energy, now });
    return { energy, marketplace, tradeService: null, pool: null };
  }

  if (config.dataSource === 'mysql') {
    const pool = suppliedPool ?? createMysqlPool(config.db);
    const energy = createMysqlEnergyRepository(pool);
    const marketplace = createMysqlMarketplaceRepository(pool);
    const tradeService = createMysqlTradeService({ pool });
    return { energy, marketplace, tradeService, pool };
  }

  throw new Error(
    `Unsupported DATA_SOURCE="${config.dataSource}". Use "mock" or "mysql".`,
  );
}

// Kept for Task 06 callers that only need the energy repository.
export function createRepository(config) {
  return createRepositories(config).energy;
}
