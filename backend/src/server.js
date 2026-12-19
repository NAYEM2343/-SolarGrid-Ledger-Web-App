import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createRepository } from './repositories/index.js';

const config = loadConfig();
const repository = createRepository(config);
const app = createApp({ repository, config });

app.listen(config.port, () => {
  const note = repository.isDemoData ? ' (demonstration data)' : '';
  console.log(
    `SolarGrid Ledger API listening on http://localhost:${config.port} [${config.dataSource}${note}]`,
  );
});
