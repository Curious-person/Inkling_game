/* Plays one sample game through the database rules and prints the result. Uses a throwaway database */
import { buildBoard } from '../src/lib/board.js';
import { connect, migrate } from './db.js';

const db = await connect({ memory: true });
await migrate(db);
const [room] = await db.query("select * from create_room('Sam', 'cap', 'token-sam', 'race', 'animals', 'm', 300)");
const join = async (name, pic) => (await db.query('select join_room($1, $2, $3, $4) as id', [room.room_code, name, pic, 'token-' + name]))[0].id;
const crew = [room.player_id, await join('Mia', 'curls'), await join('Jun', 'phones')];
console.log(`Room ${room.room_code}: 3 players`);

const words = (await db.query('select pick_words($1) as w', [room.room_id])).map((r) => r.w), grid = buildBoard(words, 12, 1 + Math.floor(Math.random() * 1e6));
const [{ id: game }] = await db.query("select start_game($1, $2, $3, '0 seconds') as id", [crew[0], grid.letters.join(''), JSON.stringify(grid.words)]);
for (let r = 0; r < 12; r++) console.log('  ' + grid.letters.slice(r * 12, r * 12 + 12).join(' '));
for (const [i, w] of grid.words.entries()) {
  const n = w.text.length - 1, who = crew[[0, 1, 0, 2, 1, 0][i % 6]];
  await db.query('select * from claim_word($1, $2, $3, $4, $5, $6)', [game, who, w.r, w.c, w.r + w.dr * n, w.c + w.dc * n]);
}
for (const s of await db.query('select * from game_standings where game_id = $1 order by place', [game])) console.log(`${s.place}. ${s.nickname.padEnd(5)} ${s.words_found}  ${s.words.join(', ')}`);
const [end] = await db.query('select * from game_results where game_id = $1', [game]);
console.log(`${end.winners.join(' and ')} won, ${end.words_found} of ${end.words_total} words found`);
await db.close();
