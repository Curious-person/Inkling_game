/* One open room: who is connected to it, and everything they are told.
   The rules are SQL functions. This file calls them, one request at a time per room, so everybody hears about
   changes in the same order. Cursors and unfinished strokes skip the line and are never stored. */
import { randomInt } from 'node:crypto';
import { buildBoard } from '../src/lib/board.js';

const RULES = new Set(['room_full', 'room_not_found', 'room_closed', 'need_two_players', 'not_the_host', 'game_running', 'not_in_this_game', 'game_not_found', 'nickname_missing', 'token_missing']);
/* The code at the start of a broken rule's message, or null when something else went wrong */
export const ruleOf = (error) => { const code = String(error?.message).split(':')[0]; return RULES.has(code) ? code : null; };
/* A setting that does not exist: the database refuses it */
export const isBadValue = (error) => /^2[23]/.test(error?.code ?? '');

const ROOM = `select r.id, r.code, r.status, r.mode, r.theme_id as theme, t.name as theme_name, r.grid_id as grid, s.size, s.word_count, r.time_limit, r.host_id, r.created_at, clock_timestamp() as now,
  (select count(*)::int from games where room_id = r.id) as rounds
  from rooms r join themes t on t.id = r.theme_id join grid_sizes s on s.id = r.grid_id where r.code = $1`;
const PEOPLE = `select p.id, p.nickname as name, p.avatar_id as avatar, c.hex as color, c.text_hex as ink, p.is_connected as here
  from players p join player_colors c on c.slot = p.color_slot where p.room_id = $1 and p.left_at is null order by p.joined_at`;
const ROSTER = `select g.player_id as id, g.nickname as name, g.avatar_id as avatar, c.hex as color, c.text_hex as ink
  from game_players g join player_colors c on c.slot = g.color_slot where g.game_id = $1 order by g.joined_at`;
// A word's place is sent only once somebody has found it
const PLACE = 'w.found_by as by, w.row_start as r, w.col_start as c, w.row_step as dr, w.col_step as dc';
const word = ({ text, by, r, c, dr, dc }) => (by ? { text, by, r, c, dr, dc } : { text });

export class Room {
  constructor(house, code) {
    this.house = house; this.db = house.db; this.code = code;
    this.seats = new Map(); // player id -> their connection
    this.guests = new Set(); // looking at the join screen
    this.line = Promise.resolve();
  }
  run(job) { const done = this.line.then(job); this.line = done.catch(() => {}); return done; }
  get empty() { return !this.seats.size && !this.guests.size; }
  async row() {
    const row = (await this.db.query(ROOM, [this.code]))[0];
    if (row) { this.id = row.id; this.status = row.status; this.host = row.host_id; this.house.clock(row.now); }
    return row;
  }
  settings(row) { return { mode: row.mode, theme: row.theme_name, size: row.size, words: row.word_count, seconds: row.time_limit }; }

  // ---------- What people are told ----------

  tell(message) { const text = JSON.stringify(message); for (const v of this.seats.values()) v.sendText(text); }

  /* Everything a player's screen needs */
  async full() {
    const row = await this.row(), people = await this.db.query(PEOPLE, [row.id]);
    return { t: 'room', now: this.house.now(), code: row.code, status: row.status, host: row.host_id, madeAt: +row.created_at, settings: this.settings(row), people, game: await this.game(row),
      rounds: row.rounds, pick: { mode: row.mode, theme: row.theme, grid: row.grid, seconds: row.time_limit } };
  }
  async game(row) {
    this.gameId = null;
    if (row.status !== 'playing' && row.status !== 'results') return null;
    const g = (await this.db.query('select id, mode, size, letters, status, starts_at, ends_at, end_reason from games where room_id = $1 order by round desc limit 1', [row.id]))[0];
    if (!g) return null;
    const [players, words] = [await this.db.query(ROSTER, [g.id]), await this.db.query(`select w.text, ${PLACE} from game_words w where w.game_id = $1 order by w.id`, [g.id])];
    this.gameId = g.id; this.wakeAt(row.status === 'playing' ? +g.ends_at : 0);
    const over = g.status === 'finished' ? { reason: g.end_reason, winners: (await this.db.query('select player_id as id from game_standings where game_id = $1 and place = 1 and words_found > 0', [g.id])).map((w) => w.id) } : null;
    return { id: g.id, mode: g.mode, size: g.size, letters: g.letters, startsAt: +g.starts_at, endsAt: +g.ends_at, players, words: words.map(word), over };
  }
  /* What someone who has not joined may know. No player ids, nothing about the words */
  async preview() {
    const row = await this.row(), people = await this.db.query(PEOPLE, [row.id]);
    return { t: 'guest', code: row.code, status: row.status, host: people.find((p) => p.id === row.host_id)?.name ?? null, settings: this.settings(row), count: people.length, taken: people.map((p) => p.avatar) };
  }
  /* The whole state, to everyone or to one person */
  async refresh(only, extra) {
    const state = await this.full();
    for (const [id, v] of only ? [[only.player, only]] : this.seats) v.send({ ...state, you: id, ...(v === only ? extra : null) });
    if (!only) await this.tellGuests();
  }
  async tellGuests() { if (this.guests.size) { const p = await this.preview(); for (const v of this.guests) v.send(p); } }
  /* A small update: who is here */
  async people(except) {
    const row = await this.row(), people = await this.db.query(PEOPLE, [row.id]);
    const message = { t: 'people', host: row.host_id, people, players: this.gameId ? await this.db.query(ROSTER, [this.gameId]) : null };
    for (const v of this.seats.values()) if (v !== except) v.send(message);
    await this.tellGuests();
  }
  shut(why) {
    this.wakeAt(0);
    for (const v of [...this.seats.values(), ...this.guests]) { v.send({ t: 'no', why }); v.room = null; v.close(4000); }
    this.seats.clear(); this.guests.clear();
  }
  /* The game ends the moment its time is up, not at the next round of tidying */
  wakeAt(time) {
    clearTimeout(this.waking);
    if (time) this.waking = setTimeout(() => this.house.tidy(), Math.max(0, time - this.house.now()) + 30);
  }

