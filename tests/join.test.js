import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CODE_LENGTH, CODE_LETTERS, cleanCode, findRoom } from '../src/lib/rooms.js';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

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
  assert.equal((await findRoom('k7tqmz')).code, 'k7tqmz');
  await assert.rejects(findRoom('aaaaaa'), { message: 'room_not_found' });
  await assert.rejects(findRoom('packed'), { message: 'room_full' });
});

test('the lobby link carries a code the join window finds', async () => {
  const link = read('src/screens/Lobby.jsx').match(/inkling\.example\/\w+/)[0];
  assert.ok(await findRoom(cleanCode(link).code));
});

test('the join octopus is the same drawing as the logo', () => {
  const logo = read('public/favicon.svg'), engine = read('src/engines/join-octopus.js');
  const shapes = [...logo.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(shapes.length, 5);
  for (const d of shapes) assert.ok(engine.includes(`'${d}'`), `join-octopus.js is missing ${d}`);
});
