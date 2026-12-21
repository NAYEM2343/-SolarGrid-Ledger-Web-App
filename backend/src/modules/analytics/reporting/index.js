import { createMockEnergyRepository } from '../../../repositories/mock/mockEnergyRepository.js';
import { createMockMarketplaceRepository } from '../../../repositories/mock/mockMarketplaceRepository.js';
import { createMockTradeStore } from '../../../repositories/mock/mockTradeStore.js';
import { createMysqlReportingSource } from './mysqlReportingSource.js';
import { createMockReportingSource } from './reporting.mockSource.js';
import { createReportingRouter } from './reporting.routes.js';
import { createReportingService } from './reporting.service.js';
import { createReportingSourceFromRepositories } from './reporting.source.adapter.js';

export {
  createReportingRouter,
  createReportingService,
  createMockReportingSource,
  createMysqlReportingSource,
  createReportingSourceFromRepositories,
};

export function createDefaultReportingRouter({
  repository,
  marketplaceRepository,
  tradeStore,
  tradeService,
  dbPool = null,
  aliasSalt,
  clock = () => new Date(),
} = {}) {
  if (repository?.dataSource === 'mysql' && dbPool) {
    const service = createMysqlReportingSource({
      pool: dbPool,
      now: clock,
      aliasSalt,
    });
    return createReportingRouter({ service, now: clock });
  }

  const energyRepository = repository ?? createMockEnergyRepository();
  const marketRepo =
    marketplaceRepository ?? createMockMarketplaceRepository({ energyRepository, now: clock() });
  const store =
    tradeStore ??
    (tradeService
      ? null
      : createMockTradeStore({
          listingPort: {
            runExclusive: marketRepo.runExclusive,
            read: marketRepo.readRaw,
            write: marketRepo.writeRaw,
          },
        }));
  const source = createReportingSourceFromRepositories({
    energyRepository,
    marketplaceRepository: marketRepo,
    tradeStore: store,
    tradeService,
    clock,
  });
  const service = createReportingService({ source, now: clock, aliasSalt });
  return createReportingRouter({ service, now: clock });
}
