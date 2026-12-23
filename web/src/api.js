// Empty when the server also serves this page. Set VITE_API_URL for a separate host.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN = 'krikbuzz-token';

export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (token) => (token ? localStorage.setItem(TOKEN, token) : localStorage.removeItem(TOKEN));

export async function api(path, body) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check your network and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status });
  return data;
}

export const socketUrl = (since) =>
  `${(BASE || location.origin).replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;
