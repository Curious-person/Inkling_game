/* Game screen: letter grid, found-word highlights and live cursors. Needs GSAP.
   GameKit.mount({ stage, grid, ink, me, size, color, claim, cursor }) -> { join, leave, away, hear, mark, destroy }
   Places are sent as grid places, never pixels: x is the column and y the row, so 0.5, 0.5 is the middle of the first letter.
   claim(stroke) promises whether your stroke counts; its ink waits for that, and fades if it does not.
   mark(word, color) draws a word that was found, using ink that is already there. cursor is live.cursor('game'). */
import { gsap } from 'gsap';
import { follow } from './follow.js';

function mount({ stage, grid, ink, me, size: count, color, claim, cursor: tell }) {
  const ctx = ink.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 640px)');
  const guests = new Map(), rigs = new Set();
  let marks = [], box = { x: 0, y: 0, s: 1 }, cell = 1, W = 0, H = 0, live = null, mouse = null, dirty = true;

  /* Positions are in stage pixels, whatever zoom the page is shown at */
  const zoom = () => stage.getBoundingClientRect().width / stage.offsetWidth || 1;
  function measure() {
    const s = stage.getBoundingClientRect(), g = grid.getBoundingClientRect(), k = zoom();
    W = stage.offsetWidth; H = stage.offsetHeight; box = { x: (g.left - s.left) / k, y: (g.top - s.top) / k, s: g.width / k }; cell = box.s / count;
    const d = Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, Math.min(k, 2));
    const px = Math.round(box.s * d); if (ink.width !== px) { ink.width = ink.height = px; }
    ctx.setTransform(px / box.s, 0, 0, px / box.s, 0, 0); dirty = true;
  }
  const toStage = p => ({ x: box.x + p.x * cell, y: box.y + p.y * cell }), toGrid = p => ({ x: (p.x - box.x) / cell, y: (p.y - box.y) / cell });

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
    const k = { el, arrow: el.querySelector('[data-arrow]'), badge: el.querySelector('[data-badge]'), pos: { x: 0, y: 0 }, a: 0, aim: null, dim: 1, away: false };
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
    if (k !== mine) { const near = mouse && Math.min(Math.hypot(mouse.x - k.pos.x, mouse.y - k.pos.y), Math.hypot(mouse.x - k.pos.x - x * s, mouse.y - k.pos.y - y * s)) < cell * 1.5, to = near ? .22 : k.away ? .4 : 1; if (to !== k.dim) { k.dim = to; gsap.to(k.el.firstElementChild, { opacity: to, duration: .25 }); } }
  }

  /* The ink of a stroke that is over waits a moment, because the server's answer may still make it a word */
  const wait = m => drop(m, 1.2);
  const ends = w => { const len = w.len ?? w.text.length - 1; return [[w.r, w.c], [w.r + w.dr * len, w.c + w.dc * len]].map(String).sort().join(); };

  /* Other people */
  const seen = (g, on) => { if (g.seen === on) return; g.seen = on; gsap.to(g.rig.el, { opacity: on ? 1 : 0, duration: calm.matches ? 0 : .25, overwrite: 'auto' }); };
  function join(id, { cursor, color: c }) {
    if (guests.has(id) || !cursor) return;
    const g = { color: c, rig: rig(cursor), at: { x: count / 2, y: count / 2 }, seen: false, trail: null };
    g.path = follow(q => {
      g.at = { x: q.x, y: q.y };
      // A light trail while they drag, solid once the word is theirs
      const d = q.drag, t = g.trail;
      if (!d) { if (t) { wait(t); g.trail = null; } } else if (t && t.r === d.r && t.c === d.c) { Object.assign(t, d); touch(); } else { if (t) wait(t); g.trail = lay(d, g.color, .45, 1); }
    }, (x, y) => { g.at = { x, y }; });
    guests.set(id, g);
  }
  function hear(m) {
    const g = guests.get(m.id); if (!g) return;
    if (m.off) { g.path.finish(); if (g.trail) { wait(g.trail); g.trail = null; } seen(g, false); return; }
    if (m.in !== 'game') return;
    g.path.push(m.pts.map(([x, y]) => ({ x, y, drag: m.drag })), calm.matches || !g.seen); seen(g, true);
  }
  function away(id, on) { const g = guests.get(id); if (g) g.rig.away = on; }
  function leave(id) {
    const g = guests.get(id); if (!g) return;
    if (g.trail) drop(g.trail, 0); g.rig.swing.tween.kill(); rigs.delete(g.rig); gsap.killTweensOf(g.rig.el); guests.delete(id);
  }
  /* A word somebody found. The ink they drew becomes the highlight; without any, it is swept in */
  function mark(word, c, delay = 0) {
    guests.forEach(g => { if (g.color === c) g.path.finish(); }); // their last points may still be on the way
    const key = ends(word), m = marks.find(q => !q.word && q !== live?.m && q.len && q.color === c && ends(q) === key);
    if (m) { gsap.killTweensOf(m); m.word = word.text; guests.forEach(g => { if (g.trail === m) g.trail = null; }); gsap.to(m, { alpha: .92, duration: .25, onUpdate: touch }); return; }
    const fresh = lay(word, c, .92, calm.matches ? 1 : 0); fresh.word = word.text;
    if (!calm.matches) gsap.to(fresh, { u: 1, delay, duration: .5, ease: 'power2.inOut', onUpdate: touch });
  }

  /* Your pointer: dragging lays a highlight that snaps to a row, column or diagonal, then lets go. A hidden word keeps its ink */
  const mine = rig(me), at = e => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (e.clientX - s.left) / k, y: (e.clientY - s.top) / k }; };
  const over = p => p.x > box.x && p.y > box.y && p.x < box.x + box.s && p.y < box.y + box.s, show = on => gsap.to(me, { opacity: on ? 1 : 0, duration: .15, overwrite: 'auto' });
  const spot = p => ({ r: Math.min(count - 1, Math.max(0, Math.floor((p.y - box.y) / cell))), c: Math.min(count - 1, Math.max(0, Math.floor((p.x - box.x) / cell))) });
  const say = p => { const q = toGrid(p), m = live?.m; tell.move(q.x, q.y, m && { drag: { r: m.r, c: m.c, dr: m.dr, dc: m.dc, len: m.len } }); };
  const down = e => {
    const p = at(e); if (e.button || live || !over(p)) return;
    try { stage.setPointerCapture(e.pointerId); } catch {}
    const s = spot(p); live = { id: e.pointerId, m: lay({ ...s, dr: 0, dc: 0, len: 0 }, color(), .8, 1) }; mouse = p; put(mine, p); show(true); say(p); e.preventDefault();
  };
  const move = e => {
    const p = at(e); put(mine, p);
    if (live && live.id === e.pointerId) {
      const m = live.m, s = { r: (p.y - box.y) / cell - .5 - m.r, c: (p.x - box.x) / cell - .5 - m.c }, o = Math.round(Math.atan2(s.r, s.c) / (Math.PI / 4)) * Math.PI / 4, dr = Math.round(Math.sin(o)), dc = Math.round(Math.cos(o));
      const far = d => (z => d > 0 ? count - 1 - z : d < 0 ? z : 99), len = Math.max(0, Math.min(Math.round((s.r * dr + s.c * dc) / (dr * dr + dc * dc)), far(dr)(m.r), far(dc)(m.c)));
      if (len !== m.len || dr !== m.dr || dc !== m.dc) { Object.assign(m, { dr, dc, len }); touch(); }
      mouse = p; say(p);
    } else if (e.pointerType === 'mouse') { const was = mouse; mouse = over(p) ? p : null; show(!!mouse); if (mouse) say(p); else if (was) tell.off(); }
  };
  const up = e => {
    if (!live || live.id !== e.pointerId) return;
    const { m } = live; live = null; say(at(e));
    // The ink stays while the server decides. mark() may already have made it a word
    if (e.type === 'pointerup' && m.len) claim({ r: m.r, c: m.c, dr: m.dr, dc: m.dc, len: m.len }).then(kept => { if (m.word) return; if (kept) gsap.to(m, { alpha: .92, duration: .25, onUpdate: touch }); else drop(m, 0); }); else drop(m, .2);
    if (e.pointerType !== 'mouse') { mouse = null; show(false); tell.off(); }
  };
  const out = () => { if (!live) { mouse = null; show(false); tell.off(); } };
  const evs = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: out };
  Object.entries(evs).forEach(([k, f]) => stage.addEventListener(k, f));

  const ro = new ResizeObserver(measure); ro.observe(stage); ro.observe(grid); measure();
  const frame = () => { guests.forEach(g => { g.path.step(); put(g.rig, toStage(g.at)); }); rigs.forEach(pose); paint(); }; gsap.ticker.add(frame);
  return {
    join, leave, away, hear, mark,
    destroy() { [...guests.keys()].forEach(leave); marks.forEach(m => gsap.killTweensOf(m)); mine.swing.tween.kill(); gsap.killTweensOf(me); gsap.ticker.remove(frame); ro.disconnect(); Object.entries(evs).forEach(([k, f]) => stage.removeEventListener(k, f)); },
  };
}
export const GameKit = { mount };
