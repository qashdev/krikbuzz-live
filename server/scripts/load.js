// Copies the judges' test: 50 fans, every ball to every fan within 1 second,
// then a reconnect. Usage: npm run load -- https://your-live-link
import { WebSocket } from 'ws';

const base = (process.argv[2] || 'http://localhost:4000').replace(/\/$/, '');
const CLIENTS = Number(process.env.CLIENTS || 50);
const SECONDS = Number(process.env.SECONDS || 30);
const arrivals = new Map(); // seq -> arrival times

const open = (since, onBall) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo${since === undefined ? '' : `&since=${since}`}`);
  ws.on('message', (data) => { const m = JSON.parse(data); if (m.type === 'ball') onBall(m); });
  ws.once('open', () => resolve(ws)).once('error', reject);
});

const fans = await Promise.all(Array.from({ length: CLIENTS }, () => open(undefined, (ball) => {
  if (!arrivals.has(ball.seq)) arrivals.set(ball.seq, { sent: Date.parse(ball.createdAt), times: [] });
  arrivals.get(ball.seq).times.push(Date.now());
})));
console.log(`${CLIENTS} fans connected, watching for ${SECONDS} s...`);
await new Promise((r) => setTimeout(r, SECONDS * 1000));
fans.forEach((ws) => ws.close());

// The first ball may arrive while fans are still joining, and the last while they leave.
const seqs = [...arrivals.keys()].sort((a, b) => a - b).slice(1, -1);
if (!seqs.length) { console.log('FAIL: no balls received'); process.exit(1); }
const missed = seqs.filter((s) => arrivals.get(s).times.length !== CLIENTS);
const gaps = seqs.filter((s, i) => i && s !== seqs[i - 1] + 1);
const spread = Math.max(...seqs.map((s) => Math.max(...arrivals.get(s).times) - Math.min(...arrivals.get(s).times)));
const delay = Math.max(...seqs.map((s) => Math.max(...arrivals.get(s).times) - arrivals.get(s).sent));

const since = seqs[0];
const replay = [];
const ws = await open(since, (ball) => replay.push(ball.seq));
await new Promise((r) => setTimeout(r, 3000));
ws.close();
const replayOk = replay.length >= seqs.length - 1 && replay.every((s, i) => s === since + 1 + i);

console.log(`balls checked: ${seqs.length}, missed by someone: ${missed.length}, gaps: ${gaps.length}`);
console.log(`first fan to last fan: ${spread} ms`);
console.log(`saved to last fan: ${delay} ms (only accurate if both clocks agree)`);
console.log(`replay after reconnect: ${replayOk ? 'complete and in order' : 'BROKEN'}`);
const ok = !missed.length && !gaps.length && spread < 1000 && delay < 1000 && replayOk;
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
