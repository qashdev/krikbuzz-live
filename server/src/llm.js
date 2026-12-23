import { config } from './config.js';

let pausedUntil = 0;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function request({ system, input, schema, timeoutMs }) {
  const res = await fetch(`${config.geminiUrl}/models/${config.geminiModel}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiKey },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      // JSON.stringify keeps user text as data, separate from the instructions.
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
    }),
  });
  if (res.status === 429) pausedUntil = Date.now() + 30_000; // over the limit: stop asking for a while
  if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
  const data = await res.json();
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return JSON.parse(parts.filter((p) => !p.thought).map((p) => p.text ?? '').join(''));
}

// Most answers take under a second but a few hang. If the first has not come
// back after backupMs, ask again and use whichever answer arrives first.
async function requestWithBackup(options) {
  let answered = false;
  const first = request(options);
  const second = wait(options.backupMs).then(() => (answered ? first : request(options)));
  try {
    return await Promise.any([first, second]);
  } finally {
    answered = true;
  }
}

// Asks Gemini for JSON that fits a schema. Returns null on any failure, and
// every caller has a plan for null, so the app keeps working without AI.
export async function askLLM(options) {
  if (!config.geminiKey || Date.now() < pausedUntil) return null;
  try {
    return await (options.backupMs ? requestWithBackup(options) : request(options));
  } catch (err) {
    console.warn('AI unavailable:', err.errors?.[0].message ?? err.message);
    return null;
  }
}
