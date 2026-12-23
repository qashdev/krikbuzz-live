import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMatch, OVERS, SCRIPTS } from '../src/engine.js';
import { formatOvers, isLegal, runRate, scorecard } from '../src/scoring.js';

test('overs count legal balls only, and run rate uses them', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(runRate(0, 0), 0);
  assert.equal(runRate(20, 15), 8);
});

test('hand-checked over: wide, no-ball four, leg bye, wicket', () => {
  const base = { innings: 1, battingTeam: 'A', batter: 'X', nonStriker: 'Y', bowler: 'Z', batRuns: 0, extras: 0, extraType: null, wicketType: null };
  const [card] = scorecard([
    { ...base, batRuns: 4 },
    { ...base, extras: 1, extraType: 'wide' },
    { ...base, batRuns: 4, extras: 1, extraType: 'noball' },
    { ...base, extras: 1, extraType: 'legbye' },
    { ...base, wicketType: 'bowled' },
  ]);
  assert.deepEqual([card.runs, card.wickets, card.overs, card.extras], [11, 1, '0.3', 3]);
  assert.deepEqual([card.batting[0].runs, card.batting[0].balls, card.batting[0].out], [8, 4, 'bowled b Z']);
  assert.deepEqual([card.bowling[0].runs, card.bowling[0].wickets, card.bowling[0].overs], [10, 1, '0.3']);
});

for (let game = 0; game < SCRIPTS; game++) {
  test(`script ${game} is a valid match`, () => {
    const balls = generateMatch(game);
    assert.equal(balls.filter((b) => b.matchOver).length, 1);
    assert.ok(balls.at(-1).matchOver);
    for (const innings of [1, 2]) {
      const list = balls.filter((b) => b.innings === innings);
      let runs = 0, wickets = 0, legal = 0;
      const out = new Set();
      for (const b of list) {
        assert.ok(!out.has(b.batter) && !out.has(b.nonStriker), 'a dismissed batter is back');
        assert.notEqual(b.batter, b.nonStriker);
        runs += b.batRuns + b.extras;
        if (isLegal(b)) legal++;
        if (b.wicketType) { wickets++; out.add(b.batter); }
        assert.deepEqual([b.inningsRuns, b.inningsWickets, b.legalBalls], [runs, wickets, legal]);
        assert.ok(b.ball >= 0 && b.ball <= 6);
      }
      assert.ok(legal <= OVERS * 6 && wickets <= 10);
      const card = scorecard(balls)[innings - 1];
      assert.equal(card.runs, runs);
      assert.equal(card.batting.reduce((s, p) => s + p.runs, 0) + card.extras, runs);
      for (const p of card.bowling) assert.ok(parseFloat(p.overs) <= 4);
    }
  });
}
