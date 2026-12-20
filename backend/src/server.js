import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createRepositories } from './repositories/index.js';

const config = loadConfig();
const { energy: repository, marketplace: marketplaceRepository } = createRepositories(config);
const app = createApp({ repository, marketplaceRepository, config });

app.listen(config.port, () => {
  const note = repository.isDemoData ? ' (demonstration data)' : '';
  console.log(
    `SolarGrid Ledger API listening on http://localhost:${config.port} [${config.dataSource}${note}]`,
  );
});
