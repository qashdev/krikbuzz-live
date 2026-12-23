import { query } from './db.js';
import { runLookup } from './ask.js';
import { askLLM } from './llm.js';

const SYSTEM = `You write a short summary of one cricket innings. The input is a list of true facts.
Return a headline of at most 12 words and exactly 3 highlights, each one sentence. Use only these facts. Copy every number and name exactly and add nothing else.`;
const SCHEMA = {
  type: 'OBJECT',
  properties: { headline: { type: 'STRING' }, highlights: { type: 'ARRAY', items: { type: 'STRING' }, minItems: 3, maxItems: 3 } },
  required: ['headline', 'highlights'],
};

const numbers = (text) => text.match(/\d+(\.\d+)?/g) ?? [];

// Every number the AI wrote must be somewhere in the facts it was given.
export function isGrounded(result, facts) {
  const allowed = new Set(numbers(facts.join(' ')));
  const texts = [result?.headline, ...(Array.isArray(result?.highlights) ? result.highlights : [])];
  return texts.length === 4 && texts.every((t) => typeof t === 'string' && t.length > 0 && t.length < 220 && numbers(t).every((n) => allowed.has(n)));
}

export async function saveSummary(ball, gameBalls) {
  const balls = gameBalls.filter((b) => b.innings === ball.innings);
  const lookup = (name) => runLookup({ lookup: name }, balls);
  const facts = ['score', 'top_scorer', 'best_bowler', 'biggest_over', 'boundaries', ...(ball.matchOver ? ['result'] : [])].map(lookup).filter(Boolean);

  const result = await askLLM({ system: SYSTEM, input: { facts }, schema: SCHEMA, timeoutMs: 10_000 });
  const summary = isGrounded(result, facts)
    ? { headline: result.headline, highlights: result.highlights, source: 'ai' }
    : { headline: ball.matchOver ? lookup('result') : facts[0], highlights: facts.slice(1, 4), source: 'template' };
  await query(
    `INSERT INTO innings_summaries (match_id, game, innings, headline, highlights, source)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [ball.matchId, ball.game, ball.innings, summary.headline, JSON.stringify(summary.highlights), summary.source]);
  return { game: ball.game, innings: ball.innings, ...summary };
}

export async function latestSummary(matchId) {
  const { rows } = await query(
    `SELECT game, innings, headline, highlights, source FROM innings_summaries
     WHERE match_id = $1 ORDER BY game DESC, innings DESC LIMIT 1`, [matchId]);
  return rows[0] ?? null;
}
