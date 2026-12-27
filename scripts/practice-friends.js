/* Practice friends, for development only: 1 to 7 made-up people who join a room through the real server, wave their
   cursors about, and find words the way a person would, by reading the letters.
     npm run friends -- k7tqmz 3
     npm run friends -- k7tqmz 3 --every 2      a word every 2 seconds (default 6), or 0 to only look around
     npm run friends -- k7tqmz 1 --url http://localhost:5173 */
import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';

const args = process.argv.slice(2), option = (name, or) => { const i = args.indexOf('--' + name); return i < 0 ? or : args.splice(i, 2)[1]; };
const every = Number(option('every', 6)), url = new URL(option('url', 'http://localhost:' + (process.env.PORT || 5173)));
const code = (args[0] ?? '').split('/').pop().toLowerCase(), count = Math.min(7, Math.max(1, Number(args[1]) || 1));
if (!code) { console.error('Which room? For example: npm run friends -- k7tqmz 3'); process.exit(1); }
if (!/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname)) { console.error('Practice friends only visit a server on your own computer or network.'); process.exit(1); }

const NAMES = [['Mia', 'curls'], ['Jun', 'phones'], ['Leo', 'specs'], ['Ana', 'bun'], ['Kai', 'beanie'], ['Noor', 'scarf'], ['Tess', 'waves']];
const rnd = (a, b) => a + Math.random() * (b - a), wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* Where a word is, found by looking in all eight directions */
function look(game, word) {
  const { size, letters } = game;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]]) {
    const len = word.length - 1, r2 = r + dr * len, c2 = c + dc * len;
    if (r2 >= 0 && c2 >= 0 && r2 < size && c2 < size && [...word].every((ch, i) => letters[(r + dr * i) * size + c + dc * i] === ch)) return { r, c, dr, dc, len };
  }
}

function friend([name, avatar], turn) {
  const ws = new WebSocket(url.origin.replace('http', 'ws') + '/live', { origin: url.origin }), send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  let room = null, at = [0, 0], n = 0, over = false;
  ws.on('open', () => send({ t: 'hello', code, token: randomBytes(24).toString('hex') }));
  ws.on('error', (e) => console.error(`${name}: ${e.message}. Is the server running?`));
  ws.on('close', () => { over = true; });
  ws.on('message', (data) => {
    const m = JSON.parse(data);
    if (m.t === 'guest' && !room) send({ t: 'join', nickname: name, avatar });
    else if (m.t === 'refused' && !room) { console.log(`${name} could not join: ${m.why}`); ws.close(); }
    else if (m.t === 'no') console.log(`${name}: ${m.why}`);
    else if (m.t === 'room') { if (!room) { console.log(`${name} joined`); play(); } room = m; }
    else if (m.t === 'found' && room.game) room.game.words = room.game.words.map((w) => (w.text === m.text ? m : w));
  });
  /* Glides to a place in about as long as a hand would take */
  async function glide(where, to, extra = () => null) {
    const from = at, steps = Math.max(4, Math.round(rnd(9, 16)));
    for (let i = 1; i <= steps && !over; i++) {
      const k = i / steps, e = k * k * (3 - 2 * k); at = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      send({ t: 'at', in: where, pts: [at], ...extra(e, i === steps) }); await wait(50);
    }
  }
  async function play() {
    let next = Date.now() + every * 1000 * (turn + 1) / count;
    const ring = () => { const a = rnd(0, 7), r = rnd(0.45, 0.85); return [Math.cos(a) * r, Math.sin(a) * r]; };
    while (!over) {
      await wait(rnd(200, 900));
      if (room?.status !== 'playing' || !room.game) {
        if (Math.abs(at[0]) > 1 || Math.abs(at[1]) > 1) at = ring();
        if (Math.random() < 0.5) { send({ t: 'at', in: 'lobby', pts: [at], ink: 'start' }); await glide('lobby', ring(), (_, last) => ({ ink: last ? 'end' : 'on' })); } else await glide('lobby', ring());
        next = Math.max(next, Date.now() + every * 1000 * (turn + 1) / count); continue;
      }
      const { game } = room, hidden = game.words.filter((w) => !w.by), spot = every && Date.now() > next && hidden.length && look(game, hidden[Math.floor(Math.random() * hidden.length)].text);
      if (!spot) { await glide('game', [rnd(0, game.size), rnd(0, game.size)]); continue; }
      const { r, c, dr, dc, len } = spot; next = Date.now() + every * 1000 * count * rnd(0.7, 1.3);
      await glide('game', [c + 0.5, r + 0.5]);
      await glide('game', [c + dc * len + 0.5, r + dr * len + 0.5], (e) => ({ drag: { r, c, dr, dc, len: Math.round(len * e) } }));
      send({ t: 'at', in: 'game', pts: [at] });
      send({ t: 'claim', n: ++n, game: game.id, from: [r, c], to: [r + dr * len, c + dc * len] });
    }
  }
  return () => { over = true; send({ t: 'leave' }); };
}
const friends = NAMES.slice(0, count).map(friend);
console.log('Press Ctrl+C to make them leave.');
process.on('SIGINT', () => { friends.forEach((leave) => leave()); setTimeout(() => process.exit(), 300); });
