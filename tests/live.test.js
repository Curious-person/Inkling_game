/* The live server, played by several real WebSocket connections against an in-memory database */
import assert from 'node:assert/strict';
import { get } from 'node:http';
import test, { after, before } from 'node:test';
import WebSocket from 'ws';
import { connect, migrate } from '../scripts/db.js';
import { createApp } from '../server/app.js';

let db, app, port, url;
const seen = []; // everything any browser was ever sent
const open = async (options) => { app = createApp({ db, countdown: '0 seconds', tidyEvery: 1e6, lookups: 1e6, rooms: 1e6, ...options }); port = await app.listen(port ?? 0, '127.0.0.1'); url = `http://127.0.0.1:${port}`; };
before(async () => { db = await connect({ memory: true }); await migrate(db); await open(); });
after(async () => { await app.close(); await db.close(); });

let n = 0;
const secret = (name) => `test-secret-${name}-${++n}-abcdefghij`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const one = async (sql, args) => (await db.query(sql, args))[0];

/* A browser. next(type) gives the next message of that type, in order */
async function browser(code, token = secret('x'), { origin = url } = {}) {
  const ws = new WebSocket(url.replace('http', 'ws') + '/live', { origin }), inbox = [], waiting = [];
  const b = { ws, token, id: null, send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)), closed: new Promise((r) => { ws.on('close', r); }) };
  ws.on('message', (data) => {
    const m = JSON.parse(data); seen.push(m); if (m.you) b.id = m.you;
    const i = waiting.findIndex((w) => w.fits(m)); if (i < 0) inbox.push(m); else waiting.splice(i, 1)[0].done(m);
  });
  b.next = (type, check = () => true) => {
    const fits = (m) => m.t === type && check(m), i = inbox.findIndex(fits);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((done, failed) => { const timer = setTimeout(() => failed(new Error(`no "${type}" came. Waiting: ${inbox.map((m) => m.t)}`)), 4000); waiting.push({ fits, done: (m) => { clearTimeout(timer); done(m); } }); });
  };
  b.quiet = async (type, ms = 120) => { await wait(ms); assert.ok(!inbox.some((m) => m.t === type), `an unexpected "${type}"`); };
  b.forget = () => { inbox.length = 0; };
  await new Promise((done, failed) => { ws.on('open', done); ws.on('error', failed); });
  b.send({ t: 'hello', code, token });
  return b;
}
const create = async (over = {}, token = secret('host'), headers = {}) => {
  const res = await fetch(url + '/api/rooms', { method: 'POST', headers: { origin: url, 'x-inkling-player': token, ...headers }, body: JSON.stringify({ nickname: 'Sam', avatar: 'cap', mode: 'race', theme: 'animals', grid: 's', seconds: 180, ...over }) });
  return { status: res.status, token, ...(await res.json()) };
};
async function room(guests = ['Mia'], over) {
  const made = await create(over), host = await browser(made.code, made.token);
  await host.next('room');
  const all = [host];
  for (const name of guests) all.push(await joined(made.code, name));
  return { code: made.code, all, host };
}
async function joined(code, name, avatar = 'curls', token = secret(name)) {
  const b = await browser(code, token); await b.next('guest');
  b.send({ t: 'join', nickname: name, avatar }); b.room = await b.next('room');
  return b;
}
async function play(all) { all[0].send({ t: 'start' }); const states = await Promise.all(all.map((b) => b.next('room', (m) => m.status === 'playing'))); return states[0].game; }
const places = async (game) => db.query('select text, row_start as r, col_start as c, row_step as dr, col_step as dc from game_words where game_id = $1 order by id', [game.id]);
const drag = (game, w, k = 1) => ({ t: 'claim', n: k, game: game.id, from: [w.r, w.c], to: [w.r + w.dr * (w.text.length - 1), w.c + w.dc * (w.text.length - 1)] });
const status = async (code) => (await one('select status from rooms where code = $1', [code])).status;

