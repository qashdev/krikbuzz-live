import { useEffect, useRef, useState } from 'react';
import { api, setToken } from './api.js';

export default function LoginDialog({ onClose, onLogin }) {
  const dialog = useRef(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  // The browser's own dialog keeps keyboard focus inside and closes on Escape.
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setSending(true);
    setError('');
    try {
      const { token, user } = await api(isNew ? '/auth/signup' : '/auth/login', form);
      setToken(token);
      onLogin(user);
    } catch (err) { setError(err.message); setSending(false); }
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="login-title">
      <form onSubmit={submit}>
        <h2 id="login-title">{isNew ? 'Create your account' : 'Log in'}</h2>
        {isNew && <label>Name<input name="name" required maxLength={50} autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={isNew ? 8 : 1} maxLength={72} autoComplete={isNew ? 'new-password' : 'current-password'} /></label>
        {isNew && <p className="hint">Use at least 8 characters.</p>}
        <p className="error" role="alert">{error}</p>
        <button className="main" disabled={sending}>{isNew ? 'Create account' : 'Log in'}</button>
        <button type="button" className="plain" onClick={() => { setIsNew(!isNew); setError(''); }}>{isNew ? 'I already have an account' : 'Create an account'}</button>
        <button type="button" className="plain" onClick={() => dialog.current.close()}>Cancel</button>
      </form>
    </dialog>
  );
}
