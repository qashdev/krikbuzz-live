import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { authRouter, requireAdmin, requireAuth } from './auth.js';
import { answer } from './ask.js';
import { isAbusive, recentMessages, saveMessage, takeSlot, addWait } from './chat.js';
import { ballsSince, bowl, currentGameBalls, getMatch, listMatches, matchDetail } from './matches.js';
import { OVERS } from './engine.js';
import { BUCKETS, leaderboard, myPredictions, predict } from './predictions.js';
import { latestSummary } from './summary.js';

const WEB = fileURLToPath(new URL('../../web/dist', import.meta.url));

// Fan questions per IP address, because asking does not need a login.
const asked = new Map();
setInterval(() => asked.clear(), 60_000).unref();

export function createApp(broadcast) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback'); // Caddy on the same machine passes the real IP
  app.use((req, res, next) => {
    // Any site may call the API. That is safe because login uses a token header, not a cookie.
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'X-Content-Type-Options': 'nosniff' });
    return req.method === 'OPTIONS' ? res.sendStatus(204) : next();
  });
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRouter);

  app.get('/api/matches', async (req, res) => res.json({ matches: await listMatches() }));

  // Every /api/matches/:id route gets req.match, or a 404.
  app.param('id', async (req, res, next, id) => {
    req.match = await getMatch(id);
    if (!req.match) return res.status(404).json({ error: 'Match not found' });
    next();
  });

  app.get('/api/matches/:id', async (req, res) => res.json({ match: await matchDetail(req.match) }));

  app.get('/api/matches/:id/balls', async (req, res) => {
    const since = Number(req.query.since ?? 0);
    if (!Number.isInteger(since) || since < 0 || since > 2147483647)
      return res.status(400).json({ error: 'since must be a whole number, 0 or more' });
    res.json({ balls: await ballsSince(req.match.id, since) });
  });

  // Bowls 1 to 6 balls right away.
  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    const count = req.body?.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 6)
      return res.status(400).json({ error: 'count must be 1 to 6' });
    const balls = [];
    for (let i = 0; i < count; i++) balls.push(await bowl(req.match.id, broadcast));
    res.json({ balls });
  });

  app.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
    const { innings, over, bucket } = req.body ?? {};
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > OVERS || !BUCKETS.includes(bucket))
      return res.status(400).json({ error: `innings must be 1 or 2, over 1 to ${OVERS}, bucket one of ${BUCKETS.join(', ')}` });
    const result = await predict(req.match.id, req.user.id, { innings, over, bucket });
    res.status(result.error ? 409 : 201).json(result);
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, async (req, res) =>
    res.json({ predictions: await myPredictions(req.match.id, req.user.id) }));

  app.get('/api/matches/:id/leaderboard', async (req, res) => res.json({ leaderboard: await leaderboard(req.match.id) }));

  app.get('/api/matches/:id/chat', async (req, res) => res.json({ messages: await recentMessages(req.match.id) }));

  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 280) return res.status(400).json({ error: 'Message must be 1 to 280 characters' });
    if (!takeSlot(req.user.id)) return res.status(429).json({ error: 'Slow down: 5 messages every 10 seconds' });
    const started = Date.now();
    const abusive = await isAbusive(text);
    addWait(req.user.id, Date.now() - started);
    if (abusive) return res.status(422).json({ error: 'Message blocked: keep the chat friendly' });
    const message = await saveMessage(req.match.id, req.user, text);
    broadcast(req.match.id, message);
    res.status(201).json({ message });
  });

  app.post('/api/matches/:id/ask', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 300) return res.status(400).json({ error: 'Question must be 1 to 300 characters' });
    const count = (asked.get(req.ip) ?? 0) + 1;
    asked.set(req.ip, count);
    if (count > 30) return res.status(429).json({ error: 'Too many questions. Try again in a minute' });
    res.json(await answer(question, await currentGameBalls(req.match.id)));
  });

  app.get('/api/matches/:id/summary', async (req, res) => res.json({ summary: await latestSummary(req.match.id) }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // The built web app, on the same address as the API and the WebSocket.
  if (existsSync(WEB)) {
    app.use('/assets', express.static(`${WEB}/assets`, { immutable: true, maxAge: '1y' }));
    app.use(express.static(WEB, { cacheControl: false }));
    app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: WEB, cacheControl: false }));
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}