test('creating a room gives a code, and looking it up needs no joining', async () => {
  const made = await create();
  assert.equal(made.status, 201); assert.match(made.code, /^[a-z2-9]{6}$/);
  assert.deepEqual(await (await fetch(`${url}/api/rooms/${made.code}`)).json(), { code: made.code, playing: false, guests: 0, mine: false });
  assert.equal((await (await fetch(`${url}/api/rooms/${made.code}`, { headers: { 'x-inkling-player': made.token } })).json()).mine, true);
  assert.equal((await one('select count(*)::int as n from players p join rooms r on r.id = p.room_id where r.code = $1', [made.code])).n, 1);
  assert.equal((await fetch(url + '/api/rooms/aaaaaa')).status, 404);
  assert.equal((await fetch(url + '/api/rooms/nonsense!')).status, 404);
});

test('a room with settings that do not exist, a blank name or from another site is refused', async () => {
  assert.deepEqual([(await create({ theme: 'cars' })).error, (await create({ mode: 'teams' })).error, (await create({ seconds: 7 })).error, (await create({ nickname: ' \u200b ' })).error], ['bad_request', 'bad_request', 'bad_request', 'nickname_missing']);
  assert.equal((await create({}, 'short')).status, 400);
  assert.equal((await create({}, undefined, { origin: 'https://elsewhere.example' })).status, 403);
  await assert.rejects(browser('aaaaaa', undefined, { origin: 'https://elsewhere.example' }), /403/);
});

test('guessing codes is limited, and says how long to wait', async () => {
  await app.close(); await open({ lookups: 12 });
  try {
    const { code } = await create(), look = () => fetch(url + '/api/rooms/aaaaaa');
    assert.deepEqual([(await look()).status, (await look()).status], [404, 404]);
    const res = await look(); assert.equal(res.status, 429); assert.ok((await res.json()).wait >= 1);
    assert.equal((await fetch(`${url}/api/rooms/${code}`)).status, 429);
    const b = await browser('bbbbbb'), no = await b.next('no'); assert.equal(no.why, 'too_many_tries'); assert.ok(no.wait >= 1);
  } finally { await app.close(); await open(); }
});

