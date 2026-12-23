import { useEffect, useMemo, useState } from 'react';
import { scorecard } from '../../server/src/scoring.js';
import { api, getToken, setToken } from './api.js';
import { useMatch } from './useMatch.js';
import Board from './Board.jsx';
import Feed from './Feed.jsx';
import Scorecard from './Scorecard.jsx';
import Predict from './Predict.jsx';
import Chat from './Chat.jsx';
import Ask from './Ask.jsx';
import LoginDialog from './LoginDialog.jsx';

const wideQuery = window.matchMedia('(min-width: 960px)');

export default function App() {
  const match = useMatch();
  const [user, setUser] = useState(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [wide, setWide] = useState(wideQuery.matches);
  const [tab, setTab] = useState('live');
  const cards = useMemo(() => scorecard(match.balls), [match.balls]);
  const last = match.balls.at(-1);

  useEffect(() => {
    const change = () => setWide(wideQuery.matches);
    wideQuery.addEventListener('change', change);
    if (getToken()) api('/auth/me').then((d) => setUser(d.user)).catch((err) => { if (err.status === 401) setToken(null); });
    return () => wideQuery.removeEventListener('change', change);
  }, []);

  const signOut = () => { setToken(null); setUser(null); };
  const askLogin = () => setLoginOpen(true);

  const panels = {
    live: ['Live', <Feed balls={match.balls} summary={match.summary} />],
    scorecard: ['Scorecard', <Scorecard cards={cards} />],
    predict: ['Predict', <Predict last={last} leaderboard={match.leaderboard} user={user} askLogin={askLogin} />],
    chat: ['Chat', <Chat messages={match.chat} user={user} askLogin={askLogin} />],
    ask: ['Ask', <Ask />],
  };
  // On a wide screen the live feed has its own column, so it needs no tab.
  const tabs = Object.keys(panels).filter((id) => !wide || id !== 'live');
  const current = tabs.includes(tab) ? tab : 'predict';

  function moveTab(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length];
    setTab(next);
    document.getElementById(`tab-${next}`).focus();
  }

  return (
    <>
      <header className="top">
        <h1>Krikbuzz Live</h1>
        {user
          ? <button className="plain" onClick={signOut}>Log out {user.name}</button>
          : <button className="plain" onClick={askLogin}>Log in</button>}
      </header>

      {match.status === 'offline' && (
        <p className="offline" role="status">
          {last ? 'Offline. Showing the last score we have. Missed balls will load when you reconnect.' : `${match.error ?? 'Connection lost.'} Trying again.`}
        </p>
      )}

      <main>
        <div className="left">
          <Board last={last} balls={match.balls} cards={cards} status={match.status} />
          {wide && <section className="panel" aria-label="Live commentary">{panels.live[1]}</section>}
        </div>
        <div className="right">
          <div className="tabs" role="tablist" aria-label="Match sections" onKeyDown={moveTab}>
            {tabs.map((id) => (
              <button key={id} id={`tab-${id}`} role="tab" aria-selected={id === current} aria-controls="panel"
                tabIndex={id === current ? 0 : -1} onClick={() => setTab(id)}>{panels[id][0]}</button>
            ))}
          </div>
          <section className="panel" id="panel" role="tabpanel" aria-labelledby={`tab-${current}`} key={current}>
            {panels[current][1]}
          </section>
        </div>
      </main>

      {loginOpen && <LoginDialog onClose={() => setLoginOpen(false)} onLogin={(u) => { setUser(u); setLoginOpen(false); }} />}
    </>
  );
}
