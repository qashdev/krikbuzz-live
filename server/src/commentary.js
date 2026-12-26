import { createHash } from 'node:crypto';
import { config } from './config.js';
import { query } from './db.js';
import { TEAMS, generateMatch } from './engine.js';
import { askLLM } from './llm.js';

const AHEAD = 30; // balls prepared before they are bowled, about 75 seconds
const lines = new Map(); // fact key -> AI line
const PLAYERS = TEAMS.flatMap((team) => team.players);

// The only facts the AI is given about a ball.
function facts(ball) {
  let result = `${ball.batRuns} run${ball.batRuns === 1 ? '' : 's'} off the bat`;
  if (ball.batRuns === 0) result = 'no run';
  if (ball.batRuns === 4 || ball.batRuns === 6) result = `${ball.batRuns === 4 ? 'FOUR' : 'SIX'} off the bat`;
  if (ball.wicketType) result = `OUT, ${ball.wicketType}`;
  if (ball.extraType === 'wide') result = 'wide, one extra run';
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') result = ball.extraType === 'bye' ? 'one bye' : 'one leg bye';
  if (ball.extraType === 'noball') result = `no-ball, plus ${result}`;
  return { bowler: ball.bowler, batter: ball.batter, result };
}

// The place in the innings is part of the key, so two dot balls by the same
// bowler get two different lines.
const factKey = (ball) => createHash('sha1')
  .update(JSON.stringify([facts(ball), ball.innings, ball.over, ball.ball, ball.inningsRuns])).digest('hex');

function template(ball) {
  const { bowler, batter, result } = facts(ball);
  return `${bowler} to ${batter}: ${result}.`;
}

export function lineFor(ball) {
  const text = lines.get(factKey(ball));
  return text ? { text, source: 'ai' } : { text: template(ball), source: 'template' };
}

// The AI's line is only used if it agrees with the ball. Anything else is
// thrown away and the plain template line is shown.
export function isFaithful(text, ball) {
  if (typeof text !== 'string' || text.length < 10 || text.length > 160 || text.includes('\n')) return false;
  if (/\d/.test(text)) return false; // the line needs no figures, so none are allowed
  const says = (pattern) => new RegExp(`\\b(${pattern})\\b`, 'i').test(text);
  if (says('fifty|hundred|century|hat-?trick|milestone|debut|record')) return false;
  if (says('six|maximum') && ball.batRuns !== 6) return false;
  if (says('four') && ball.batRuns !== 4) return false;
  if (says('boundary') && ![4, 6].includes(ball.batRuns)) return false;
  if (says('out|wicket|bowled|caught|lbw|stumped|dismissed|departs') && !ball.wicketType) return false;
  if (ball.wicketType && !says('out|wicket|gone|departs|dismissed|falls|caught|bowled|lbw|stumped')) return false;
  for (const kind of ['caught', 'bowled', 'lbw', 'stumped']) if (says(kind) && ball.wicketType !== kind) return false;
  if (says('wide') && ball.extraType !== 'wide') return false;
  const allowed = `${ball.batter} ${ball.bowler}`.toLowerCase();
  return PLAYERS.every((name) => name.split(' ').every((part) => !says(part) || allowed.includes(part.toLowerCase())));
}

export async function loadCommentary() {
  for (const row of (await query('SELECT * FROM commentary')).rows) lines.set(row.fact_key, row.text);
}

const SYSTEM = `You write live cricket commentary. For each ball in the list, write one lively sentence of at most 18 words.
Use only that ball's facts. Name the batter or bowler. Never use digits, scores, totals, milestones, crowd or weather details, or where the ball went.
For a wicket, say it is out and use only the way of getting out that is given. Vary the wording from line to line. Return one line per ball with the same id.`;
const SCHEMA = {
  type: 'ARRAY',
  items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, text: { type: 'STRING' } }, required: ['id', 'text'] },
};

let running = false;
const tries = new Map(); // fact key -> times the AI has been asked

// Writes lines for upcoming balls in the background, so the line is already
// there when the ball is bowled and the live feed never waits for the AI.
export async function prepareCommentary(game, idx) {
  if (running) return;
  const upcoming = [...generateMatch(game).slice(idx), ...generateMatch(game + 1)].slice(0, AHEAD * 2);
  const isMissing = (ball) => !lines.has(factKey(ball)) && (tries.get(factKey(ball)) ?? 0) < 3;
  if (!upcoming.slice(0, AHEAD).some(isMissing)) return;
  const batch = [...new Map(upcoming.filter(isMissing).map((ball) => [factKey(ball), ball])).values()];

  running = true;
  try {
    const result = await askLLM({
      system: SYSTEM, schema: SCHEMA, timeoutMs: 45_000, background: true,
      input: batch.map((ball, id) => ({ id, ...facts(ball) })),
    });
    if (Array.isArray(result)) for (const ball of batch) tries.set(factKey(ball), (tries.get(factKey(ball)) ?? 0) + 1);
    for (const { id, text } of Array.isArray(result) ? result : []) {
      const ball = batch[id];
      if (!ball || !isFaithful(text, ball)) continue;
      await query('INSERT INTO commentary (fact_key, text) VALUES ($1, $2) ON CONFLICT DO NOTHING', [factKey(ball), text.trim()]);
      lines.set(factKey(ball), text.trim());
    }
  } catch (err) {
    console.error('commentary batch failed:', err.message);
  } finally {
    // A short rest, so lines that keep failing cannot use up the AI quota.
    setTimeout(() => { running = false; }, config.aiRestMs).unref();
  }
}
