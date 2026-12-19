import { createMockEnergyRepository } from './mock/mockEnergyRepository.js';

// Chooses the repository implementation from DATA_SOURCE. The MySQL
// implementation arrives in the database phase and must satisfy the same
// contract documented in mock/mockEnergyRepository.js.
export function createRepository(config) {
  if (config.dataSource === 'mock') {
    return createMockEnergyRepository();
  }
  throw new Error(
    `DATA_SOURCE="${config.dataSource}" is not implemented yet. Set DATA_SOURCE=mock in backend/.env.`,
  );
}
