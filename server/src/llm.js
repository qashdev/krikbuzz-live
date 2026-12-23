import { config } from './config.js';

let pausedUntil = 0;

// Asks Gemini for JSON that fits a schema. Returns null on any failure, and
// every caller has a plan for null, so the app keeps working without AI.
export async function askLLM({ system, input, schema, timeoutMs }) {
  if (!config.geminiKey || Date.now() < pausedUntil) return null;
  try {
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
  } catch (err) {
    console.warn('AI unavailable:', err.message);
    return null;
  }
}
