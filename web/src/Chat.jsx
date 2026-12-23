import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export default function Chat({ messages, user, askLogin }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read.
  useEffect(() => { if (atBottom.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      await api('/matches/demo/chat', { text });
      setText('');
    } catch (err) { setError(err.message); } finally { setSending(false); }
  }

  return (
    <div className="chat">
      <div className="messages" ref={list} role="log" aria-label="Fan chat" tabIndex={0}
        onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {messages.length ? messages.map((m) => (
          <p key={m.id} className={m.userId === user?.id ? 'own' : ''}><b>{m.name}</b> {m.text}</p>
        )) : <p className="empty">No messages yet. Say something about the last ball.</p>}
      </div>
      <p className="error" role="alert">{error}</p>
      {user ? (
        <form onSubmit={send}>
          <label className="visually-hidden" htmlFor="message">Message</label>
          <input id="message" value={text} onChange={(e) => setText(e.target.value)} maxLength={280} placeholder="Message other fans" autoComplete="off" />
          <button className="main" disabled={!text.trim() || sending}>Send</button>
        </form>
      ) : <button className="main" onClick={askLogin}>Log in to chat</button>}
    </div>
  );
}
