/* The live server: a small HTTP API, and a WebSocket at /live. Only this side talks to the database.
   createApp({ db, site }) -> { listen, close, tidy, server }. site(req, res) serves the pages.

   Browser to server                       Server to browser
     hello  { code, token }                  guest    what the join screen shows
     join   { nickname, avatar }             room     the full state; .you is the reader's player id
     start, again, cancel, leave             people   who is here, and who the host is
     settings { mode, theme, grid, seconds } settings your change is in; everyone got a new room before it
     claim  { n, game, from, to }            found    a word and its place
     at     cursor, ink or drag              claim    { n, outcome }, the answer to a claim
     sync   asks for the full state          at       somebody's cursor
     time   { at }                           time     { at, now }
                                             refused  { why }: that did not work, carry on
                                             no       { why }: this room is not for you; the connection ends
                                             left, replaced */
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { Budget } from './limits.js';
import { Room, isBadValue, ruleOf } from './room.js';

const CODE = /^[a-hjkmnp-z2-9]{6}$/, TOKEN = /^[\w-]{20,100}$/;
const MISS = 6; // a wrong code costs as much as this many right ones
const text = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0');
const whole = (v) => Number.isInteger(v) && v >= 0 && v < 32;
const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(whole);
const step = (v) => v === -1 || v === 0 || v === 1;
const point = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Math.abs(n) <= 40);

/* A cursor message with only the parts we know, or null */
function cursor(m) {
  if (m.in !== 'lobby' && m.in !== 'game') return null;
  if (m.off === true) return { in: m.in, off: true };
  if (!Array.isArray(m.pts) || !m.pts.length || m.pts.length > 40 || !m.pts.every(point)) return null;
  const out = { in: m.in, pts: m.pts };
  if (['start', 'on', 'end'].includes(m.ink)) out.ink = m.ink;
  if (m.drag && whole(m.drag.r) && whole(m.drag.c) && step(m.drag.dr) && step(m.drag.dc) && whole(m.drag.len)) { const { r, c, dr, dc, len } = m.drag; out.drag = { r, c, dr, dc, len }; }
  return out;
}

/* One browser's connection */
class Visitor {
  constructor(ws, ip) { this.ws = ws; this.ip = ip; this.room = null; this.player = null; this.token = null; this.alive = true; this.tokens = 80; this.at = Date.now(); this.excess = 0; }
  get open() { return this.ws.readyState === 1; }
  get busy() { return this.ws.bufferedAmount > 65536; }
  send(message) { this.sendText(JSON.stringify(message)); }
  sendText(t) { if (this.open) this.ws.send(t); }
  close(code) { this.ws.close(code); }
  // 50 messages a second, with some room for a burst. Whoever keeps going far beyond that is cut off
  allowed() {
    const now = Date.now(); this.tokens = Math.min(80, this.tokens + (now - this.at) * 0.05); this.at = now;
    if (this.tokens >= 1) { this.tokens--; this.excess = Math.max(0, this.excess - 0.5); return true; }
    if (++this.excess > 300) this.ws.close(1008);
    return false;
  }
}