  // ---------- Coming and going ----------

  /* A browser opened this room. It goes straight to its own place if it has one */
  async hello(v) {
    const row = await this.row();
    const player = row && row.status !== 'closed' && (await this.db.query('select find_player($1, $2) as id', [row.id, v.token]))[0].id;
    if (!player) {
      const wait = this.house.lookedUp(v.ip, !!row);
      const why = wait ? 'too_many_tries' : !row ? 'room_not_found' : row.status === 'closed' ? 'room_closed' : null;
      if (why) { v.room = null; v.send({ t: 'no', why, wait }); v.close(4000); return; }
      if (!v.open) return;
      this.guests.add(v); v.send(await this.preview());
      return;
    }
    await this.seat(v, player);
  }
  async seat(v, player, extra) {
    if (!v.open) { if (extra) await this.db.query('select set_connected($1, false)', [player]); return; } // gone while joining: the place waits for them
    const old = this.seats.get(player);
    this.guests.delete(v); v.player = player; this.seats.set(player, v);
    // The newest tab plays. The older one is let go first, so its closing says nothing about the player
    if (old) { old.player = null; old.room = null; old.send({ t: 'replaced' }); old.close(4001); }
    await this.db.query('select set_connected($1, true)', [player]);
    await this.refresh(v, extra);
    await this.people(v);
  }
  async join(v, { nickname, avatar }) {
    if (v.player) return;
    try {
      const { id } = (await this.db.query('select join_room($1, $2, $3, $4) as id', [this.code, nickname, avatar, v.token]))[0];
      await this.seat(v, id, { joined: true });
    } catch (e) {
      const why = ruleOf(e); if (!why) throw e;
      if (why === 'room_closed') { this.guests.delete(v); v.room = null; v.send({ t: 'no', why }); v.close(4000); return; }
      v.send({ t: 'refused', why }); v.send(await this.preview());
    }
  }
  /* The connection ended. Their place is kept */
  async gone(v) {
    this.guests.delete(v);
    if (!v.player || this.seats.get(v.player) !== v) return;
    this.seats.delete(v.player);
    this.tell({ t: 'at', id: v.player, off: true });
    await this.db.query('select set_connected($1, false)', [v.player]);
    await this.people();
  }
  async leave(v) {
    const { player } = v;
    await this.db.query('select leave_room($1)', [player]);
    this.seats.delete(player); v.player = null; v.room = null;
    v.send({ t: 'left' }); v.close(4000);
    this.tell({ t: 'at', id: player, off: true });
    await this.people();
  }

  // ---------- Playing ----------

  async start(v) {
    await this.db.query('select room_for_host($1)', [v.player]); // refuses anyone else before the work of building a grid
    const row = await this.row(), words = (await this.db.query('select pick_words($1) as w', [row.id])).map((r) => r.w);
    const grid = buildBoard(words, row.size, randomInt(1, 680000)); // larger seeds would be rounded off inside buildBoard
    await this.db.query('select start_game($1, $2, $3, $4)', [v.player, grid.letters.join(''), JSON.stringify(grid.words), this.house.countdown]);
    await this.refresh();
  }
  async claim(v, { n, game, from, to }) {
    const answer = (outcome, more) => v.send({ t: 'claim', n, outcome, ...more });
    if (!this.gameId || game !== this.gameId || this.status !== 'playing') { answer('too_late'); return; }
    const [c] = await this.db.query('select * from claim_word($1, $2, $3, $4, $5, $6)', [game, v.player, ...from, ...to]);
    answer(c.outcome, c.outcome === 'taken' ? { word: c.word, by: c.found_by } : null);
    if (c.outcome === 'found') {
      const [w] = await this.db.query(`select w.text, ${PLACE} from game_words w where w.game_id = $1 and w.text = $2`, [game, c.word]);
      this.tell({ t: 'found', game, ...word(w) });
    }
    if (c.outcome === 'too_late' || (c.outcome === 'found' && !c.words_left)) await this.refresh();
  }
  /* Between games the host may change any of the four; what is left out stays as it is */
  async change(v, { mode, theme, grid, seconds }) {
    const now = await this.row();
    await this.db.query('select change_settings($1, $2, $3, $4, $5)', [v.player, mode ?? now.mode, theme ?? now.theme, grid ?? now.grid, seconds ?? now.time_limit]);
    await this.refresh();
    v.send({ t: 'settings' });
  }
  async again(v) { await this.db.query('select play_again($1)', [v.player]); this.wakeAt(0); await this.refresh(); }
  async cancel(v) { await this.db.query('select close_room($1)', [v.player]); this.status = 'closed'; this.shut('room_closed'); }

  /* Passed straight on, never stored. Slow connections skip some */
  pass(v, message) {
    const text = JSON.stringify({ t: 'at', id: v.player, ...message });
    for (const o of this.seats.values()) if (o !== v && !o.busy) o.sendText(text);
  }
}
