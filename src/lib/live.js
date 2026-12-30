/* The live connection to one room. It keeps the latest state, reconnects by itself, and says when something changed.

   const live = new Live('k7tqmz')
   live.phase      connecting, guest (may join), in (has a place), no (see why), replaced (another tab plays), left
   live.lost       true while reconnecting
   live.room       the full state, once in; live.me is you in it
   live.preview    what the join screen shows, while a guest
   live.subscribe(tell)       after every change
   live.onCursor(tell)        somebody's cursor. Many a second, so it skips the state
   live.change({ grid: 'm' }) the host picks the next game. live.picked is what the server has not confirmed yet
   live.claim(stroke)         a promise: found, taken, no_word, too_late, not_started or no_answer
   live.now()                 the server's clock */
import { listNames } from './settings.js';
import { mySecret } from './me.js';

const BEAT = 10000, ANSWER = 4000, SOON = 500, LATEST = 10000, SEND_EVERY = 50, NOTE = 5000;
const REFUSED = {
  need_two_players: 'You need one more connected friend to start.',
  not_the_host: 'Only the host can do that.',
  server_trouble: 'That did not work. Try again in a moment.',
};

export class Live {
  constructor(code) {
    this.code = code; this.phase = 'connecting'; this.lost = false; this.room = null; this.preview = null; this.why = ''; this.wait = 0;
    this.joining = false; this.problem = ''; this.freed = false; this.note = null; this.early = false;
    this.listeners = new Set(); this.cursors = new Set(); this.claims = new Map(); this.n = 0; this.tries = 0;
    this.picked = {}; this.picking = 0;
    this.offset = 0; this.best = Infinity;
    this.back = () => { if (document.hidden || this.ended) return; if (this.ws?.readyState === 1) this.check(true); else this.connect(); };
    document.addEventListener('visibilitychange', this.back); addEventListener('online', this.back); addEventListener('pageshow', this.back);
    this.beat = setInterval(() => this.check(), BEAT);
    this.connect();
  }
  get me() { return this.room?.people.find((p) => p.id === this.room.you) ?? null; }
  get host() { return this.room?.people.find((p) => p.id === this.room.host) ?? null; }
  get isHost() { return !!this.room && this.room.host === this.room.you; }
  now() { return Date.now() + this.offset; }
  subscribe(tell) { this.listeners.add(tell); return () => this.listeners.delete(tell); }
  onCursor(tell) { this.cursors.add(tell); return () => this.cursors.delete(tell); }
  changed() { this.listeners.forEach((tell) => tell()); }
  /* A short message on screen, for whoever is reading */
  say(text, ms = NOTE) {
    clearTimeout(this.noting); this.note = { text, key: ++this.n };
    this.noting = setTimeout(() => { this.note = null; this.changed(); }, ms); this.changed();
  }

  // ---------- The connection ----------

