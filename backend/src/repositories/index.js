import { createMockEnergyRepository } from './mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from './mock/mockMarketplaceRepository.js';

// Chooses repository implementations from DATA_SOURCE. The MySQL
// implementations arrive in the database phase and must satisfy the same
// contracts documented in mock/mockEnergyRepository.js and
// mock/mockMarketplaceRepository.js.
export function createRepositories(config, { now = new Date() } = {}) {
  if (config.dataSource === 'mock') {
    const energy = createMockEnergyRepository();
    const marketplace = createMockMarketplaceRepository({ energyRepository: energy, now });
    return { energy, marketplace };
  }
  throw new Error(
    `DATA_SOURCE="${config.dataSource}" is not implemented yet. Set DATA_SOURCE=mock in backend/.env.`,
  );
}

// Kept for Task 06 callers that only need the energy repository.
export function createRepository(config) {
  return createRepositories(config).energy;
}
