import { config } from './config.js';
import { pool, query, transaction } from './db.js';
import { lineFor, prepareCommentary } from './commentary.js';
import { nextOver, scoreFinishedOver, leaderboard } from './predictions.js';
import { saveSummary } from './summary.js';
import { TEAMS, generateMatch } from './engine.js';
import { scoreAfter, scorecard } from './scoring.js';

// Database row -> the ball object sent over HTTP and WebSocket.
function toBall(r) {
  const ball = {
    type: 'ball', seq: r.seq, matchId: r.match_id, game: r.game,
    innings: r.innings, over: r.over_no, ball: r.ball_no,
    battingTeam: r.batting_team, batter: r.batter, nonStriker: r.non_striker, bowler: r.bowler,
    batRuns: r.bat_runs, extras: r.extras, extraType: r.extra_type, runs: r.bat_runs + r.extras,
    wicket: r.wicket_type !== null, wicketType: r.wicket_type,
    inningsRuns: r.innings_runs, inningsWickets: r.innings_wkts, legalBalls: r.legal_balls,
    target: r.target, inningsOver: r.innings_over, matchOver: r.match_over,
    createdAt: r.created_at.toISOString(),
  };
  return { ...ball, score: scoreAfter(ball), nextOver: nextOver(ball), commentary: lineFor(ball) };
}

export async function seedDemo() {
  await query(
    `INSERT INTO matches (id, title, team_a, team_b) VALUES ('demo', $1, $2, $3) ON CONFLICT DO NOTHING`,
    [`${TEAMS[0].name} vs ${TEAMS[1].name}`, TEAMS[0].name, TEAMS[1].name],
  );
}

export async function getMatch(id) {
  return (await query('SELECT * FROM matches WHERE id = $1', [id])).rows[0] ?? null;
}

export async function ballsSince(matchId, since) {
  const { rows } = await query('SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq', [matchId, since]);
  return rows.map(toBall);
}

export async function currentGameBalls(matchId) {
  const { rows } = await query(
    `SELECT * FROM balls WHERE match_id = $1
       AND game = (SELECT game FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1)
     ORDER BY seq`, [matchId]);
  return rows.map(toBall);
}

const summary = (match, lastBall) => ({
  id: match.id, title: match.title, teams: [match.team_a, match.team_b], status: match.status,
  lastSeq: lastBall?.seq ?? 0, game: lastBall?.game ?? match.game, score: scoreAfter(lastBall),
});

export async function listMatches() {
  const matches = (await query('SELECT * FROM matches ORDER BY id')).rows;
  return Promise.all(matches.map(async (match) => {
    const { rows } = await query('SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1', [match.id]);
    return summary(match, rows[0] && toBall(rows[0]));
  }));
}

export async function matchDetail(match) {
  const balls = await currentGameBalls(match.id);
  return { ...summary(match, balls.at(-1)), firstSeq: balls[0]?.seq ?? 0, scorecard: scorecard(balls) };
}

// Bowls the next ball and saves it. FOR UPDATE locks the match row, so two
// callers can never get the same seq or bowl the same ball twice.
async function saveNextBall(matchId) {
  return transaction(async (db) => {
    const match = (await db.query('SELECT * FROM matches WHERE id = $1 FOR UPDATE', [matchId])).rows[0];
    let { game, next_idx: idx } = match;
    if (idx >= generateMatch(game).length) {
      game++;
      idx = 0;
      await db.query('DELETE FROM balls WHERE match_id = $1 AND game <= $2', [matchId, game - config.keepGames]);
    }
    const b = generateMatch(game)[idx];
    const seq = match.last_seq + 1;
    const { rows } = await db.query(
      `INSERT INTO balls (match_id, seq, game, idx, innings, over_no, ball_no, batting_team, batter,
         non_striker, bowler, bat_runs, extras, extra_type, wicket_type, innings_runs, innings_wkts,
         legal_balls, target, innings_over, match_over)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
      [matchId, seq, game, idx, b.innings, b.over, b.ball, b.battingTeam, b.batter, b.nonStriker, b.bowler,
        b.batRuns, b.extras, b.extraType, b.wicketType, b.inningsRuns, b.inningsWickets, b.legalBalls,
        b.target, b.inningsOver, b.matchOver]);
    await db.query('UPDATE matches SET last_seq = $2, game = $3, next_idx = $4 WHERE id = $1', [matchId, seq, game, idx + 1]);
    const ball = toBall(rows[0]);
    const scored = await scoreFinishedOver(db, ball);
    return { ball, scored, idx };
  });
}

// Balls are saved and sent out one at a time, so fans always get them in order
// even when an admin bowls at the same moment as the timer.
let queue = Promise.resolve();
export function bowl(matchId, broadcast) {
  const result = queue.then(async () => {
    const { ball, scored, idx } = await saveNextBall(matchId);
    broadcast(matchId, ball);
    // Everything below is slower work. It is not awaited, so no ball waits for it.
    prepareCommentary(ball.game, idx + 1);
    afterBall(ball, scored, broadcast).catch((err) => console.error('after-ball work failed:', err.message));
    return ball;
  });
  queue = result.catch(() => {});
  return result;
}

async function afterBall(ball, scored, broadcast) {
  if (scored) broadcast(ball.matchId, { type: 'leaderboard', leaderboard: await leaderboard(ball.matchId) });
  if (ball.inningsOver) {
    const { rows } = await query('SELECT * FROM balls WHERE match_id = $1 AND game = $2 ORDER BY seq', [ball.matchId, ball.game]);
    broadcast(ball.matchId, { type: 'summary', ...(await saveSummary(ball, rows.map(toBall))) });
  }
}

// Only one server may run the timer. Postgres gives the lock to one connection
// and frees it if that server dies, so another instance takes over.
export function startSimulator(broadcast) {
  let leader = null;
  let busy = false;

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if (!leader) {
        const client = await pool.connect();
        const { rows } = await client.query('SELECT pg_try_advisory_lock(20261221) AS won');
        if (!rows[0].won) return client.release();
        client.on('error', () => { leader = null; });
        leader = client;
      }
      await bowl('demo', broadcast);
    } catch (err) {
      console.error('ball failed, will retry:', err.message);
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(tick, config.ballIntervalMs);
  return () => { clearInterval(timer); leader?.release(true); };
}
