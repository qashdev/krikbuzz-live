import { WebSocketServer, WebSocket } from 'ws';
import { ballsSince, getMatch } from './matches.js';

const MAX_BACKLOG_BYTES = 1_000_000;

export function createHub(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const rooms = new Map(); // matchId -> { clients, lastSeq, queue }

  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const refuse = (status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') return refuse('404 Not Found');
      const match = await getMatch(url.searchParams.get('matchId') ?? '');
      if (!match) return refuse('404 Not Found');
      // Without "since" a fan starts from the next live ball.
      const raw = url.searchParams.get('since');
      const since = raw === null || raw === '' ? match.last_seq : Number(raw);
      if (!Number.isInteger(since) || since < 0 || since > 2147483647) return refuse('400 Bad Request');
      wss.handleUpgrade(req, socket, head, (ws) => join(ws, match, since));
    } catch (err) {
      console.error('websocket upgrade failed:', err.message);
      refuse('500 Internal Server Error');
    }
  });

  // Replay without gaps or repeats:
  // 1. join the room first, holding live balls in "waiting"
  // 2. read the missed balls from the database and send them
  // 3. send the held balls that the database read did not include
  // Reading first and joining after would lose a ball bowled in between.
  async function join(ws, match, since) {
    const matchId = match.id;
    const client = { ws, lastSeq: since, waiting: [], alive: true };
    if (!rooms.has(matchId)) rooms.set(matchId, { clients: new Set(), lastSeq: match.last_seq, queue: Promise.resolve() });
    const room = rooms.get(matchId);
    room.clients.add(client);
    ws.on('close', () => {
      room.clients.delete(client);
      if (!room.clients.size && rooms.get(matchId) === room) rooms.delete(matchId);
    });
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => { client.alive = true; });
    try {
      for (const ball of await ballsSince(matchId, since)) sendBall(client, ball, JSON.stringify(ball));
      for (const { ball, text } of client.waiting) sendBall(client, ball, text);
      client.waiting = null; // live from here on
    } catch (err) {
      console.error('replay failed:', err.message);
      ws.close(1011, 'replay failed'); // the client reconnects with its last seq
    }
  }

  function sendBall(client, ball, text) {
    if (ball.seq <= client.lastSeq || client.ws.readyState !== WebSocket.OPEN) return;
    client.lastSeq = ball.seq;
    client.ws.send(text);
  }

  // Called for every message, whichever server instance it came from.
  function deliver(matchId, message) {
    const room = rooms.get(matchId);
    if (!room) return;
    if (message.type !== 'ball') return sendToAll(room, message);
    room.queue = room.queue.then(async () => {
      if (message.seq <= room.lastSeq) return;
      // A jump in seq means Redis dropped or reordered a ball. The database has it.
      const balls = message.seq === room.lastSeq + 1 ? [message] : await ballsSince(matchId, room.lastSeq);
      for (const ball of balls) sendToAll(room, ball);
      room.lastSeq = balls.at(-1)?.seq ?? room.lastSeq;
    }).catch((err) => console.error('delivery failed, next ball will fill the gap:', err.message));
  }

  function sendToAll(room, message) {
    const text = JSON.stringify(message); // built once, not once per fan
    for (const client of room.clients) {
      // One very slow phone must not fill the server's memory. It reconnects and replays.
      if (client.ws.bufferedAmount > MAX_BACKLOG_BYTES) client.ws.terminate();
      else if (message.type !== 'ball') { if (client.ws.readyState === WebSocket.OPEN) client.ws.send(text); }
      else if (client.waiting) client.waiting.push({ ball: message, text });
      else sendBall(client, message, text);
    }
  }

  // Finds dead connections, for example a phone that lost signal.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) for (const client of room.clients) {
      if (!client.alive) client.ws.terminate();
      else { client.alive = false; client.ws.ping(); }
    }
  }, 30_000);

  return {
    deliver,
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
