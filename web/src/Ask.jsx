import { useRef, useState } from 'react';
import { api } from './api.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const EXAMPLES = ['Who is the top scorer?', 'Who is the best bowler?', 'How many runs are needed?', 'What happened in the last over?'];

export default function Ask() {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState([]);
  const [state, setState] = useState('idle'); // idle, asking or listening
  const [error, setError] = useState('');
  const listener = useRef(null);

  async function ask(text, spoken = false) {
    if (!text.trim()) return;
    setState('asking');
    setError('');
    try {
      const { answer } = await api('/matches/demo/ask', { question: text });
      setAnswers((list) => [{ id: Date.now(), question: text, answer }, ...list].slice(0, 20));
      setQuestion('');
      if (spoken && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
    } catch (err) { setError(err.message); } finally { setState('idle'); }
  }

  function listen() {
    if (state === 'listening') return listener.current.stop();
    const rec = new Recognition();
    listener.current = rec;
    rec.lang = 'en-IN';
    rec.onresult = (event) => ask(event.results[0][0].transcript, true);
    rec.onerror = (event) => setError(event.error === 'not-allowed' ? 'Allow the microphone in your browser to ask by voice.' : "Didn't catch that. Tap Speak and try again.");
    rec.onend = () => setState((s) => (s === 'listening' ? 'idle' : s));
    setError('');
    setState('listening');
    rec.start();
  }

  return (
    <div className="ask">
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }}>
        <label htmlFor="question">Ask about this match</label>
        <div className="row">
          <input id="question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder={state === 'listening' ? 'Listening' : 'Who is the top scorer?'} autoComplete="off" />
          <button className="main" disabled={!question.trim() || state === 'asking'}>Ask</button>
          {Recognition && <button type="button" className="voice" aria-pressed={state === 'listening'} disabled={state === 'asking'} onClick={listen}>{state === 'listening' ? 'Stop' : 'Speak'}</button>}
        </div>
      </form>
      <div className="examples">
        {EXAMPLES.map((text) => <button key={text} type="button" disabled={state !== 'idle'} onClick={() => ask(text)}>{text}</button>)}
      </div>
      <p className="error" role="alert">{error}</p>
      <div aria-live="polite">
        {state === 'asking' && <p className="hint">Checking the scorecard</p>}
        {answers.map((a) => <div className="answer" key={a.id}><h3>{a.question}</h3><p>{a.answer}</p></div>)}
      </div>
      {!answers.length && state === 'idle' && <p className="hint">Answers come only from this match's stored balls.</p>}
    </div>
  );
}
