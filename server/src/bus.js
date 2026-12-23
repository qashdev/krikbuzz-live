import { createClient } from 'redis';
import { config } from './config.js';

const CHANNEL = 'krikbuzz';

// Carries messages from the instance that made them to every instance's fans.
// With one instance there is no Redis and messages go straight to the hub.
export async function createBus(deliver) {
  if (!config.redisUrl) return { publish: deliver, close: async () => {} };

  const publisher = createClient({ url: config.redisUrl });
  const subscriber = publisher.duplicate();
  for (const client of [publisher, subscriber]) client.on('error', (err) => console.error('redis:', err.message));
  await Promise.all([publisher.connect(), subscriber.connect()]);
  await subscriber.subscribe(CHANNEL, (text) => {
    const { matchId, message } = JSON.parse(text);
    deliver(matchId, message);
  });

  return {
    publish(matchId, message) {
      publisher.publish(CHANNEL, JSON.stringify({ matchId, message })).catch((err) => {
        console.error('redis publish failed, sending to local fans only:', err.message);
        deliver(matchId, message);
      });
    },
    close: async () => { publisher.destroy(); subscriber.destroy(); },
  };
}
