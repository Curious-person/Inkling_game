/* Game codes, looking one up, and making a room.
   The code rules match new_room_code() in database/migrations/002_rules.sql. A test fails if they differ. */
import { mySecret } from './me.js';

export const CODE_LENGTH = 6;
export const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0, 1, i, l or o: they look alike

/* Tidies what was typed or pasted. A whole share link works too: the code is its last part.
   refused is true when a character was dropped because no code can contain it. */
export function cleanCode(raw) {
  let text = raw.trim();
  if (text.includes('/')) text = text.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();
  text = text.toLowerCase().replace(/[\s-]/g, '');
  const kept = [...text].filter((c) => CODE_LETTERS.includes(c)).join('');
  return { code: kept.slice(0, CODE_LENGTH), refused: kept.length < text.length };
}

/* The link to share, on whatever address the site is running */
export const roomLink = (code) => location.origin + '/' + code;

/* Throws an Error whose message is the server's error name. too_many_tries also carries .wait, in seconds */
async function ask(path, options = {}) {
  if (globalThis.navigator?.onLine === false) throw new Error('offline');
  let res, body;
  try {
    res = await fetch(path, { ...options, headers: { ...options.headers, 'x-inkling-player': mySecret() } });
    body = await res.json();
  } catch (e) { throw options.signal?.aborted ? options.signal.reason : new Error('unreachable', { cause: e }); }
  if (!res.ok) throw Object.assign(new Error(res.status >= 500 ? 'unreachable' : body.error), { wait: body.wait });
  return body;
}

/* Finds a room by its code, without joining:
     found:      { code, playing, guests, mine }, mine when this browser already has a place there
     not found:  throws one of the codes in PROBLEMS (JoinGame.jsx) */
export const findRoom = (code, { signal } = {}) => ask('/api/rooms/' + code, { signal });

/* Makes a room with this browser as its host and gives { code }. seconds is 180, 300 or 600 */
export const createRoom = ({ nickname, avatar, mode, theme, grid, seconds }) => ask('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nickname, avatar, mode, theme, grid, seconds }), signal: AbortSignal.timeout?.(10000) });
