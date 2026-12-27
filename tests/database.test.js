import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import WORDS from '../src/data/words.json' with { type: 'json' };
import { COLORS } from '../src/lib/colors.js';
import { cleanNickname } from '../src/lib/nickname.js';
import { buildBoard } from '../src/lib/board.js';
import { bundle } from '../scripts/db-bundle.js';
import { connect, migrate } from '../scripts/db.js';

let db, room, host;
const one = async (sql, args) => (await db.query(sql, args))[0];
const join = async (name, pic = 'curls', token = 't-' + name) => (await one('select join_room($1, $2, $3, $4) as id', [room.room_code, name, pic, token])).id;
const player = (id) => one('select * from players where id = $1', [id]);
const status = async () => (await one('select status from rooms where id = $1', [room.room_id])).status;
const fails = (code, run) => assert.rejects(run, (e) => { assert.match(e.message, new RegExp('^' + code)); return true; });

async function start({ countdown = '0 seconds', edit = (b) => b } = {}) {
  const words = (await db.query('select pick_words($1) as w', [room.room_id])).map((r) => r.w);
  const { size } = await one('select s.size from rooms r join grid_sizes s on s.id = r.grid_id where r.id = $1', [room.room_id]);
  const b = edit(buildBoard(words, size, 1 + Math.floor(Math.random() * 1e6)));
  const { id } = await one('select start_game($1, $2, $3, $4) as id', [host, b.letters.join(''), JSON.stringify(b.words), countdown]);
  return { id, words: b.words };
}
const claim = (game, who, w, back) => {
  const n = w.text.length - 1, a = [w.r, w.c], z = [w.r + w.dr * n, w.c + w.dc * n];
  return one('select * from claim_word($1, $2, $3, $4, $5, $6)', [game.id, who, ...(back ? [...z, ...a] : [...a, ...z])]);
};

before(async () => { db = await connect({ memory: true }); await migrate(db); });
after(() => db.close());
beforeEach(async () => { room = await one("select * from create_room('Sam', 'cap', 't-sam', 'race', 'animals', 's', 180)"); host = room.player_id; });

test('starter data matches the app', async () => {
  for (const [name, words] of Object.entries(WORDS)) assert.deepEqual((await db.query('select text from words where theme_id = $1 order by id', [name.toLowerCase()])).map((r) => r.text), words);
  assert.deepEqual((await db.query('select hex from player_colors order by slot')).map((r) => r.hex), COLORS);
});

test('running the migrations again changes nothing, and inkling.sql is up to date', async () => {
  assert.deepEqual(await migrate(db), []);
  assert.equal(readFileSync(new URL('../database/inkling.sql', import.meta.url), 'utf8'), bundle);
});

test('host is red; guests get the next free color, a free picture and a numbered nickname', async () => {
  assert.equal((await player(host)).color_slot, 0);
  const a = await player(await join('sam', 'cap', 't-2')), b = await player(await join('Mia'));
  assert.deepEqual([a.nickname, a.color_slot, a.avatar_id], ['sam 2', 1, 'curls']);
  assert.deepEqual([b.nickname, b.color_slot], ['Mia', 2]);
  assert.notEqual(b.avatar_id, 'curls');
});

test('the ninth person is told the room is full', async () => {
  for (let i = 1; i < 8; i++) await join('P' + i);
  await fails('room_full', () => join('P8'));
  await fails('room_not_found', () => db.query("select join_room('zzzzzz', 'A', 'cap', 'x')"));
});

test('someone who drops out comes back to the same place', async () => {
  const mia = await join('Mia');
  await db.query('select set_connected($1, false)', [mia]);
  assert.equal((await player(mia)).is_connected, false);
  assert.equal(await join('Someone else', 'bun', 't-Mia'), mia);
  assert.equal((await player(mia)).is_connected, true);
  assert.equal((await one('select is_player($1, $2) as ok', [mia, 't-Mia'])).ok, true);
  assert.equal((await one('select is_player($1, $2) as ok', [mia, 'wrong'])).ok, false);
});

test('when the host leaves, the longest-present player takes over', async () => {
  const mia = await join('Mia'); await join('Jun');
  await db.query('select leave_room($1)', [host]);
  assert.equal((await one('select host_id from rooms where id = $1', [room.room_id])).host_id, mia);
});

