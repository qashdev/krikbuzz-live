import { useEffect, useState } from 'react';
import { api } from './api.js';

const BUCKETS = [['0-5', '0 to 5'], ['6-10', '6 to 10'], ['11+', '11 or more']];

export default function Predict({ last, leaderboard, user, askLogin }) {
  const [mine, setMine] = useState([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const next = last?.nextOver;
  const game = last?.matchOver ? last.game + 1 : last?.game;
  const picked = next && mine.find((p) => p.game === game && p.innings === next.innings && p.over === next.over);

  // Reload when the leaderboard changes, because that is when an over was scored.
  useEffect(() => {
    if (!user) return setMine([]);
    api('/matches/demo/predictions/me').then((d) => setMine(d.predictions)).catch(() => {});
  }, [user, leaderboard]);
  useEffect(() => setError(''), [next?.innings, next?.over]);

  async function pick(bucket) {
    if (!user) return askLogin();
    setSending(true);
    setError('');
    try {
      const { prediction } = await api('/matches/demo/predictions', { innings: next.innings, over: next.over, bucket });
      setMine((list) => [prediction, ...list]);
    } catch (err) { setError(err.message); } finally { setSending(false); }
  }

  return (
    <>
      {next ? (
        <fieldset className="predict" disabled={sending || Boolean(picked)}>
          <legend>How many runs in over {next.over}{next.innings !== last.innings || last.matchOver ? ` of innings ${next.innings}` : ''}?</legend>
          <div className="choices">
            {BUCKETS.map(([bucket, label]) => (
              <button key={bucket} type="button" aria-pressed={picked?.bucket === bucket} onClick={() => pick(bucket)}>{label}</button>
            ))}
          </div>
          <p className="hint">{picked ? 'Your pick is in. Points arrive when the over ends.' : 'Locks when the over starts. 10 points for the right range, 3 for the one next to it.'}</p>
        </fieldset>
      ) : <p className="empty">{last ? 'This is the last over. Predictions open again with the next match.' : 'Predictions open when the match loads.'}</p>}
      <p className="error" role="alert">{error}</p>

      {mine.some((p) => p.points !== null) && (
        <>
          <h3>Your last overs</h3>
          <ul className="mine">
            {mine.filter((p) => p.points !== null).slice(0, 5).map((p) => (
              <li key={`${p.game}-${p.innings}-${p.over}`}>
                <span>Over {p.over}: you said {p.bucket}, {p.actualRuns === null ? 'it was not bowled' : `it went for ${p.actualRuns}`}</span><b>{p.points}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Leaderboard</h3>
      {leaderboard.length ? (
        <table>
          <thead><tr><th scope="col">Fan</th><th scope="col">Right</th><th scope="col">Overs</th><th scope="col">Points</th></tr></thead>
          <tbody>
            {leaderboard.map((row) => (
              <tr key={row.userId} className={row.userId === user?.id ? 'me' : ''}>
                <th scope="row">{row.rank}. {row.name}</th><td>{row.correct}</td><td>{row.predictions}</td><td><b>{row.points}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="empty">No points yet. Predict the next over to go first.</p>}
    </>
  );
}