  connect() {
    clearTimeout(this.retry); clearTimeout(this.waiting);
    if (this.closed) return;
    this.drop();
    this.ended = false; this.pinged = 0;
    const ws = this.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/live');
    this.opening = setTimeout(() => this.failed(ws), 10000);
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', code: this.code, token: mySecret() })); this.best = Infinity; for (const at of [0, 300, 700]) setTimeout(() => this.ping(ws), at); };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => this.failed(ws);
  }
  drop() { const ws = this.ws; this.ws = null; clearTimeout(this.opening); if (ws) { ws.onopen = ws.onclose = ws.onmessage = null; if (ws.readyState < 2) ws.close(); } }
  /* Try again, waiting a little longer each time, and never all at the same moment */
  failed(ws) {
    if (ws !== this.ws) return;
    this.drop();
    for (const answer of this.claims.values()) answer({ outcome: 'no_answer' });
    this.claims.clear(); this.picked = {}; this.picking = 0;
    if (this.closed || this.ended) return;
    this.lost = true; this.joining = false;
    this.retry = setTimeout(() => this.connect(), Math.min(LATEST, SOON * 2 ** this.tries++) * (0.75 + Math.random() * 0.5));
    this.changed();
  }
  send(message) { if (this.ws?.readyState !== 1) return false; this.ws.send(JSON.stringify(message)); return true; }
  ping(ws = this.ws) { if (ws && ws === this.ws && ws.readyState === 1) { this.pinged ||= Date.now(); this.send({ t: 'time', at: Date.now() }); } }
  /* A connection can die without anybody saying so. A question nobody answered shows it.
     Back from a locked phone or another tab, also ask for everything that was missed */
  check(everything) {
    const ws = this.ws; if (!ws || ws.readyState !== 1) return;
    if (this.pinged && Date.now() - this.pinged > ANSWER) { this.failed(ws); if (everything) this.connect(); return; }
    this.ping();
    if (!everything) return;
    this.best = Infinity; this.sync();
    clearTimeout(this.waiting); this.waiting = setTimeout(() => { if (this.pinged && ws === this.ws) { this.failed(ws); this.connect(); } }, ANSWER);
  }
  sync() { this.send({ t: 'sync' }); }
  /* Try again, or take over from another tab */
  again() { this.why = ''; this.tries = 0; if (this.phase === 'no' || this.phase === 'replaced') this.phase = 'connecting'; this.connect(); this.changed(); }
  close() {
    this.closed = true; this.drop(); clearInterval(this.beat); for (const t of [this.retry, this.waiting, this.noting, this.sending]) clearTimeout(t);
    document.removeEventListener('visibilitychange', this.back); removeEventListener('online', this.back); removeEventListener('pageshow', this.back);
    this.listeners.clear(); this.cursors.clear();
  }

  // ---------- What the server says ----------

  receive(m) {
    if (m.t === 'at') { this.cursors.forEach((tell) => tell(m)); return; }
    if (m.t === 'time') {
      // The quickest answer gives the best idea of the server's clock
      const took = Date.now() - m.at; this.pinged = 0;
      if (took >= 0 && took <= this.best) { this.best = took; const was = this.offset; this.offset = m.now + took / 2 - Date.now(); if (Math.abs(this.offset - was) > 30) this.changed(); }
      return;
    }
    if (m.t === 'claim') { this.claims.get(m.n)?.(m); this.claims.delete(m.n); return; }
    if (m.t === 'settings') { this.settled(); this.changed(); return; }
    const on = { guest: this.onGuest, room: this.onRoom, people: this.onPeople, found: this.onFound, refused: this.onRefused, no: this.onNo, replaced: this.onEnd, left: this.onEnd }[m.t];
    if (!on) return;
    if (m.t === 'guest' || m.t === 'room') { this.lost = false; this.tries = 0; clearTimeout(this.opening); }
    on.call(this, m); this.changed();
  }
  onGuest(m) {
    if (this.phase === 'in') { this.freed = true; this.room = null; } // away too long, or taken out
    this.phase = 'guest'; this.preview = m; this.joining &&= m.count < 8;
  }
  onRoom(m) {
    if (this.best === Infinity) this.offset = m.now - Date.now();
    const was = this.room; this.room = m; this.phase = 'in'; this.preview = null; this.freed = false;
    this.early = m.status === 'results' && (was ? this.early : !m.joined); // opened on a result: it can skip the ceremony
    if (was) this.hostNews(was);
    if (m.joined) this.joinNews();
    this.joining = false;
  }
  joinNews() {
    const { nickname, avatar } = this.asked ?? {}, me = this.me, said = [];
    if (nickname && me.name !== nickname) said.push(`that name was taken, so you are ${me.name}`);
    if (avatar && me.avatar !== avatar) said.push('that picture was taken, so you have another one');
    if (said.length) { const text = listNames(said); this.say(text[0].toUpperCase() + text.slice(1) + '.', 7000); }
  }
  onPeople(m) {
    if (!this.room) return;
    const was = this.room;
    this.room = { ...was, people: m.people, host: m.host, game: was.game && m.players ? { ...was.game, players: m.players } : was.game };
    this.hostNews(was);
  }
  hostNews(was) {
    if (was.host === this.room.host || !this.host) return;
    const old = was.people.find((p) => p.id === was.host), stays = this.room.people.some((p) => p.id === was.host);
    this.say(`${old ? old.name + (stays ? ' is away. ' : ' left. ') : ''}${this.isHost ? 'You are' : this.host.name + ' is'} the host now.`, 7000);
  }
  onFound({ game, t, ...word }) {
    const g = this.room?.game;
    if (!g || g.id !== game || !g.words.some((w) => w.text === word.text)) { this.sync(); return; }
    this.room = { ...this.room, game: { ...g, words: g.words.map((w) => (w.text === word.text ? word : w)) } };
  }
  onRefused(m) {
    if (this.phase === 'guest') { this.joining = false; this.problem = m.why; return; }
    if (m.to === 'claim') return;
    if (m.to === 'settings') { this.settled(); if (m.why === 'game_running') return; } // picked just as the game began
    this.say(REFUSED[m.why] ?? REFUSED.server_trouble); this.sync();
  }
  onNo(m) { this.phase = 'no'; this.why = m.why; this.wait = m.wait ?? 0; this.finish(); }
  onEnd(m) { this.phase = m.t; this.finish(); }
  finish() { this.ended = true; this.lost = false; this.joining = false; this.drop(); }

