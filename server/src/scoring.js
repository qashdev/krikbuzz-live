// Pure scoring rules. The web app imports this same file, so the server and the
// browser can never disagree about the score.

export const isLegal = (ball) => ball.extraType !== 'wide' && ball.extraType !== 'noball';
export const formatOvers = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const runRate = (runs, legalBalls) => (legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0);

// The scoreboard line after one ball.
export function scoreAfter(ball) {
  if (!ball) return null;
  const score = {
    innings: ball.innings,
    battingTeam: ball.battingTeam,
    runs: ball.inningsRuns,
    wickets: ball.inningsWickets,
    overs: formatOvers(ball.legalBalls),
    runRate: runRate(ball.inningsRuns, ball.legalBalls),
    target: ball.target,
  };
  if (ball.target) score.runsNeeded = Math.max(0, ball.target - ball.inningsRuns);
  return score;
}

// The full scorecard, counted from the balls themselves.
export function scorecard(balls) {
  const innings = [];
  for (const b of balls) {
    const card = (innings[b.innings - 1] ??= {
      innings: b.innings, team: b.battingTeam, runs: 0, wickets: 0, legalBalls: 0, extras: 0, batting: {}, bowling: {},
    });
    const newBatter = (name) => (card.batting[name] ??= { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    const batter = newBatter(b.batter);
    newBatter(b.nonStriker);
    const bowler = (card.bowling[b.bowler] ??= { name: b.bowler, balls: 0, runs: 0, wickets: 0 });

    card.runs += b.batRuns + b.extras;
    card.extras += b.extras;
    batter.runs += b.batRuns;
    if (b.extraType !== 'wide') batter.balls++; // a no-ball counts as faced, a wide does not
    if (b.batRuns === 4) batter.fours++;
    if (b.batRuns === 6) batter.sixes++;
    // Byes and leg byes are not charged to the bowler.
    bowler.runs += b.batRuns + (isLegal(b) ? 0 : b.extras);
    if (isLegal(b)) { card.legalBalls++; bowler.balls++; }
    if (b.wicketType) {
      card.wickets++;
      bowler.wickets++;
      batter.out = b.wicketType === 'bowled' ? `b ${b.bowler}` : `${b.wicketType} b ${b.bowler}`;
    }
  }
  return innings.map(({ legalBalls, batting, bowling, ...card }) => ({
    ...card,
    overs: formatOvers(legalBalls),
    runRate: runRate(card.runs, legalBalls),
    batting: Object.values(batting).map((p) => ({ ...p, strikeRate: p.balls ? Number(((p.runs * 100) / p.balls).toFixed(1)) : 0 })),
    bowling: Object.values(bowling).map(({ balls: n, ...p }) => ({ ...p, overs: formatOvers(n), economy: runRate(p.runs, n) })),
  }));
}