export function createApp({ db, site = (req, res) => { res.writeHead(404).end(); }, countdown = '3 seconds', tidyEvery = 3000, pingEvery = 10000, lookups = 60, rooms: newRooms = 20, address = process.env.SITE_URL, proxied = !!process.env.TRUST_PROXY, onRender = !!process.env.RENDER } = {}) {
  const rooms = new Map(), visitors = new Set(), looks = new Budget(lookups), makes = new Budget(newRooms);
  let skew = 0, closing = false, tidying = null;
  const house = {
    db, countdown,
    // Times are the database's, because it judges the claims. A Postgres elsewhere may run a little ahead or behind
    now: () => Date.now() + skew,
    clock: (now) => { skew = +now - Date.now(); },
    // How long this visitor has to wait. Finding a room is cheap, guessing is not
    lookedUp(ip, hit) { const wait = looks.wait(ip); if (!wait) looks.charge(ip, hit ? 1 : MISS); return wait; },
    tidy: () => { tidying ??= tidy().catch((e) => { if (!closing) console.error('Tidying up failed:', e.message); }).finally(() => { tidying = null; }); return tidying; },
  };
  const roomFor = (code) => { let r = rooms.get(code); if (!r) rooms.set(code, r = new Room(house, code)); return r; };
  const forget = (room) => { if (room.empty) { clearTimeout(room.waking); if (rooms.get(room.code) === room) rooms.delete(room.code); } };

  /* Ends games and closes rooms whose time has come, frees the places of people who are gone, and tells everyone */
  async function tidy() {
    looks.tidy(); makes.tidy();
    await db.query('select * from tidy_up()');
    const changed = new Set((await db.query('select release_absent() as id')).map((r) => r.id)), open = [...rooms.values()].filter((r) => r.id);
    if (!open.length) return;
    const now = new Map((await db.query('select id, status from rooms where id = any($1)', [open.map((r) => r.id)])).map((r) => [r.id, r.status]));
    await Promise.all(open.map((room) => (now.get(room.id) !== room.status || changed.has(room.id)) && room.run(async () => {
      const was = room.status, row = await room.row();
      if (!row || row.status === 'closed') room.shut('room_closed'); else if (row.status !== was) await room.refresh(); else await room.people();
    })));
  }

  // ---------- HTTP ----------

  // Render adds its own proxies to the end of x-forwarded-for, so there the visitor is in cf-connecting-ip.
  // Anywhere else a visitor could write that header themselves, so it is not believed
  const ipOf = (req) => (proxied && onRender && String(req.headers['cf-connecting-ip'] ?? '').trim()) || (proxied && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || req.socket.remoteAddress;
  const own = (req) => {
    const from = req.headers.origin; if (!from) return false;
    try { const { host } = new URL(from); return host === req.headers.host || (!!address && host === new URL(address).host); } catch { return false; }
  };
  const reply = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body)); };
  const tokenOf = (req) => { const t = req.headers['x-inkling-player']; return TOKEN.test(t ?? '') ? t : null; };
  async function body(req) {
    let size = 0; const parts = [];
    for await (const part of req) { size += part.length; if (size > 2048) throw Object.assign(new Error('too_big'), { status: 413 }); parts.push(part); }
    try { return Object(JSON.parse(Buffer.concat(parts).toString())); } catch { throw Object.assign(new Error('bad_request'), { status: 400 }); }
  }
  async function api(req, res, path) {
    // The host asks this to see that the server is up. It comes from inside, so nothing about the visitor is checked
    if (path === '/api/health' && req.method === 'GET') return reply(res, 200, { ok: true });
    if (path === '/api/rooms' && req.method === 'POST') {
      if (!own(req)) return reply(res, 403, { error: 'wrong_address' });
      const b = await body(req), token = tokenOf(req);
      if (!token || !['nickname', 'avatar', 'mode', 'theme', 'grid'].every((k) => text(b[k], 100)) || !Number.isInteger(b.seconds)) return reply(res, 400, { error: 'bad_request' });
      const wait = makes.take(ipOf(req)); if (wait) return reply(res, 429, { error: 'too_many_tries', wait });
      try {
        const [r] = await db.query('select room_code from create_room($1, $2, $3, $4, $5, $6, $7)', [b.nickname, b.avatar, token, b.mode, b.theme, b.grid, b.seconds]);
        // Nobody is connected until their browser opens the room, so an abandoned one closes by itself
        await db.query('select set_connected(host_id, false) from rooms where code = $1', [r.room_code]);
        return reply(res, 201, { code: r.room_code });
      } catch (e) {
        if (ruleOf(e)) return reply(res, 400, { error: ruleOf(e) });
        if (isBadValue(e)) return reply(res, 400, { error: 'bad_request' });
        throw e;
      }
    }
    const code = path.match(/^\/api\/rooms\/(\w{1,20})$/)?.[1].toLowerCase();
    if (code && req.method === 'GET') {
      const ip = ipOf(req);
      const [r] = CODE.test(code) ? await db.query('select r.id, r.status, (select count(*)::int from players where room_id = r.id and left_at is null) as count, find_player(r.id, $2) as me from rooms r where r.code = $1', [code, tokenOf(req) ?? '']) : [];
      const wait = r?.me ? 0 : house.lookedUp(ip, !!r); if (wait) return reply(res, 429, { error: 'too_many_tries', wait });
      if (!r) return reply(res, 404, { error: 'room_not_found' });
      if (r.status === 'closed') return reply(res, 410, { error: 'room_closed' });
      if (r.count >= 8 && !r.me) return reply(res, 409, { error: 'room_full' });
      return reply(res, 200, { code, playing: r.status === 'playing', guests: r.count - 1, mine: !!r.me });
    }
    return reply(res, 404, { error: 'not_found' });
  }
  const server = createServer(async (req, res) => {
    try {
      const path = req.url.split('?')[0];
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'same-origin'); // the address holds the room's code
      if (path.startsWith('/api/')) await api(req, res, path); else await site(req, res);
    } catch (e) {
      if (!e.status) console.error('Request failed:', e.message);
      if (!res.headersSent) reply(res, e.status ?? 500, { error: e.status ? e.message : 'server_trouble' }); else res.end();
    }
  });

  // ---------- Live ----------

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    if (req.url.split('?')[0] !== '/live') { if (!site.upgrades) socket.destroy(); return; } // in development Vite has a connection of its own
    if (closing || !own(req)) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => connected(ws, ipOf(req)));
  });
  const HOST = { start: 'start', again: 'again', cancel: 'cancel' };

  function connected(ws, ip) {
    const v = new Visitor(ws, ip); visitors.add(v);
    const patience = setTimeout(() => { if (!v.token) ws.terminate(); }, 10000);
    ws.on('pong', () => { v.alive = true; });
    ws.on('error', () => {}); // oversized or broken frames; "close" follows
    ws.on('close', () => {
      visitors.delete(v); clearTimeout(patience);
      const { room } = v; if (!room || closing) return; // when the server stops, the next start marks everyone
      room.run(() => room.gone(v)).catch((e) => console.error('A goodbye failed:', e.message)).finally(() => forget(room));
    });
    ws.on('message', (data, binary) => {
      if (closing || binary || !v.allowed()) return;
      let m; try { m = JSON.parse(data); } catch { return; }
      if (m && typeof m === 'object') receive(v, m);
    });
  }
  function receive(v, m) {
    if (m.t === 'time') { if (typeof m.at === 'number') v.send({ t: 'time', at: m.at, now: house.now() }); return; }
    if (m.t === 'hello') {
      if (v.token || !TOKEN.test(m.token)) return;
      v.token = m.token;
      if (!CODE.test(m.code)) { v.send({ t: 'no', why: 'room_not_found' }); v.close(4000); return; }
      v.room = roomFor(m.code);
      job(v, 'hello', () => v.room?.hello(v));
      return;
    }
    const { room } = v; if (!room) return;
    if (m.t === 'join') { if (!v.player && text(m.nickname, 200) && text(m.avatar, 20)) job(v, 'join', () => room.guests.has(v) && room.join(v, m)); return; }
    if (!v.player) { if (m.t === 'sync') job(v, 'sync', async () => { if (room.guests.has(v)) v.send(await room.preview()); }); return; }
    if (m.t === 'at') { const c = cursor(m); if (c) room.pass(v, c); return; }
    // From here on the player is the one this connection belongs to, whatever the message says
    const seated = (work) => job(v, m.t, () => v.player && room.seats.get(v.player) === v && work());
    if (m.t === 'sync') seated(() => room.refresh(v));
    else if (m.t === 'leave') seated(() => room.leave(v));
    else if (Object.hasOwn(HOST, m.t)) seated(() => room[HOST[m.t]](v));
    else if (m.t === 'settings' && ['mode', 'theme', 'grid'].every((k) => m[k] === undefined || text(m[k], 20)) && (m.seconds === undefined || Number.isInteger(m.seconds))) seated(() => room.change(v, m));
    else if (m.t === 'claim' && Number.isInteger(m.n) && text(m.game, 40) && pair(m.from) && pair(m.to)) seated(() => room.claim(v, m));
  }
  /* A broken rule or a database problem is told to the one who asked. The room carries on */
  function job(v, what, work) {
    const { room } = v;
    room.run(work).catch((e) => {
      const why = ruleOf(e) ?? (what === 'settings' && isBadValue(e) ? 'bad_request' : null); if (!why && !closing) console.error(`"${what}" failed:`, e.message);
      if (what === 'hello') { v.room = null; v.close(1011); } else v.send({ t: 'refused', why: why ?? 'server_trouble', to: what });
    }).finally(() => forget(room));
  }

  const timers = [setInterval(house.tidy, tidyEvery), setInterval(() => { for (const v of visitors) { if (!v.alive) v.ws.terminate(); else { v.alive = false; v.ws.ping(); } } }, pingEvery)];
  return {
    server, tidy: house.tidy,
    async listen(port = 0, host) {
      await db.query('select reset_connections()');
      await new Promise((done, failed) => { server.once('error', failed); server.listen(port, host, done); });
      return server.address().port;
    },
    async close() {
      closing = true; timers.forEach(clearInterval);
      for (const v of visitors) v.close(1012);
      const stopped = new Promise((done) => server.close(done));
      await Promise.all([...rooms.values()].map((r) => { clearTimeout(r.waking); return r.line; })); await tidying;
      for (const r of rooms.values()) clearTimeout(r.waking);
      setTimeout(() => { for (const v of visitors) v.ws.terminate(); server.closeAllConnections(); }, 300).unref();
      await stopped;
    },
  };
}