  // ---------- What you do ----------

  join(nickname, avatar) {
    if (this.joining) return;
    this.asked = { nickname, avatar }; this.problem = '';
    this.joining = this.send({ t: 'join', nickname, avatar }); this.changed();
  }
  start() { this.send({ t: 'start' }); }
  playAgain() { this.send({ t: 'again' }); }
  /* Your own pick shows at once. When every press is answered, the server's state counts again */
  change(pick) {
    if (!this.send({ t: 'settings', ...pick })) return;
    this.picking++; this.picked = { ...this.picked, ...pick }; this.changed();
  }
  settled() { this.picking = Math.max(0, this.picking - 1); if (!this.picking) this.picked = {}; }
  cancel() { return this.send({ t: 'cancel' }); }
  /* Resolves when the server has let go of the place, or after a moment without an answer */
  leave() {
    return new Promise((done) => {
      const stop = this.subscribe(() => { if (this.phase === 'left') end(); }), timer = setTimeout(() => end(), 1500), end = () => { stop(); clearTimeout(timer); done(); };
      if (!this.send({ t: 'leave' })) end();
    });
  }
  claim({ r, c, dr, dc, len }) {
    const n = ++this.n, game = this.room?.game?.id;
    return new Promise((done) => {
      const timer = setTimeout(() => { this.claims.delete(n); done({ outcome: 'no_answer' }); this.sync(); }, ANSWER);
      this.claims.set(n, (m) => { clearTimeout(timer); done(m); });
      if (!this.send({ t: 'claim', n, game, from: [r, c], to: [r + dr * len, c + dc * len] })) { this.claims.delete(n); clearTimeout(timer); done({ outcome: 'no_answer' }); }
    });
  }

  /* Your cursor, at most 20 times a second. place is 'lobby' or 'game'; ink and drag are the stroke so far */
  cursor(place) {
    let pts = [], ink, drag = null, last = 0;
    const round = (v) => Math.round(v * 1000) / 1000;
    const flush = () => {
      clearTimeout(this.sending); this.sending = 0; last = performance.now();
      if (!pts.length) return;
      // While drawing every point counts, otherwise only where the cursor is now
      const all = ink ? pts : pts.slice(-1), skip = Math.ceil(all.length / 40);
      this.send({ t: 'at', in: place, pts: all.filter((_, i) => i % skip === 0 || i === all.length - 1).slice(-40), ...(ink && { ink }), ...(drag && { drag }) });
      pts = []; if (ink === 'start') ink = 'on'; else if (ink === 'end') ink = undefined;
    };
    return {
      move(x, y, mark) {
        if (mark?.ink && mark.ink !== 'on') { flush(); ink = mark.ink; }
        const lifted = drag && !mark?.drag; if (lifted) flush(); // the marker's last length, before it is let go
        drag = mark?.drag ?? null;
        pts.push([round(x), round(y)]);
        if (lifted || (mark?.ink && mark.ink !== 'on')) flush();
        else this.later();
      },
      later: () => { this.sending ||= setTimeout(flush, Math.max(0, SEND_EVERY - (performance.now() - last))); },
      off: () => { flush(); drag = null; this.send({ t: 'at', in: place, off: true }); },
    };
  }
}
