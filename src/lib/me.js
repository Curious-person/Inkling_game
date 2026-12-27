/* What this browser remembers: a random secret that proves who it is in a room, and the last nickname and picture.
   The secret goes only to the server, never into a link, a log or a message to other players. */
const KEYS = { secret: 'inkling-player', last: 'inkling-me' };
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

let secret = read(KEYS.secret), kept = true;
/* Not crypto.randomUUID: browsers only offer that on https, and a game on your own Wi-Fi is on http */
export function mySecret() {
  if (!secret) {
    secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    kept = write(KEYS.secret, secret);
  }
  return secret;
}
/* False when the browser blocks storage: they can play, but a refresh means joining again */
export const isRemembered = () => { mySecret(); return kept; };

export function lastLook() { try { const v = JSON.parse(read(KEYS.last)); return { nickname: String(v?.nickname ?? ''), avatar: String(v?.avatar ?? '') }; } catch { return { nickname: '', avatar: '' }; } }
export const rememberLook = (nickname, avatar) => write(KEYS.last, JSON.stringify({ nickname, avatar }));
