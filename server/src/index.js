import { config } from './config.js';
import { startServer } from './server.js';

const app = await startServer({ port: config.port });
console.log(`Krikbuzz Live server on http://localhost:${app.port}`);

for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => app.close().finally(() => process.exit(0)));
