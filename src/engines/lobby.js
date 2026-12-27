/* Lobby: radar sweep, live cursors and highlighter ink that fades. Needs GSAP.
   LobbyKit.mount({ stage, radar, sweep, ink, me, color, cursor }) -> { join, center, leave, hear, destroy }
   Everyone's screen has another size, so places are sent relative to the radar: 0, 0 is its center and 1 its edge.
   cursor is live.cursor('lobby') and is told what you do; hear(message) is told what somebody else does. */
import { gsap } from 'gsap';
import { follow } from './follow.js';
import { onHold } from './hold.js';

const HOLD = 5, FADE = 1, NIB = 26;
function mount({ stage, radar, sweep, ink, me, color, cursor: tell }) {
  const ctx = ink.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 640px)');
  const guests = new Map();
  let strokes = [], W = 0, H = 0, live = null, dirty = true, angle = 0, spin = null;

  /* Positions are in stage pixels, whatever zoom the page is shown at */
  const zoom = () => stage.getBoundingClientRect().width / stage.offsetWidth || 1;
  const local = r => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k }; };
  // Measured once a frame, because every cursor needs it
  let disc = { x: 0, y: 0, r: 1 };
  const look = () => { const b = local(radar.getBoundingClientRect()); disc = { x: b.x + b.w / 2, y: b.y + b.h / 2, r: b.w / 2 || 1 }; };
  const dish = () => disc;
  const toStage = p => ({ x: disc.x + p.x * disc.r, y: disc.y + p.y * disc.r }), toRadar = p => ({ x: (p.x - disc.x) / disc.r, y: (p.y - disc.y) / disc.r });
  function size() {
    W = stage.offsetWidth; H = stage.offsetHeight;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    ink.width = W * d; ink.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); dirty = true;
  }

  /* Ink: a slanted chisel nib swept along the points and filled as one shape, so a stroke never darkens itself */
  function shape(pts) {
    const h = NIB, nib = [[-h * .2, h * .5], [-h * .06, -h * .46], [h * .2, -h * .5], [h * .06, h * .46]], path = new Path2D();
    const poly = q => {
      let a = 0; q.forEach((p, i) => { const n = q[(i + 1) % 4]; a += p[0] * n[1] - n[0] * p[1]; });
      if (a < 0) q.reverse();
      q.forEach((p, i) => i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])); path.closePath();
    };
    pts.forEach((p, i) => {
      poly(nib.map(n => [p.x + n[0], p.y + n[1]]));
      if (i) nib.forEach((n, k) => { const m = nib[(k + 1) % 4], o = pts[i - 1]; poly([[o.x + n[0], o.y + n[1]], [o.x + m[0], o.y + m[1]], [p.x + m[0], p.y + m[1]], [p.x + n[0], p.y + n[1]]]); });
    });
    return path;
  }
  const begin = (c, p) => { const s = { color: c, pts: [p], alpha: .9, path: null }; strokes.push(s); dirty = true; return s; };
  const extend = (s, p) => { const l = s.pts.at(-1); if (Math.hypot(l.x - p.x, l.y - p.y) > 2) { s.pts.push(p); s.path = null; dirty = true; } };
  // The five seconds start when the pen lifts
  const lift = s => gsap.to(s, { alpha: 0, delay: HOLD, duration: FADE, ease: 'power1.in', onUpdate: () => { dirty = true; }, onComplete: () => { strokes = strokes.filter(q => q !== s); dirty = true; } });
  function paint() {
    if (!dirty) return;
    dirty = false; ctx.clearRect(0, 0, W, H);
    for (const s of strokes) { ctx.globalAlpha = s.alpha; ctx.fillStyle = s.color; ctx.fill(s.path ||= shape(s.pts)); }
    ctx.globalAlpha = 1;
  }

  /* Rig: the arrow points at the radar's center and the picture trails on the far side of it,
     so the picture sits right of a cursor on the right, above one at the top, and so on */
  const rigs = new Set();
  function rig(el) {
    const k = { el, arrow: el.querySelector('[data-arrow]'), badge: el.querySelector('[data-badge]'), pos: { x: 0, y: 0 }, a: 0, aim: null };
    k.swing = gsap.quickTo(k, 'a', { duration: .5, ease: 'power3.out' });
    rigs.add(k); return k;
  }
  function put(k, p) {
    const d = dish(), dx = p.x - d.x, dy = p.y - d.y;
    k.pos = p;
    if (k.aim === null || Math.hypot(dx, dy) > 24) {
      const to = Math.atan2(dy, dx), was = k.aim;
      // Unwrapped, so the picture always takes the short way round
      k.aim = was === null ? to : was + Math.atan2(Math.sin(to - was), Math.cos(to - was));
      if (was === null || calm.matches) { k.swing.tween.pause(); k.a = k.aim; } else if (k.aim !== was) k.swing(k.aim);
    }
  }
  function pose(k) {
    const c = Math.cos(k.a), n = Math.sin(k.a), w = k.badge.offsetWidth / 2, h = k.badge.offsetHeight / 2, far = 36 + (w * Math.abs(c) + h * Math.abs(n)) * .94;
    const s = small.matches ? .72 : 1, keep = (v, at, half, max) => (Math.min(Math.max(at + v * s, half * s + 4), max - half * s - 4) - at) / s;
    gsap.set(k.el, k.pos);
    gsap.set(k.arrow, { rotation: k.a * 180 / Math.PI - 135 });
    gsap.set(k.badge, { x: keep(c * far, k.pos.x, w, W) - w, y: keep(n * far, k.pos.y, h, H) - h });
  }

  /* Radar: each time the arm passes a guest, their picture answers with a ripple */
  const ripple = g => { const r = g.rig.el.querySelector('[data-ripple]'); if (r) gsap.fromTo(r, { scale: 1, opacity: .75 }, { scale: 1.7, opacity: 0, duration: 1.1, ease: 'power2.out', overwrite: true }); };
  const bearing = g => { const d = dish(); return (Math.atan2(g.rig.pos.y - d.y, g.rig.pos.x - d.x) * 180 / Math.PI + 450) % 360; };
  function turn() {
    spin?.kill(); spin = null;
    if (calm.matches) return;
    const s = { a: 0 };
    spin = gsap.to(s, { a: 360, duration: 6, ease: 'none', repeat: -1, onUpdate() {
      const was = angle; angle = s.a; gsap.set(sweep, { rotation: angle });
      for (const g of guests.values()) { const at = bearing(g); if (was <= angle ? at > was && at <= angle : at > was || at <= angle) ripple(g); }
    } });
  }

  /* Other people. Until someone moves, their picture rests on a ring around the host, each on a side of their own.
     Someone on a phone has no cursor to show, so that is also where they stay. The host has the middle already */
  const REST = .66, PLACES = 8;
  const rest = i => { const a = (-60 + i * 360 / PLACES * 3) * Math.PI / 180; return { x: Math.cos(a) * REST, y: Math.sin(a) * REST }; };
  const seen = (g, on) => { if (g.seen === on) return; g.seen = on; gsap.killTweensOf(g.rig.el, 'opacity,scale'); if (calm.matches) gsap.set(g.rig.el, { opacity: on ? 1 : 0, scale: 1 }); else if (on) gsap.fromTo(g.rig.el, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: .6, ease: 'back.out(2)', onComplete: () => ripple(g) }); else gsap.to(g.rig.el, { opacity: 0, duration: .2 }); };
  // A wide screen reaches further than a narrow one, so a cursor stops at the edge of yours
  const settle = g => { const p = toStage(g.at); put(g.rig, { x: Math.min(W - 8, Math.max(8, p.x)), y: Math.min(H - 8, Math.max(8, p.y)) }); };
  function join(id, { cursor, color: c, place, center }) {
    if (guests.has(id) || !cursor) return;
    const g = { color: c, rig: rig(cursor), at: rest(place), place, center, moved: false, seen: null, stroke: null };
    const trace = () => { if (g.stroke) extend(g.stroke, toStage(g.at)); };
    g.path = follow(q => {
      g.at = { x: q.x, y: q.y };
      if (q.ink === 'start') { if (g.stroke) lift(g.stroke); g.stroke = begin(g.color, toStage(g.at)); } else trace();
      if (q.ink === 'end' && g.stroke) { lift(g.stroke); g.stroke = null; }
    }, (x, y) => { g.at = { x, y }; trace(); });
    guests.set(id, g); look(); settle(g); pose(g.rig); seen(g, !center);
  }
  /* Somebody became the host, or stopped being it */
  function center(id, on) { const g = guests.get(id); if (!g || g.center === on) return; g.center = on; if (on) seen(g, false); else { if (!g.moved) g.at = rest(g.place); seen(g, true); } }
  function hear(m) {
    const g = guests.get(m.id); if (!g) return;
    if (m.off) { g.path.finish(); if (g.stroke) { lift(g.stroke); g.stroke = null; } if (g.center) seen(g, false); return; }
    if (m.in !== 'lobby') return;
    g.moved = true; seen(g, true);
    g.path.push(m.pts.map(([x, y], i) => ({ x, y, ink: m.ink === 'start' && i ? 'on' : m.ink === 'end' && i < m.pts.length - 1 ? 'on' : m.ink })), calm.matches);
  }
  function leave(id) {
    const g = guests.get(id); if (!g) return;
    g.rig.swing.tween.kill(); rigs.delete(g.rig); if (g.stroke) lift(g.stroke); gsap.killTweensOf(g.rig.el); guests.delete(id);
  }

  /* Your own pointer: press and drag anywhere that is not a control. A finger holds for a moment first, so a swipe scrolls */
  const at = e => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (e.clientX - s.left) / k, y: (e.clientY - s.top) / k }; };
  const control = e => e.target.closest?.('a,button,input,[data-ui]');
  const mine = rig(me);
  const show = on => gsap.to(me, { opacity: on ? 1 : 0, scale: on ? 1 : .6, duration: .18, overwrite: 'auto' });
  const say = (p, ink) => { const q = toRadar(p); tell.move(q.x, q.y, ink && { ink }); };
  const down = e => {
    if (e.button || control(e)) return;
    if (e.pointerType === 'mouse') take(e); else if (!live) hold.press(e);
  };
  const take = e => {
    try { stage.setPointerCapture(e.pointerId); } catch {}
    const p = at(e); live = { id: e.pointerId, s: begin(color(), p) }; put(mine, p); show(true); say(p, 'start'); e.preventDefault();
  };
  const move = e => {
    if (e.pointerType !== 'mouse' && live?.id !== e.pointerId) return;
    const p = at(e); put(mine, p);
    if (live && live.id === e.pointerId) { const more = e.getCoalescedEvents?.() || []; (more.length ? more : [e]).forEach(q => { extend(live.s, at(q)); say(at(q), 'on'); }); }
    else if (e.pointerType === 'mouse') { const on = !control(e); show(on); if (on) say(p); }
  };
  const up = e => { if (live && live.id === e.pointerId) { lift(live.s); live = null; say(at(e), 'end'); if (e.pointerType !== 'mouse') { show(false); tell.off(); } } };
  const out = () => { if (!live) { show(false); tell.off(); } };
  const hold = onHold(stage, take, up);
  const evs = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: out };
  Object.entries(evs).forEach(([k, f]) => stage.addEventListener(k, f));

  calm.addEventListener('change', turn);
  const ro = new ResizeObserver(size);
  const frame = () => { look(); guests.forEach(g => { g.path.step(); settle(g); }); rigs.forEach(pose); paint(); };
  ro.observe(stage); size(); look(); turn(); gsap.ticker.add(frame);
  return {
    join, center, leave, hear,
    destroy() { hold.stop(); spin?.kill(); [...guests.keys()].forEach(leave); gsap.killTweensOf(strokes); mine.swing.tween.kill(); gsap.ticker.remove(frame); ro.disconnect(); calm.removeEventListener('change', turn); Object.entries(evs).forEach(([k, f]) => stage.removeEventListener(k, f)); },
  };
}
export const LobbyKit = { mount };