test('on Render each visitor has a limit of their own, and elsewhere cf-connecting-ip is not believed', async () => {
  const before = { TRUST_PROXY: process.env.TRUST_PROXY, RENDER: process.env.RENDER };
  const set = (env) => { for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  // A server of its own each time, on a new port, so no connection to an earlier one is used again
  let own, at;
  const serve = async (env) => { set(env); await own?.close(); own = createApp({ db, tidyEvery: 1e6, lookups: 6 }); at = `http://127.0.0.1:${await own.listen(0, '127.0.0.1')}`; };
  // The end of x-forwarded-for is Render's own proxy, the same for everybody
  const look = async (ip, last = '10.0.0.1') => (await fetch(at + '/api/rooms/aaaaaa', { headers: { ...(ip && { 'cf-connecting-ip': ip }), 'x-forwarded-for': `203.0.113.9, ${last}` } })).status;
  try {
    await serve({ TRUST_PROXY: '1', RENDER: 'true' });
    assert.deepEqual([await look('198.51.100.1'), await look('198.51.100.1')], [404, 429]);
    assert.equal(await look('198.51.100.2'), 404);
    // Without the header it goes by x-forwarded-for, as before
    assert.deepEqual([await look(null), await look(null), await look(null, '10.0.0.2')], [404, 429, 404]);
    for (const env of [{ TRUST_PROXY: '1', RENDER: undefined }, { TRUST_PROXY: undefined, RENDER: 'true' }]) {
      await serve(env);
      assert.deepEqual([await look('198.51.100.1'), await look('198.51.100.2')], [404, 429]);
    }
  } finally { set(before); await own?.close(); }
});

test('the health check answers a request from inside Render, which has no visitor address and no origin', async () => {
  const before = { TRUST_PROXY: process.env.TRUST_PROXY, RENDER: process.env.RENDER };
  let own;
  try {
    Object.assign(process.env, { TRUST_PROXY: '1', RENDER: 'true' });
    own = createApp({ db, tidyEvery: 1e6 });
    const port = await own.listen(0, '127.0.0.1');
    // Not fetch, which does not let us choose the Host header
    const res = await new Promise((done, failed) => { get({ host: '127.0.0.1', port, path: '/api/health', agent: false, headers: { host: 'inkling-game.onrender.com' } }, done).on('error', failed); });
    let body = ''; for await (const part of res) body += part;
    assert.deepEqual([res.statusCode, body], [200, '{"ok":true}']);
  } finally {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    await own?.close();
  }
});

test('joining: the guest sees the room first, then everyone sees the guest', async () => {
  const { code, host } = await room([]);
  const mia = await browser(code), look = await mia.next('guest');
  assert.deepEqual([look.host, look.count, look.taken, look.settings], ['Sam', 1, ['cap'], { mode: 'race', theme: 'Animals', size: 10, words: 8, seconds: 180 }]);
  const jun = await browser(code); await jun.next('guest');
  mia.send({ t: 'join', nickname: '\u200b ', avatar: 'bun' }); assert.equal((await mia.next('refused')).why, 'nickname_missing');
  mia.send({ t: 'join', nickname: '  sam ', avatar: 'cap' });
  const state = await mia.next('room');
  assert.equal(state.joined, true); assert.equal(state.you, state.people[1].id);
  assert.deepEqual([state.people[1].name, state.people[1].avatar, state.people[1].color, state.people[1].ink], ['sam 2', 'curls', '#ffe600', '#151515']);
  assert.equal((await host.next('people', (m) => m.people.length === 2)).people[1].here, true);
  assert.deepEqual((await jun.next('guest', (m) => m.count === 2)).taken, ['cap', 'curls']);
});

test('two people joining at once both get in, looking different', async () => {
  const { code } = await room([]);
  const two = await Promise.all([browser(code), browser(code)]);
  for (const b of two) b.send({ t: 'join', nickname: 'Mia', avatar: 'bun' });
  const [a, b] = await Promise.all(two.map((g) => g.next('room'))), me = (s) => s.people.find((p) => p.id === s.you);
  for (const k of ['name', 'avatar', 'color']) assert.notEqual(me(a)[k], me(b)[k]);
});

test('a full room refuses the ninth, but lets a returning player back in', async () => {
  const { code, all, host } = await room(['A', 'B', 'C', 'D', 'E', 'F']);
  const h = await browser(code), i = await browser(code); await h.next('guest'); await i.next('guest');
  h.send({ t: 'join', nickname: 'H', avatar: 'cap' }); await h.next('room');
  i.send({ t: 'join', nickname: 'I', avatar: 'cap' }); assert.equal((await i.next('refused')).why, 'room_full');
  assert.equal((await i.next('guest', (m) => m.count === 8)).count, 8);
  assert.equal((await fetch(`${url}/api/rooms/${code}`)).status, 409);
  all[3].ws.close(); await host.next('people', (m) => m.people.some((p) => !p.here));
  const back = await browser(code, all[3].token), state = await back.next('room');
  assert.equal(state.you, all[3].id); assert.equal(state.joined, undefined);
});

test('two people claim one word: one gets it, and both are told', async () => {
  const { all } = await room(), game = await play(all), [w, v] = await places(game);
  all[0].send(drag(game, w, 5)); all[1].send(drag(game, w, 6));
  const [a, b] = [await all[0].next('claim'), await all[1].next('claim')];
  assert.deepEqual([a.outcome, b.outcome].sort(), ['found', 'taken']); assert.deepEqual([a.n, b.n], [5, 6]);
  const winner = a.outcome === 'found' ? all[0] : all[1], loser = a.outcome === 'taken' ? a : b;
  assert.equal(loser.by, winner.id);
  for (const x of all) assert.deepEqual(await x.next('found'), { t: 'found', game: game.id, text: w.text, by: winner.id, r: w.r, c: w.c, dr: w.dr, dc: w.dc });
  all[0].send({ ...drag(game, v), to: [v.r, v.c] }); assert.equal((await all[0].next('claim')).outcome, 'no_word');
});

test('claims before the start or after the end do not count, and the end reaches everyone', async () => {
  await app.close(); await open({ countdown: '1 minute' });
  try {
    const { all, code } = await room(), game = await play(all), [w] = await places(game);
    all[1].send(drag(game, w)); assert.equal((await all[1].next('claim')).outcome, 'not_started');
    await db.query("update games set starts_at = now() - interval '10 minutes', ends_at = now() - interval '1 second' where id = $1", [game.id]);
    all[1].send(drag(game, w)); assert.equal((await all[1].next('claim')).outcome, 'too_late');
    for (const b of all) { const end = await b.next('room', (m) => m.status === 'results'); assert.deepEqual(end.game.over, { reason: 'time_up', winners: [] }); }
    assert.equal(await status(code), 'results');
  } finally { await app.close(); await open(); }
});

test('time running out ends the game for everyone without anybody claiming', async () => {
  const { all } = await room(), game = await play(all);
  await db.query("update games set starts_at = now() - interval '10 minutes', ends_at = now() - interval '1 second' where id = $1", [game.id]);
  await app.tidy();
  for (const b of all) assert.equal((await b.next('room', (m) => m.status === 'results')).game.over.reason, 'time_up');
});

test('joining during a game starts at zero and sees what was found', async () => {
  const { all, code } = await room(), game = await play(all), [w, v] = await places(game);
  all[1].send(drag(game, w)); await all[1].next('found');
  const late = await joined(code, 'Jun');
  assert.equal(late.room.status, 'playing'); assert.equal(late.room.game.letters, game.letters);
  assert.deepEqual(late.room.game.words.filter((x) => x.by).map((x) => [x.text, x.by]), [[w.text, all[1].id]]);
  assert.equal((await all[0].next('people', (m) => m.people.length === 3)).players.length, 3);
  late.send(drag(game, v)); assert.equal((await late.next('claim')).outcome, 'found');
});

test('a whole game: winners by player, then Play again keeps the room', async () => {
  const { all, code } = await room(['Mia', 'Jun']), game = await play(all), words = await places(game);
  for (const [i, w] of words.entries()) { const b = all[[0, 1, 0, 1, 0, 1, 2, 2][i]]; b.send(drag(game, w)); await b.next('found', (m) => m.text === w.text); }
  const end = await all[2].next('room', (m) => m.status === 'results');
  assert.equal(end.game.over.reason, 'all_found'); assert.deepEqual(end.game.over.winners.sort(), [all[0].id, all[1].id].sort());
  const waiting = await joined(code, 'Ana', 'bun');
  assert.equal(waiting.room.status, 'results'); assert.ok(!waiting.room.game.players.some((p) => p.id === waiting.id));
  all[1].send({ t: 'again' }); assert.equal((await all[1].next('refused')).why, 'not_the_host');
  all[0].send({ t: 'again' });
  for (const b of [...all, waiting]) { const s = await b.next('room', (m) => m.status === 'lobby'); assert.deepEqual([s.code, s.people.length, s.game], [code, 4, null]); }
});

test('before a rematch the host changes the settings, and everyone sees it', async () => {
  const { all, host } = await room(), [, mia] = all, first = await play(all);
  host.send({ t: 'settings', grid: 'm' }); const no = await host.next('refused'); assert.deepEqual([no.why, no.to], ['game_running', 'settings']);
  for (const w of await places(first)) { host.send(drag(first, w)); await host.next('claim'); }
  await mia.next('room', (m) => m.status === 'results'); host.send({ t: 'again' });
  const lobby = await mia.next('room', (m) => m.status === 'lobby');
  assert.deepEqual([lobby.rounds, lobby.pick], [1, { mode: 'race', theme: 'animals', grid: 's', seconds: 180 }]);

  mia.send({ t: 'settings', grid: 'm' }); assert.equal((await mia.next('refused')).why, 'not_the_host');
  for (const bad of [{ mode: 'teams' }, { theme: 'nope' }, { grid: 'x' }, { seconds: 7 }, { seconds: 1e12 }]) { host.send({ t: 'settings', ...bad }); const r = await host.next('refused'); assert.deepEqual([r.why, r.to], ['bad_request', 'settings']); }
  for (const bad of [{ theme: null }, { mode: 1 }, { seconds: '300' }]) host.send({ t: 'settings', ...bad });
  await host.quiet('settings');

  // Quick presses, then start at once: all of them count
  for (const pick of [{ mode: 'coop' }, { theme: 'space' }, { grid: 'm' }, { seconds: 600 }]) host.send({ t: 'settings', ...pick });
  const next = await play(all), seen = await mia.next('room', (m) => m.status === 'lobby' && m.pick.seconds === 600);
  assert.deepEqual(seen.pick, { mode: 'coop', theme: 'space', grid: 'm', seconds: 600 });
  assert.deepEqual(seen.settings, { mode: 'coop', theme: 'Space', size: 12, words: 12, seconds: 600 });
  for (let i = 0; i < 4; i++) await host.next('settings');
  assert.deepEqual([next.mode, next.size, next.words.length, next.endsAt - next.startsAt], ['coop', 12, 12, 600000]);
});

test('someone who is not the host cannot start, cancel or play again', async () => {
  const { all, code } = await room();
  for (const t of ['start', 'again', 'cancel']) { all[1].send({ t }); const no = await all[1].next('refused'); assert.deepEqual([no.why, no.to], ['not_the_host', t]); }
  assert.equal(await status(code), 'lobby');
  const outside = await browser(code); await outside.next('guest');
  for (const t of ['start', 'cancel', 'leave']) outside.send({ t, player: all[0].id, you: all[0].id });
  await outside.quiet('refused'); assert.equal(await status(code), 'lobby');
});

test('the host cannot start alone', async () => {
  const { host, all } = await room();
  all[1].ws.close(); await host.next('people', (m) => m.people.some((p) => !p.here));
  host.send({ t: 'start' }); assert.equal((await host.next('refused')).why, 'need_two_players');
});

test('the host leaves: the longest-present player takes over, and the game goes on', async () => {
  const { all, code } = await room(['Mia', 'Jun']), game = await play(all);
  all[0].send({ t: 'leave' }); await all[0].next('left');
  const now = await all[2].next('people', (m) => m.host !== all[0].id);
  assert.equal(now.host, all[1].id); assert.equal(now.people.length, 2); assert.equal(now.players.length, 3);
  all[2].send({ t: 'leave' }); await all[2].next('left');
  const [w] = await places(game); all[1].send(drag(game, w)); assert.equal((await all[1].next('claim')).outcome, 'found');
  const again = await browser(code, all[0].token); assert.equal((await again.next('guest')).count, 1, 'leaving is for good');
});

test('the host drops: a minute later somebody else is host, and the old one keeps their place in a game', async () => {
  const { all, code } = await room(['Mia', 'Jun']); await play(all);
  all[0].ws.close(); const down = await all[1].next('people', (m) => m.people.some((p) => !p.here));
  assert.equal(down.host, all[0].id);
  await db.query("update players set gone_since = now() - interval '61 seconds' where id = $1", [all[0].id]);
  await app.tidy();
  assert.equal((await all[1].next('people', (m) => m.host !== all[0].id)).host, all[1].id);
  const back = await browser(code, all[0].token), state = await back.next('room');
  assert.deepEqual([state.you, state.host, state.people.length], [all[0].id, all[1].id, 3]);
});

test('lobby: a guest gone for a minute is freed and has to join again', async () => {
  const { all, code, host } = await room(['Mia']);
  all[1].ws.close(); await host.next('people', (m) => m.people.some((p) => !p.here));
  await db.query("update players set gone_since = now() - interval '61 seconds' where id = $1", [all[1].id]);
  await app.tidy(); await host.next('people', (m) => m.people.length === 1);
  await (await browser(code, all[1].token)).next('guest');
});

test('cancelling closes the room for players and for people about to join', async () => {
  const { all, code, host } = await room(), looking = await browser(code); await looking.next('guest');
  host.send({ t: 'cancel' });
  for (const b of [...all, looking]) { assert.equal((await b.next('no')).why, 'room_closed'); await b.closed; }
  assert.equal((await (await browser(code)).next('no')).why, 'room_closed');
  assert.equal((await fetch(`${url}/api/rooms/${code}`)).status, 410);
});

test('the newest tab plays, and closing the old one does not mark the player as gone', async () => {
  const { all, code, host } = await room(), newer = await browser(code, all[1].token);
  await newer.next('room'); await all[1].next('replaced'); await all[1].closed;
  await wait(100);
  assert.equal((await one('select is_connected from players where id = $1', [newer.id])).is_connected, true);
  host.forget(); newer.send({ t: 'at', in: 'lobby', pts: [[0.5, 0.5]] }); assert.equal((await host.next('at')).id, newer.id);
});

test('the server restarts during a game: everyone comes back and carries on', async () => {
  const { all, code } = await room(), game = await play(all), [w, v] = await places(game);
  all[0].send(drag(game, w)); await all[1].next('found');
  await app.close(); await Promise.all(all.map((b) => b.closed)); await open();
  assert.equal((await one('select count(*)::int as n from players where is_connected')).n, 0);
  const host = await browser(code, all[0].token), first = await host.next('room');
  assert.deepEqual(first.people.map((p) => p.here), [true, false]);
  const mia = await browser(code, all[1].token), state = await mia.next('room');
  assert.deepEqual([state.game.id, state.game.endsAt, state.game.words.find((x) => x.by).text], [game.id, game.endsAt, w.text]);
  mia.send(drag(game, v)); assert.equal((await mia.next('claim')).outcome, 'found');
});

test('cursors are passed on under the sender’s own id, and only the known parts', async () => {
  const { all } = await room();
  all[1].send({ t: 'at', id: all[0].id, in: 'game', pts: [[1.5, 2]], drag: { r: 1, c: 2, dr: 0, dc: 1, len: 3, extra: 'x' }, extra: 1 });
  assert.deepEqual(await all[0].next('at'), { t: 'at', id: all[1].id, in: 'game', pts: [[1.5, 2]], drag: { r: 1, c: 2, dr: 0, dc: 1, len: 3 } });
});

test('damaged, oversized and too frequent messages do not affect the room', async () => {
  const { all, host } = await room(['Mia', 'Jun']);
  for (const m of ['{', 'null', '[]', '7', '{"t":"constructor"}', { t: 'claim' }, { t: 'at', in: 'lobby', pts: [['a', 1]] }, { t: 'claim', n: 1, game: 'x', from: [0, 1e9], to: [0, 0] }]) all[1].send(m);
  await host.quiet('at'); assert.equal(all[1].ws.readyState, 1);
  all[1].send('x'.repeat(5000)); assert.equal(await all[1].closed, 1009);
  for (let i = 0; i < 1000; i++) all[2].send({ t: 'at', in: 'lobby', pts: [[0, 0]] });
  assert.equal(await all[2].closed, 1008);
  host.send({ t: 'sync' }); assert.equal((await host.next('room')).status, 'lobby');
});

// Last, because it reads everything the tests above received
test('no message ever held the place of a word nobody had found, or a browser secret', () => {
  const states = seen.filter((m) => m.t === 'room' && m.game); assert.ok(states.length > 20);
  for (const m of states) for (const w of m.game.words) if (!w.by) assert.deepEqual(Object.keys(w), ['text']);
  for (const m of seen) { if (m.t !== 'found') assert.ok(!('r' in m)); assert.ok(!JSON.stringify(m).includes('test-secret')); }
});
