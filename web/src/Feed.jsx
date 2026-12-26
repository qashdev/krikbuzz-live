import { useState } from 'react';
import { ballMark, describe } from './Board.jsx';

export default function Feed({ balls, summary }) {
  const [shown, setShown] = useState(30);
  if (!balls.length) return <p className="empty">Commentary will appear here with the first ball.</p>;
  // The summary stays up until the next innings ends, which can be a match later.
  const isOld = summary && summary.game !== balls.at(-1).game;
  const list = balls.slice(-shown).reverse();
  return (
    <>
      {summary && (
        <article className="summary">
          <h3>{isOld ? 'Last match: ' : ''}{summary.headline}</h3>
          <ul>{summary.highlights.map((text) => <li key={text}>{text}</li>)}</ul>
          <small>{summary.source === 'ai' ? 'Written by AI from the scorecard' : 'From the scorecard'}, {isOld ? 'last match, ' : ''}innings {summary.innings}</small>
        </article>
      )}
      <ol className="feed">
        {list.map((b) => {
          const mark = ballMark(b);
          return (
            <li key={b.seq} className={mark.kind}>
              <span className="when">{b.over - 1}.{b.ball}</span>
              <span className={`dot ${mark.kind}`} aria-label={describe(b)}>{mark.text}</span>
              <p>{b.commentary.text}</p>
            </li>
          );
        })}
      </ol>
      {balls.length > shown && <button className="more" onClick={() => setShown(shown + 60)}>Show older balls</button>}
    </>
  );
}
