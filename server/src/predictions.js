import { query, transaction } from './db.js';
import { OVERS, generateMatch } from './engine.js';
import { isLegal } from './scoring.js';

export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketFor = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

// 10 for the right bucket, 3 for the one next to it.
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}

// The over fans can predict now, given the latest ball.
export function nextOver(ball) {
  if (!ball || ball.matchOver) return { innings: 1, over: 1 };
  if (ball.inningsOver || (ball.over === OVERS && ball.innings === 1)) return { innings: 2, over: 1 };
  return ball.over < OVERS ? { innings: ball.innings, over: ball.over + 1 } : null;
}

// True until the first ball of that over is bowled.
export function isOpen(lastBall, innings, over) {
  if (!lastBall || lastBall.matchOver) return true;
  if (innings !== lastBall.innings) return innings > lastBall.innings;
  return !lastBall.inningsOver && over > lastBall.over;
}

export async function predict(matchId, userId, { innings, over, bucket }) {
  return transaction(async (db) => {
    // FOR SHARE makes the bowler (FOR UPDATE) wait, so an over cannot start
    // between this check and the insert.
    const match = (await db.query('SELECT game, next_idx FROM matches WHERE id = $1 FOR SHARE', [matchId])).rows[0];
    const lastBall = generateMatch(match.game)[match.next_idx - 1];
    if (!isOpen(lastBall, innings, over)) return { error: 'This over has started, so predictions are locked' };
    const game = lastBall?.matchOver ? match.game + 1 : match.game;
    const { rowCount } = await db.query(
      `INSERT INTO predictions (match_id, game, innings, over_no, user_id, bucket)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`, [matchId, game, innings, over, userId, bucket]);
    if (!rowCount) return { error: 'You have already predicted this over' };
    return { prediction: { game, innings, over, bucket, points: null } };
  });
}

// Runs in the same transaction as the ball that ends the over, so points can
// never be missing or given twice. Returns true if the over ended.
export async function scoreFinishedOver(db, ball) {
  const overDone = isLegal(ball) && ball.legalBalls % 6 === 0;
  if (!overDone && !ball.inningsOver) return false;
  const key = [ball.matchId, ball.game, ball.innings, ball.over];
  const { rows } = await db.query(
    `SELECT sum(bat_runs + extras)::int AS runs FROM balls
     WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no = $4`, key);
  const points = BUCKETS.map((bucket) => pointsFor(bucket, rows[0].runs));
  await db.query(
    `UPDATE predictions SET actual_runs = $5,
       points = CASE bucket WHEN '0-5' THEN $6::int WHEN '6-10' THEN $7::int ELSE $8::int END
     WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no = $4 AND points IS NULL`,
    [...key, rows[0].runs, ...points]);
  // The innings ended early: later overs will never be bowled.
  if (ball.inningsOver) await db.query(
    `UPDATE predictions SET points = 0
     WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no > $4 AND points IS NULL`, key);
  return true;
}

export async function leaderboard(matchId) {
  const { rows } = await query(
    `SELECT u.id, u.name, sum(p.points)::int AS points, count(p.actual_runs)::int AS predictions,
            (count(*) FILTER (WHERE p.points = 10))::int AS correct
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND p.points IS NOT NULL
     GROUP BY u.id ORDER BY points DESC, correct DESC, u.id LIMIT 50`, [matchId]);
  return rows.map(({ id, ...row }, i) => ({ rank: i + 1, userId: Number(id), ...row }));
}

export async function myPredictions(matchId, userId) {
  const { rows } = await query(
    `SELECT game, innings, over_no AS over, bucket, actual_runs AS "actualRuns", points FROM predictions
     WHERE match_id = $1 AND user_id = $2 ORDER BY game DESC, innings DESC, over_no DESC LIMIT 20`, [matchId, userId]);
  return rows;
}
