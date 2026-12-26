import { config } from './config.js';

// Commentary runs in the background and fans wait for the rest, so each has its
// own pause. Commentary hitting the usage limit must not switch off chat moderation.
const pausedUntil = { background: 0, live: 0 };
const laneOf = (options) => (options.background ? 'background' : 'live');
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function request(options) {
  const { system, input, schema, timeoutMs } = options;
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
  // Over the usage limit: stop asking for a while.
  if (res.status === 429) pausedUntil[laneOf(options)] = Date.now() + (options.background ? 600_000 : 30_000);
  if (!res.ok) {
    const reason = (await res.json().catch(() => null))?.error?.message ?? '';
    throw new Error(`Gemini answered ${res.status} ${reason.slice(0, 200)}`);
  }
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
  if (!config.geminiKey || Date.now() < pausedUntil[laneOf(options)]) return null;
  try {
    return await (options.backupMs ? requestWithBackup(options) : request(options));
  } catch (err) {
    console.warn('AI unavailable:', err.errors?.[0].message ?? err.message);
    return null;
  }
}
