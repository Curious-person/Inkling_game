/* Game screen: letter grid, found-word highlights and live cursors. Needs GSAP.
   GameKit.board(theme, size, count) -> { size, letters, words: [{ text, r, c, dr, dc }] }, the same every time for the same input
   GameKit.mount({ stage, grid, ink, me, board, color }) -> { join, leave, mark, find, destroy } */
(() => {
  const POOL = {
    Animals: 'TIGER OTTER PANDA ZEBRA CAMEL HORSE KOALA RABBIT FALCON LIZARD MONKEY TURTLE BEAVER GIRAFFE PENGUIN DOLPHIN GOOSE LLAMA',
    Food: 'BREAD MANGO PASTA OLIVE CHEESE TOMATO PEPPER WAFFLE COOKIE NOODLE CARROT BANANA MUFFIN PICKLE HONEY SALAD CURRY LEMON',
    Ocean: 'CORAL WHALE SQUID SHELL LAGOON ANCHOR SHRIMP PLANKTON OYSTER TIDE URCHIN DOLPHIN SEAWEED REEF WAVE ISLAND SAILOR TURTLE',
    Space: 'COMET ORBIT SOLAR LUNAR PLANET ROCKET GALAXY SATURN NEBULA METEOR CRATER ECLIPSE GRAVITY STAR VENUS COSMOS PROBE DUST',
    Sports: 'RUGBY SERVE RELAY SCORE TENNIS SOCCER HOCKEY SPRINT REFEREE TROPHY BOXING KARATE GOLF SKATE JERSEY COACH VAULT PADDLE',
    Music: 'PIANO CHORD TEMPO DRUMS GUITAR VIOLIN MELODY RHYTHM CHORUS TRUMPET BALLAD CELLO FLUTE SINGER OCTAVE LYRIC BANJO TUNE',
    Nature: 'RIVER MAPLE STORM CLIFF FOREST MEADOW CANYON BREEZE PEBBLE VALLEY GLACIER THUNDER FERN MOSS ORCHID DESERT CREEK POND',
    Travel: 'HOTEL TRAIN BEACH ROUTE TICKET PASSPORT AIRPORT LUGGAGE CAMERA HARBOR FERRY MUSEUM GUIDE CABIN TAXI VOYAGE HOSTEL COMPASS',
  };
  const AVOID = /ASS|FUC|FUK|SHIT|CUM|TIT|SEX|CUNT|COCK|DICK|FAG|NIG|SLUT|WHOR|PISS|RAPE|KKK|NAZI|ANUS|PORN/;

  function board(theme, size, count) {
    const words = (POOL[theme] || POOL.Animals).split(' ').slice(0, count), DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1]];
    for (let seed = 7; ; seed++) {
      const last = seed > 400; // never hang on a word list that cannot pass every check
      let s = seed * 7919; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }, pick = n => Math.floor(rnd() * n);
      const g = Array(size * size).fill(''), placed = [];
      const ok = [...words].sort((a, b) => b.length - a.length).every((w, i) => {
        for (let t = 0; t < 300; t++) {
          const [dr, dc] = DIRS[(i + (t >> 5)) % 4], n = w.length - 1, r = dr < 0 ? n + pick(size - n) : pick(size - dr * n), c = pick(size - dc * n);
          const at = [...w].map((_, k) => (r + dr * k) * size + c + dc * k);
          // Words may cross on a shared letter, but not lie along each other
          if (at.filter(p => g[p]).length > 1 || at.some((p, k) => g[p] && g[p] !== w[k])) continue;
          at.forEach((p, k) => { g[p] = w[k]; }); placed.push({ text: w, r, c, dr, dc }); return true;
        }
        return false;
      });
      if (!ok) continue;
      const mine = g.map(Boolean), fill = 'ABCDEFGHIKLMNOPRSTUVWY';
      const lines = () => { const out = []; for (const [dr, dc] of DIRS) for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { const pr = r - dr, pc = c - dc; if (pr >= 0 && pr < size && pc >= 0 && pc < size) continue; let l = ''; for (let y = r, x = c; y >= 0 && y < size && x < size; y += dr, x += dc) l += g[y * size + x]; if (l.length > 2) out.push(l, [...l].reverse().join('')); } return out; };
      for (let t = 0; t < 40; t++) {
        mine.forEach((m, p) => { if (!m) g[p] = fill[pick(fill.length)]; });
        const all = lines();
        // The hidden words themselves may hold a flagged run, as PASSPORT does
        const clean = l => words.reduce((q, w) => q.replace(w, '-').replace([...w].reverse().join(''), '-'), l);
        if (last || !all.some(l => AVOID.test(clean(l))) && words.every(w => all.filter(l => l.includes(w)).length === 1)) return { size, letters: g, words: words.map(w => placed.find(p => p.text === w)) };
      }
    }
  }

  function mount({ stage, grid, ink, me, board: b, color }) {
    const gsap = window.gsap, ctx = ink.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 640px)');
    const guests = new Map(), rigs = new Set();
    let marks = [], box = { x: 0, y: 0, s: 1 }, cell = 1, W = 0, H = 0, live = null, mouse = null, dirty = true, dead = false;

    /* Positions are in stage pixels, whatever zoom the page is shown at */
    const zoom = () => stage.getBoundingClientRect().width / stage.offsetWidth || 1;
    function measure() {
      const s = stage.getBoundingClientRect(), g = grid.getBoundingClientRect(), k = zoom();
      W = stage.offsetWidth; H = stage.offsetHeight; box = { x: (g.left - s.left) / k, y: (g.top - s.top) / k, s: g.width / k }; cell = box.s / b.size;
      const d = Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, Math.min(k, 2));
      const px = Math.round(box.s * d); if (ink.width !== px) { ink.width = ink.height = px; }
      ctx.setTransform(px / box.s, 0, 0, px / box.s, 0, 0); dirty = true;
    }
    const center = (r, c) => ({ x: box.x + (c + .5) * cell, y: box.y + (r + .5) * cell });

    /* A marker swipe over a run of letters: one filled shape with slanted ends and a slight bow */
    function swipe(m) {
      const n = Math.hypot(m.dr, m.dc) * m.len, ux = n ? m.dc * m.len / n : 1, uy = n ? m.dr * m.len / n : 0, half = .33, tip = .36, full = n + tip * 2, end = full * m.u, up = [], down = [];
      for (let i = 0; i <= 14; i++) {
        const t = end * i / 14, bow = Math.sin(t / full * Math.PI * 1.6 + m.phase) * .035, lean = .09;
        const p = (side) => [(m.c + .5 + ux * (t - tip + side * lean) - uy * (bow + side * half)) * cell, (m.r + .5 + uy * (t - tip + side * lean) + ux * (bow + side * half)) * cell];
        up.push(p(-1)); down.unshift(p(1));
      }
      ctx.beginPath(); [...up, ...down].forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath(); ctx.fill();
    }
    function paint() {
      if (!dirty) return;
      dirty = false; ctx.clearRect(0, 0, box.s, box.s);
      for (const m of marks) { ctx.globalAlpha = m.alpha; ctx.fillStyle = m.color; swipe(m); }
      ctx.globalAlpha = 1;
    }
    const touch = () => { dirty = true; };
    const lay = (w, c, alpha, u) => { const m = { r: w.r, c: w.c, dr: w.dr, dc: w.dc, len: w.len ?? w.text.length - 1, color: c, alpha, u, phase: (w.r * 3 + w.c) % 5 }; marks.push(m); touch(); return m; };
    const drop = (m, wait) => gsap.to(m, { alpha: 0, delay: wait, duration: .5, onUpdate: touch, onComplete() { marks = marks.filter(q => q !== m); touch(); } });

    /* Rig: the arrow points at the grid's center and the picture trails on the far side of it */
    function rig(el) {
      const k = { el, arrow: el.querySelector('[data-arrow]'), badge: el.querySelector('[data-badge]'), pos: { x: 0, y: 0 }, a: 0, aim: null, dim: 1 };
      k.swing = gsap.quickTo(k, 'a', { duration: .5, ease: 'power3.out' }); rigs.add(k); return k;
    }
    function put(k, p) {
      const dx = p.x - box.x - box.s / 2, dy = p.y - box.y - box.s / 2; k.pos = p;
      if (k.aim !== null && Math.hypot(dx, dy) < cell) return;
      const to = Math.atan2(dy, dx), was = k.aim;
      k.aim = was === null ? to : was + Math.atan2(Math.sin(to - was), Math.cos(to - was));
      if (was === null || calm.matches) { k.swing.tween.pause(); k.a = k.aim; } else if (k.aim !== was) k.swing(k.aim);
    }
    function pose(k) {
      const c = Math.cos(k.a), n = Math.sin(k.a), w = k.badge.offsetWidth / 2, h = k.badge.offsetHeight / 2, far = 27 + (w * Math.abs(c) + h * Math.abs(n)) * .94, s = small.matches ? .74 : 1;
      const keep = (v, at, half, max) => (Math.min(Math.max(at + v * s, half * s + 4), max - half * s - 4) - at) / s, x = keep(c * far, k.pos.x, w, W), y = keep(n * far, k.pos.y, h, H);
      gsap.set(k.el, k.pos); gsap.set(k.arrow, { rotation: k.a * 180 / Math.PI - 135 }); gsap.set(k.badge, { x: x - w, y: y - h });
      // A guest steps back when you are reading the letters under them
      if (k !== mine) { const near = mouse && Math.min(Math.hypot(mouse.x - k.pos.x, mouse.y - k.pos.y), Math.hypot(mouse.x - k.pos.x - x * s, mouse.y - k.pos.y - y * s)) < cell * 1.5, to = near ? .22 : 1; if (to !== k.dim) { k.dim = to; gsap.to(k.el.firstElementChild, { opacity: to, duration: .25 }); } }
    }

    /* Simulated guests, until real players are connected */
    function somewhere(g) {
      let best, most = -1;
      for (let i = 0; i < 24; i++) {
        const p = { r: Math.floor(Math.random() * b.size), c: Math.floor(Math.random() * b.size) }, q = center(p.r, p.c), from = g.rig.pos; let room = Infinity;
        guests.forEach(o => { if (o !== g) for (const v of [o.rig.pos, center(o.goal.r, o.goal.c)]) for (const t of [.35, .7, 1]) room = Math.min(room, Math.hypot(v.x - from.x - (q.x - from.x) * t, v.y - from.y - (q.y - from.y) * t)); });
        if (room > most) { most = room; best = p; }
      }
      return best;
    }
    const go = (g, to, time, ease, done) => { const f = { ...g.at }; g.goal = to; g.at = { ...f }; g.move = gsap.to(g.at, { r: to.r, c: to.c, duration: time, ease, onUpdate: () => put(g.rig, center(g.at.r, g.at.c)), onComplete: done }); };
    function wander(g) {
      if (g.gone || dead || calm.matches) return;
      const to = somewhere(g); go(g, to, .9 + Math.hypot(to.r - g.at.r, to.c - g.at.c) * .12, 'power2.inOut', () => { g.wait = gsap.delayedCall(.6 + Math.random() * 1.6, wander, [g]); });
    }
    function find(id, word, done) {
      const g = guests.get(id), n = word.text.length - 1; if (!g || dead) return;
      g.move?.kill(); g.wait?.kill();
      if (calm.matches) { lay(word, g.color, .9, 1); done(); return; }
      go(g, { r: word.r, c: word.c }, 1.1, 'power2.inOut', () => {
        // A light trail while they drag, solid once the word is theirs
        const m = g.trail = lay(word, g.color, .45, 0); gsap.to(m, { u: 1, duration: .35 + n * .13, ease: 'sine.inOut', onUpdate: touch });
        go(g, { r: word.r + word.dr * n, c: word.c + word.dc * n }, .35 + n * .13, 'sine.inOut', () => { g.trail = null; gsap.to(m, { alpha: .92, duration: .25, onUpdate: touch }); done(); g.wait = gsap.delayedCall(1.1, wander, [g]); });
      });
    }
    function join(id, { cursor, color: c }) {
      if (guests.has(id) || !cursor) return;
      const g = { color: c, rig: rig(cursor), goal: { r: 0, c: 0 } }; g.rig.pos = center(b.size / 2, b.size / 2);
      const at = somewhere(g); g.goal = at; g.at = { ...at }; put(g.rig, center(at.r, at.c)); guests.set(id, g);
      if (calm.matches) { gsap.set(cursor, { opacity: 1 }); return; }
      gsap.fromTo(cursor, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: .55, delay: .25 + guests.size * .12, ease: 'back.out(2)', onComplete: () => { if (!g.move) wander(g); } });
    }
    function leave(id) {
      const g = guests.get(id); if (!g) return;
      g.gone = true; g.move?.kill(); g.wait?.kill(); if (g.trail) { gsap.killTweensOf(g.trail); drop(g.trail, 0); } g.rig.swing.tween.kill(); rigs.delete(g.rig); gsap.killTweensOf(g.rig.el); guests.delete(id);
    }

    /* Your pointer: dragging lays a highlight that snaps to a row, column or diagonal, then lets go. No scoring yet */
    const mine = rig(me), at = e => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (e.clientX - s.left) / k, y: (e.clientY - s.top) / k }; };
    const over = p => p.x > box.x && p.y > box.y && p.x < box.x + box.s && p.y < box.y + box.s, show = on => gsap.to(me, { opacity: on ? 1 : 0, duration: .15, overwrite: 'auto' });
    const spot = p => ({ r: Math.min(b.size - 1, Math.max(0, Math.floor((p.y - box.y) / cell))), c: Math.min(b.size - 1, Math.max(0, Math.floor((p.x - box.x) / cell))) });
    const down = e => {
      const p = at(e); if (e.button || live || !over(p)) return;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      const s = spot(p); live = { id: e.pointerId, m: lay({ ...s, dr: 0, dc: 0, len: 0 }, color(), .8, 1) }; mouse = p; put(mine, p); show(true); e.preventDefault();
    };
    const move = e => {
      const p = at(e); put(mine, p);
      if (live && live.id === e.pointerId) {
        const m = live.m, s = { r: (p.y - box.y) / cell - .5 - m.r, c: (p.x - box.x) / cell - .5 - m.c }, o = Math.round(Math.atan2(s.r, s.c) / (Math.PI / 4)) * Math.PI / 4, dr = Math.round(Math.sin(o)), dc = Math.round(Math.cos(o));
        const far = d => (z => d > 0 ? b.size - 1 - z : d < 0 ? z : 99), len = Math.max(0, Math.min(Math.round((s.r * dr + s.c * dc) / (dr * dr + dc * dc)), far(dr)(m.r), far(dc)(m.c)));
        if (len !== m.len || dr !== m.dr || dc !== m.dc) { Object.assign(m, { dr, dc, len }); touch(); }
        mouse = p;
      } else if (e.pointerType === 'mouse') { mouse = over(p) ? p : null; show(!!mouse); }
    };
    const up = e => { if (live && live.id === e.pointerId) { drop(live.m, .6); live = null; if (e.pointerType !== 'mouse') { mouse = null; show(false); } } };
    const out = () => { if (!live) { mouse = null; show(false); } };
    const evs = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: out };
    Object.entries(evs).forEach(([k, f]) => stage.addEventListener(k, f));

    const settle = () => guests.forEach(g => { put(g.rig, center(g.at.r, g.at.c)); });
    const calmer = () => guests.forEach(g => { if (calm.matches) { g.move?.kill(); g.wait?.kill(); } else wander(g); });
    calm.addEventListener('change', calmer);
    const ro = new ResizeObserver(() => { measure(); settle(); }); ro.observe(stage); ro.observe(grid); measure();
    const frame = () => { rigs.forEach(pose); paint(); }; gsap.ticker.add(frame);
    return {
      join, leave, find,
      mark(word, c, wait = 0) { const m = lay(word, c, .92, calm.matches ? 1 : 0); if (!calm.matches) gsap.to(m, { u: 1, delay: wait, duration: .5, ease: 'power2.inOut', onUpdate: touch }); },
      destroy() { dead = true; [...guests.keys()].forEach(leave); marks.forEach(m => gsap.killTweensOf(m)); mine.swing.tween.kill(); gsap.killTweensOf(me); gsap.ticker.remove(frame); ro.disconnect(); calm.removeEventListener('change', calmer); Object.entries(evs).forEach(([k, f]) => stage.removeEventListener(k, f)); },
    };
  }
  window.GameKit = { board, mount };
})();
