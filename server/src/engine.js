// Pure cricket rules: no database, no clock. The same game number always gives
// the same match, so a restart can carry on and AI commentary can be reused.

import { createHash } from 'node:crypto';
import { isLegal } from './scoring.js';

export const TEAMS = [
  { name: 'Mumbai Mariners', players: ['Arjun Rane', 'Dev Kulkarni', 'Kabir Sawant', 'Rohan Desai', 'Ishaan Patil', 'Neel Joshi', 'Samar Shaikh', 'Varun Naik', 'Tejas More', 'Imran Qureshi', 'Yash Gawde'] },
  { name: 'Delhi Defenders', players: ['Karan Malhotra', 'Vihaan Sethi', 'Aman Chauhan', 'Raghav Bedi', 'Zaid Ansari', 'Nikhil Tomar', 'Harsh Vardhan', 'Manav Gill', 'Farhan Ali', 'Lakshay Rawat', 'Dhruv Saini'] },
];
export const OVERS = 20;
export const SCRIPTS = 4; // different matches before the loop repeats

// Kept in the environment because the repo is public: without it, anyone could
// run this file and know the next over before predicting it.
const SEED = createHash('sha256').update(process.env.MATCH_SEED || 'local').digest().readInt32LE(0);

// mulberry32: a small random generator that can be seeded (Math.random cannot).
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(random, options) {
  let r = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of options) if ((r -= weight) < 0) return value;
  return options[0][0];
}

const OUTCOMES = [[0, 33], [1, 33], [2, 8], [3, 1], [4, 11], [6, 5], ['wicket', 5], ['wide', 3], ['noball', 0.7], ['bye', 0.5], ['legbye', 1]];
const WICKETS = [['caught', 60], ['bowled', 25], ['lbw', 11], ['stumped', 4]];

function delivery(random) {
  const outcome = pick(random, OUTCOMES);
  const ball = { batRuns: 0, extras: 0, extraType: null, wicketType: null };
  if (typeof outcome === 'number') return { ...ball, batRuns: outcome };
  if (outcome === 'wicket') return { ...ball, wicketType: pick(random, WICKETS) };
  if (outcome === 'noball') return { ...ball, extras: 1, extraType: 'noball', batRuns: pick(random, [[0, 5], [1, 3], [4, 2]]) };
  return { ...ball, extras: 1, extraType: outcome };
}

function playInnings(random, innings, batting, bowling, target) {
  const balls = [];
  let runs = 0, wickets = 0, legal = 0, nextIn = 2;
  let [striker, nonStriker] = batting.players;

  while (true) {
    const over = Math.floor(legal / 6) + 1;
    const ball = {
      innings, over,
      battingTeam: batting.name,
      batter: striker,
      nonStriker,
      bowler: bowling.players[6 + ((over - 1) % 5)], // five bowlers, four overs each
      ...delivery(random),
    };
    runs += ball.batRuns + ball.extras;
    if (isLegal(ball)) legal++;
    const overDone = isLegal(ball) && legal % 6 === 0;

    // Batters swap ends when they run an odd number. The wide or no-ball
    // penalty run is not one they ran.
    const ran = ball.batRuns + (['bye', 'legbye'].includes(ball.extraType) ? ball.extras : 0);
    if (ran % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    if (ball.wicketType) {
      wickets++;
      striker = batting.players[nextIn++];
    }
    if (overDone) [striker, nonStriker] = [nonStriker, striker];

    const inningsOver = wickets === 10 || legal === OVERS * 6 || (target !== null && runs >= target);
    balls.push({
      ...ball,
      ball: legal - (over - 1) * 6,
      inningsRuns: runs, inningsWickets: wickets, legalBalls: legal,
      target, inningsOver,
      matchOver: inningsOver && innings === 2,
    });
    if (inningsOver) return balls;
  }
}

const cache = new Map();

// Every ball of one full match, in order.
export function generateMatch(game) {
  const script = game % SCRIPTS;
  if (!cache.has(script)) {
    const random = seededRandom(SEED + script);
    const [first, second] = script % 2 ? [TEAMS[1], TEAMS[0]] : TEAMS;
    const one = playInnings(random, 1, first, second, null);
    cache.set(script, [...one, ...playInnings(random, 2, second, first, one.at(-1).inningsRuns + 1)]);
  }
  return cache.get(script);
}