test('a game needs two people, the host, and a grid that really holds the words', async () => {
  await fails('need_two_players', () => start());
  const mia = await join('Mia');
  await fails('not_the_host', () => db.query("select start_game($1, 'A', '[]')", [mia]));
  await fails('word_not_in_grid', () => start({ edit: (b) => ({ ...b, letters: b.letters.map(() => 'Q') }) }));
  await fails('word_off_grid', () => start({ edit: (b) => ({ ...b, words: b.words.map((w) => ({ ...w, r: 9, dr: 1 })) }) }));
  await fails('bad_word_count', () => start({ edit: (b) => ({ ...b, words: b.words.slice(1) }) }));
  assert.equal(await status(), 'lobby');
  await start(); assert.equal(await status(), 'playing');
  await fails('game_running', () => start());
});

test('the first finder gets the word, in either direction', async () => {
  const mia = await join('Mia'), g = await start(), [w, v] = g.words;
  assert.deepEqual(await claim(g, mia, w, true), { outcome: 'found', word: w.text, found_by: mia, words_left: 7 });
  assert.deepEqual(await claim(g, host, w), { outcome: 'taken', word: w.text, found_by: mia, words_left: 7 });
  assert.equal((await claim(g, host, { ...v, text: v.text + 'S' })).outcome, 'no_word');
  const list = await db.query('select * from game_word_list where game_id = $1', [g.id]);
  assert.equal(list.find((x) => x.text === w.text).row_start, w.r);
  assert.equal(list.find((x) => x.text === v.text).row_start, null, 'a hidden word must not give away its place');
  const stranger = (await one("select * from create_room('X', 'cap', 'x', 'race', 'food', 's', 180)")).player_id;
  await fails('not_in_this_game', () => claim(g, stranger, v));
});

test('claims before the countdown ends or after time is up do not count', async () => {
  await join('Mia');
  const g = await start({ countdown: '1 minute' });
  assert.equal((await claim(g, host, g.words[0])).outcome, 'not_started');
  await db.query("update games set starts_at = now() - interval '10 minutes', ends_at = now() - interval '1 second' where id = $1", [g.id]);
  assert.equal((await claim(g, host, g.words[0])).outcome, 'too_late');
  assert.equal(await status(), 'results');
  assert.equal((await one('select end_reason from games where id = $1', [g.id])).end_reason, 'time_up');
});

test('race: a tie shares the win and the place', async () => {
  const mia = await join('Mia'), jun = await join('Jun'), g = await start();
  for (const [i, w] of g.words.entries()) await claim(g, [host, mia, host, mia, host, mia, jun, jun][i], w);
  assert.deepEqual((await db.query('select nickname, words_found, place from game_standings where game_id = $1 order by place, joined_at', [g.id])), [
    { nickname: 'Sam', words_found: 3, place: 1 }, { nickname: 'Mia', words_found: 3, place: 1 }, { nickname: 'Jun', words_found: 2, place: 3 }]);
  const end = await one('select * from game_results where game_id = $1', [g.id]);
  assert.deepEqual([end.winners, end.team_won, end.end_reason, end.words_missed], [['Sam', 'Mia'], null, 'all_found', []]);
});

test('co-op: the team wins only by finding every word', async () => {
  await db.query("select change_settings($1, 'coop', 'space', 's', 300)", [host]);
  const mia = await join('Mia');
  let g = await start();
  await claim(g, mia, g.words[0]);
  await db.query("update games set starts_at = now() - interval '1 hour', ends_at = now() - interval '1 second' where id = $1", [g.id]);
  assert.ok((await one('select * from tidy_up()')).games_ended >= 1);
  let end = await one('select * from game_results where game_id = $1', [g.id]);
  assert.deepEqual([end.team_won, end.words_found, end.words_missed.length, end.winners], [false, 1, 7, null]);
  await db.query('select play_again($1)', [host]); assert.equal(await status(), 'lobby');
  g = await start(); for (const w of g.words) await claim(g, mia, w);
  assert.equal((await one('select team_won from game_results where game_id = $1', [g.id])).team_won, true);
  assert.equal((await one('select round from games where id = $1', [g.id])).round, 2);
});

test('the next game avoids words the room has just had', async () => {
  await join('Mia');
  const g = await start(); for (const w of g.words) await claim(g, host, w);
  const next = (await db.query('select pick_words($1) as w', [room.room_id])).map((r) => r.w);
  assert.equal(next.filter((w) => g.words.some((x) => x.text === w)).length, 0);
});

