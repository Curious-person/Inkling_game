import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CODE_LENGTH, CODE_LETTERS, cleanCode, createRoom, findRoom, roomLink } from '../src/lib/rooms.js';
import { connect, migrate } from '../scripts/db.js';
import { createApp } from '../server/app.js';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

// The browser's own code against a real server: only the address in front of each request is filled in here
let db, app, url;
const browserFetch = globalThis.fetch, made = () => createRoom({ nickname: 'Sam', avatar: 'cap', mode: 'race', theme: 'animals', grid: 's', seconds: 180 });
before(async () => {
  db = await connect({ memory: true }); await migrate(db);
  app = createApp({ db, lookups: 30 }); url = 'http://127.0.0.1:' + await app.listen(0, '127.0.0.1');
  globalThis.fetch = (path, options) => browserFetch(url + path, { ...options, headers: { ...options.headers, origin: url } });
  globalThis.location = { origin: url };
});
after(async () => { globalThis.fetch = browserFetch; delete globalThis.location; await app.close(); await db.close(); });

test('the join window accepts exactly the codes the database makes', () => {
  assert.ok(read('database/migrations/002_rules.sql').includes(`'${CODE_LETTERS}'`));
  assert.ok(read('database/migrations/001_tables.sql').includes(`{${CODE_LENGTH}}$`));
});

test('a code can be typed in capitals, spaced out, or pasted as the whole link', () => {
  for (const raw of ['k7tqmz', 'K7TQMZ', ' k7t-qmz ', 'https://inkling.example/k7tqmz', 'inkling.example/k7tqmz/?from=chat'])
    assert.deepEqual(cleanCode(raw), { code: 'k7tqmz', refused: false }, raw);
  assert.deepEqual(cleanCode('k0t'), { code: 'kt', refused: true });
  assert.equal(cleanCode('k7tqmzabc').code, 'k7tqmz');
});

test('looking up a code finds the room or says what went wrong', async () => {
  const { code } = await made();
  assert.deepEqual(await findRoom(code), { code, playing: false, guests: 0, mine: true });
  for (let i = 0; i < 7; i++) await db.query('select join_room($1, $2, $3, $4)', [code, 'P' + i, 'cap', 'token-' + i]);
  assert.equal((await findRoom(code)).mine, true, 'a full room still lets its own players back');
  await db.query("update players set token_hash = hash_token('someone else') where nickname = 'Sam'");
  await assert.rejects(findRoom(code), { message: 'room_full' });
  await db.query("update rooms set status = 'closed' where code = $1", [code]);
  await assert.rejects(findRoom(code), { message: 'room_closed' });
  await assert.rejects(findRoom('aaaaaa'), { message: 'room_not_found' });
});

test('the link in the lobby carries a code the join window finds', async () => {
  const { code } = await made(), link = roomLink(code);
  assert.equal(link, url + '/' + code);
  assert.equal((await findRoom(cleanCode(link).code)).code, code);
});

test('guessing codes ends in a wait, and a silent server says so', async () => {
  let error; for (let i = 0; i < 12 && error?.message !== 'too_many_tries'; i++) error = await findRoom('aaaaaa').catch((e) => e);
  assert.equal(error.message, 'too_many_tries'); assert.ok(error.wait >= 1);
  const real = globalThis.fetch; globalThis.fetch = () => Promise.reject(new TypeError('failed'));
  try { await assert.rejects(findRoom('aaaaaa'), { message: 'unreachable' }); } finally { globalThis.fetch = real; }
});

test('every reason a lookup can fail has words in the join window', () => {
  const window_ = read('src/lib/JoinGame.jsx');
  for (const why of ['room_not_found', 'room_closed', 'room_full', 'too_many_tries', 'offline', 'unreachable']) assert.ok(window_.includes('  ' + why + ": '"), why);
});

test('the join octopus is the same drawing as the logo', () => {
  const logo = read('public/favicon.svg'), engine = read('src/engines/join-octopus.js');
  const shapes = [...logo.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(shapes.length, 5);
  for (const d of shapes) assert.ok(engine.includes(`'${d}'`), `join-octopus.js is missing ${d}`);
});
