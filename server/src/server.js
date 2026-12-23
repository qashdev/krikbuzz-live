import http from 'node:http';
import { createApp } from './app.js';
import { seedAdmin } from './auth.js';
import { migrate, pool } from './db.js';
import { createBus } from './bus.js';
import { loadCommentary, prepareCommentary } from './commentary.js';
import { createHub } from './hub.js';
import { getMatch, seedDemo, startSimulator } from './matches.js';

export async function startServer({ port, simulate = true }) {
  await migrate();
  await seedAdmin();
  await seedDemo();
  await loadCommentary();
  const demo = await getMatch('demo');
  if (simulate) prepareCommentary(demo.game, demo.next_idx);

  const server = http.createServer();
  const hub = createHub(server);
  const bus = await createBus(hub.deliver);
  server.on('request', createApp(bus.publish));
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, resolve));
  const stopSimulator = simulate ? startSimulator(bus.publish) : () => {};

  return {
    port: server.address().port,
    broadcast: bus.publish,
    async close() {
      stopSimulator();
      hub.close();
      await bus.close();
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
      await pool.end();
    },
  };
}