test('joining late starts on zero, and leaving keeps your finds', async () => {
  const mia = await join('Mia'), g = await start();
  await claim(g, mia, g.words[0]);
  const jun = await join('Jun');
  assert.equal((await claim(g, jun, g.words[1])).outcome, 'found');
  await db.query('select leave_room($1)', [mia]);
  await fails('not_in_this_game', () => claim(g, mia, g.words[2]));
  const ana = await player(await join('Ana'));
  assert.equal(ana.color_slot, 3, "a color already on the grid is not handed out again");
  assert.equal((await one('select words_found from game_standings where game_id = $1 and player_id = $2', [g.id, mia])).words_found, 1);
});

test('an empty room closes after ten minutes', async () => {
  await db.query('select leave_room($1)', [host]);
  await db.query('select * from tidy_up()'); assert.equal(await status(), 'lobby');
  await db.query("update rooms set empty_since = now() - interval '11 minutes' where id = $1", [room.room_id]);
  await db.query('select * from tidy_up()'); assert.equal(await status(), 'closed');
  await fails('room_closed', () => join('Late'));
});

const away = (id, ago = '61 seconds') => db.query('update players set is_connected = false where id = $1', [id]).then(() => db.query('update players set gone_since = now() - $2::interval where id = $1', [id, ago]));
const release = async () => (await db.query('select release_absent() as id')).map((r) => r.id);
const hostNow = async () => (await one('select host_id from rooms where id = $1', [room.room_id])).host_id;

test('nicknames nobody can see are refused, and the browser cleans them the same way', async () => {
  const names = ['Sam', '  Sam  ', 'S\u200bam', '\u200b\u200d', ' \u3164\u2800 ', '\u00a0', '', 'Mia\t\nLee', '\u202eSam', '\ufeffJun', 'abcdefghijklmno pq', 'Zo\u00eb 🐙', '🐙'.repeat(20), 'Jos\u00e9', '李小龍'];
  for (const n of names) assert.equal((await one('select clean_nickname($1) as n', [n])).n, cleanNickname(n), JSON.stringify(n));
  assert.deepEqual([cleanNickname('S\u200bam'), cleanNickname(' \u3164\u2800 '), cleanNickname('Mia\t\nLee')], ['Sam', '', 'Mia Lee']);
  await fails('nickname_missing', () => join('\u200b\u3164 '));
  assert.equal((await player(await join('S\u200bam', 'bun', 't-x'))).nickname, 'Sam 2');
});

test('only the host can close a room, and then nobody can join', async () => {
  const mia = await join('Mia');
  await fails('not_the_host', () => db.query('select close_room($1)', [mia]));
  const g = await start();
  await db.query('select close_room($1)', [host]);
  assert.equal(await status(), 'closed');
  assert.equal((await one('select end_reason from games where id = $1', [g.id])).end_reason, 'abandoned');
  await fails('room_closed', () => join('Jun'));
});

test('lobby: someone gone for a minute loses their place, but only while somebody else is connected', async () => {
  const mia = await join('Mia');
  await away(mia, '59 seconds'); assert.ok(!(await release()).includes(room.room_id));
  await away(host); await away(mia); assert.ok(!(await release()).includes(room.room_id), 'nobody is connected, so nobody is freed');
  await db.query('select set_connected($1, true)', [mia]);
  assert.ok((await release()).includes(room.room_id));
  assert.ok((await player(host)).left_at); assert.equal(await hostNow(), mia);
});

test('game and results: an absent host hands over but keeps their place', async () => {
  const mia = await join('Mia'), jun = await join('Jun'), g = await start();
  await db.query('select set_connected($1, false)', [mia]); await away(host);
  await release();
  assert.equal(await hostNow(), jun, 'the longest-present player who is connected');
  assert.equal((await player(host)).left_at, null);
  assert.equal((await claim(g, host, g.words[0])).outcome, 'found');
});

test('starting the server marks everyone as disconnected', async () => {
  await db.query('select reset_connections()');
  const p = await player(host); assert.equal(p.is_connected, false); assert.ok(p.gone_since);
  assert.ok((await one('select empty_since from rooms where id = $1', [room.room_id])).empty_since);
  await db.query('select set_connected($1, true)', [host]);
  assert.equal((await player(host)).gone_since, null);
});

test('no function is open to the public', async () => {
  const open = await db.query('select p.proname from pg_proc p where p.pronamespace = current_schema()::regnamespace and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))');
  assert.deepEqual(open, []);
});
