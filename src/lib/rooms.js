/* Game codes, and looking one up.
   The rules match new_room_code() in database/migrations/002_rules.sql. A test fails if they differ. */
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

/* SIMULATED until the live server exists. Replace the inside of findRoom with a request, and keep what it gives back:
     found:      { code, playing, guests }
     not found:  throws an Error whose message is one of the codes in PROBLEMS (JoinGame.jsx).
                 room_not_found, room_closed and room_full are the names join_room() raises in the database.
                 too_many_tries also carries .wait, in seconds.
   Any other code is "not found". */
const SAMPLES = {
  k7tqmz: { guests: 3 },
  runner: { guests: 4, playing: true },
  packed: { problem: 'room_full' },
  sunset: { problem: 'room_closed' },
  hasten: { problem: 'too_many_tries', wait: 20 },
  stuck2: { problem: 'unreachable' },
};

export function findRoom(code, { signal } = {}) {
  return new Promise((resolve, reject) => {
    if (navigator.onLine === false) { reject(new Error('offline')); return; }
    const timer = setTimeout(() => {
      const room = SAMPLES[code] ?? { problem: 'room_not_found' };
      if (room.problem) reject(Object.assign(new Error(room.problem), { wait: room.wait }));
      else resolve({ code, playing: !!room.playing, guests: room.guests });
    }, 1400);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
}
