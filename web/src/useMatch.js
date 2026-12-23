import { useEffect, useRef, useState } from 'react';
import { api, socketUrl } from './api.js';

const SAVED = 'krikbuzz-last-match';

function readSaved() {
  try { return JSON.parse(localStorage.getItem(SAVED)) ?? []; } catch { return []; }
}

// Keeps every ball of the current match, live. After a lost connection it asks
// for everything after the last seq it has, so no ball is missed.
export function useMatch() {
  const [state, setState] = useState(() => ({
    balls: readSaved(), chat: [], leaderboard: [], summary: null, status: 'connecting', error: null,
  }));
  const balls = useRef(state.balls);

  useEffect(() => {
    let ws, retry, frame, stopped = false, attempts = 0;
    const update = (change) => setState((s) => ({ ...s, ...(typeof change === 'function' ? change(s) : change) }));

    function addBall(ball) {
      const list = balls.current;
      if (list.length && ball.seq <= list.at(-1).seq) return;
      // A new game starts a fresh list.
      balls.current = list.length && list[0].game !== ball.game ? [ball] : [...list, ball];
      // A replay can bring hundreds of balls at once: draw them together.
      frame ??= requestAnimationFrame(() => {
        frame = null;
        update({ balls: balls.current });
        try { localStorage.setItem(SAVED, JSON.stringify(balls.current)); } catch { /* storage full or blocked */ }
      });
    }

    async function connect() {
      try {
        const [{ match }, { messages }, { leaderboard }, { summary }] = await Promise.all(
          ['/matches/demo', '/matches/demo/chat', '/matches/demo/leaderboard', '/matches/demo/summary'].map((path) => api(path)));
        if (stopped) return;
        update({ chat: messages, leaderboard, summary, error: null });
        const last = balls.current.at(-1);
        // Same game: continue from the last ball. Otherwise start this game from its first ball.
        const sameGame = last && last.game === match.game && last.seq <= match.lastSeq;
        if (!sameGame) balls.current = [];
        ws = new WebSocket(socketUrl(sameGame ? last.seq : Math.max(0, match.firstSeq - 1)));
      } catch (err) {
        if (!stopped) { update({ status: 'offline', error: err.message }); again(); }
        return;
      }
      ws.onopen = () => { attempts = 0; update({ status: 'live' }); };
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'ball') addBall(message);
        if (message.type === 'leaderboard') update({ leaderboard: message.leaderboard });
        if (message.type === 'summary') update({ summary: message });
        if (message.type === 'chat') update((s) => (s.chat.some((m) => m.id === message.id) ? {} : { chat: [...s.chat, message].slice(-100) }));
      };
      ws.onclose = () => { if (!stopped) { update({ status: 'offline' }); again(); } };
    }

    // Waits longer after each failure, plus a random part, so thousands of fans
    // do not all come back in the same second.
    function again() {
      clearTimeout(retry);
      retry = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempts++) + Math.random() * 500);
    }
    const online = () => { if (ws?.readyState !== WebSocket.OPEN) { attempts = 0; again(); } };
    const offline = () => ws?.close();

    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      cancelAnimationFrame(frame);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      ws?.close();
    };
  }, []);

  return state;
}
