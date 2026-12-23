import { Fragment } from 'react';

// The score is drawn like a ground's hand-turned scoreboard: white number
// plates on a green board. A plate turns only when its own digit changes.
function Plates({ value, small }) {
  return (
    <span className={small ? 'plates small' : 'plates'} aria-hidden="true">
      {String(value).split('').map((char, i, all) =>
        /\d/.test(char)
          ? <span className="plate" key={`${all.length - i}-${char}`}>{char}</span>
          : <span className="mark" key={`${all.length - i}-mark`}>{char}</span>)}
    </span>
  );
}

export function ballMark(ball) {
  if (ball.wicket) return { text: 'W', kind: 'wicket' };
  const extra = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' }[ball.extraType];
  if (extra) return { text: ball.runs > 1 ? `${ball.runs}${extra}` : extra, kind: 'extra' };
  return { text: String(ball.runs), kind: ball.runs === 6 ? 'six' : ball.runs === 4 ? 'four' : '' };
}

export function describe(ball) {
  if (ball.wicket) return `wicket, ${ball.wicketType}`;
  const kind = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' }[ball.extraType];
  return `${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}${kind ? `, ${kind}` : ''}`;
}

export default function Board({ last, balls, cards, status }) {
  if (!last) return (
    <section className="board" aria-busy={status !== 'offline'} aria-label="Scoreboard">
      <p className="board-note">{status === 'offline' ? 'The score will appear here when you are back online.' : 'Loading the score'}</p>
    </section>
  );
  const { score } = last;
  const card = cards.at(-1);
  const batting = card.batting.filter((p) => !p.out);
  const bowler = card.bowling.find((p) => p.name === last.bowler);
  const over = balls.filter((b) => b.innings === last.innings && b.over === last.over);
  const overDone = last.legalBalls % 6 === 0 && !['wide', 'noball'].includes(last.extraType);
  // Screen readers hear wickets and the end of each over, not every ball.
  const announce = last.wicket || overDone || last.inningsOver
    ? `${last.wicket ? `${last.batter} out, ${last.wicketType}. ` : ''}${score.battingTeam} ${score.runs} for ${score.wickets} after ${score.overs} overs.` : '';

  let chase = `Run rate ${score.runRate}`;
  if (score.target) chase += last.matchOver ? '. Match over, the next one starts now' : `. Need ${score.runsNeeded} from ${120 - last.legalBalls} balls`;
  else if (last.inningsOver) chase += `. Innings over, the target is ${score.runs + 1}`;

  return (
    <section className="board" aria-label="Scoreboard">
      <p className="visually-hidden" aria-live="polite">{announce}</p>
      <div className="board-head">
        <h2>{score.battingTeam}</h2>
        <span className={status === 'live' ? 'state on' : 'state'}>{status === 'live' ? 'Live' : status === 'offline' ? 'Offline' : 'Connecting'}</span>
      </div>
      <p className="visually-hidden">{score.runs} for {score.wickets} in {score.overs} overs</p>
      <div className="figures">
        <Plates value={`${score.runs}/${score.wickets}`} />
        <div className="overs"><Plates value={score.overs} small /><span aria-hidden="true">overs</span></div>
      </div>
      <p className="board-note">{chase}</p>

      <dl className="crease">
        {batting.map((p) => (
          <Fragment key={p.name}><dt>{p.name}</dt><dd>{p.runs} <small>({p.balls})</small></dd></Fragment>
        ))}
        {bowler && <><dt className="bowler">{bowler.name}</dt><dd className="bowler">{bowler.wickets}/{bowler.runs} <small>({bowler.overs})</small></dd></>}
      </dl>

      <div className="over">
        <span>Over {last.over}</span>
        <ol aria-label={`Balls in over ${last.over}`}>
          {over.map((b) => { const m = ballMark(b); return <li key={b.seq} className={`dot ${m.kind}`} aria-label={describe(b)}>{m.text}</li>; })}
        </ol>
      </div>
    </section>
  );
}
