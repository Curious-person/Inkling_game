/* Lobby: radar sweep, guest arrivals, live cursors and highlighter ink that fades. Needs GSAP.
   window.LobbyKit.mount({ stage, radar, sweep, ink, me, color }) -> { join, leave, destroy } */
(() => {
  const HOLD = 5, FADE = 1, NIB = 26;
  function mount({ stage, radar, sweep, ink, me, color }) {
    const gsap = window.gsap, ctx = ink.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 640px)');
    const guests = new Map();
    let strokes = [], W = 0, H = 0, live = null, dead = false, dirty = true, angle = 0, spin = null;

    /* Positions are in stage pixels, whatever zoom the page is shown at */
    const zoom = () => stage.getBoundingClientRect().width / stage.offsetWidth || 1;
    const local = r => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k }; };
    const dish = () => { const b = local(radar.getBoundingClientRect()); return { x: b.x + b.w / 2, y: b.y + b.h / 2, r: b.w / 2 }; };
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

    /* Simulated guests, until real players are connected. They keep to a ring around the host, spread away from each other */
    const ring = d => { const max = Math.max(.6, Math.min(.84, (d.r - (small.matches ? 48 : 70)) / d.r)); return { min: small.matches ? .46 : .4, max }; };
    const inside = (d, p) => { const r = Math.hypot(p.x - d.x, p.y - d.y) / d.r, b = ring(d); return r >= b.min && r <= b.max; };
    const around = (d, p) => Math.atan2(p.y - d.y, p.x - d.x), short = v => Math.atan2(Math.sin(v), Math.cos(v));
    // How much room is left, as an angle, between a sweep from a0 by `by` and everyone else's place and destination
    function room(g, d, a0, by) {
      let least = Math.PI;
      guests.forEach(o => { if (o === g) return; for (const p of [o.rig.pos, o.goal]) { const t = short(around(d, p) - a0 - by / 2); least = Math.min(least, Math.abs(t) - Math.abs(by) / 2); } });
      return least;
    }
    const gap = () => small.matches ? .4 : .34;
    function somewhere(g, from) {
      const d = dish(), b = ring(d), fits = [], spot = a => { const rr = d.r * (b.min + Math.random() * (b.max - b.min)); return { x: d.x + Math.cos(a) * rr, y: d.y + Math.sin(a) * rr, a, r: rr }; };
      let best = Math.random() * 7, most = -9;
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2, free = from ? room(g, d, around(d, from), short(a - around(d, from))) : room(g, d, a, 0);
        if (free > most) { most = free; best = a; }
        if (free > gap()) fits.push(a);
      }
      // Arriving: the widest gap. Moving: any clear spot, or just in and out when boxed in
      return spot(!from ? best : fits.length ? fits[0] : around(d, from));
    }
    function wander(g) {
      if (g.gone || dead) return;
      const from = { ...g.rig.pos }, d = dish(), len = d.r * (.32 + Math.random() * .2);
      const way = g.turns++ % 2 ? null : Array.from({ length: 10 }, () => Math.random() * Math.PI * 2).find(a => room(g, d, around(d, from), short(around(d, { x: from.x + Math.cos(a) * len, y: from.y + Math.sin(a) * len }) - around(d, from))) > gap() && [.35, .7, 1].every(u => inside(d, { x: from.x + Math.cos(a) * len * u, y: from.y + Math.sin(a) * len * u })));
      if (way != null) {
        // A quick wavy swipe, the way people test a marker
        const c = Math.cos(way), n = Math.sin(way), wave = Math.min(20, len * .13), t = { u: 0 }, s = begin(g.color, from);
        g.stroke = s; g.goal = { x: from.x + c * len, y: from.y + n * len };
        g.move = gsap.to(t, { u: 1, duration: .9 + Math.random() * .5, ease: 'sine.inOut', onUpdate() {
          const o = Math.sin(t.u * Math.PI * 2) * wave, p = { x: from.x + c * len * t.u - n * o, y: from.y + n * len * t.u + c * o };
          put(g.rig, p); extend(s, p);
        }, onComplete() { lift(s); g.stroke = null; g.wait = gsap.delayedCall(.5 + Math.random(), wander, [g]); } });
      } else {
        // Travel around the center, never across the host's picture
        const to = g.goal = somewhere(g, from), a0 = Math.atan2(from.y - d.y, from.x - d.x), turnBy = Math.atan2(Math.sin(to.a - a0), Math.cos(to.a - a0)), t = { a: a0, r: Math.hypot(from.x - d.x, from.y - d.y) };
        g.move = gsap.to(t, { a: a0 + turnBy, r: to.r, duration: 1.2 + Math.abs(turnBy) * .5, ease: 'power2.inOut', onUpdate() { const e = dish(); put(g.rig, { x: e.x + Math.cos(t.a) * t.r, y: e.y + Math.sin(t.a) * t.r }); }, onComplete() { g.wait = gsap.delayedCall(.4 + Math.random() * 1.1, wander, [g]); } });
      }
    }
    function join(id, { cursor, color: c }) {
      if (guests.has(id) || !cursor) return;
      const g = { color: c, turns: Math.floor(Math.random() * 2), rig: rig(cursor) };
      g.goal = somewhere(g); put(g.rig, { x: g.goal.x, y: g.goal.y }); pose(g.rig); guests.set(id, g);
      if (calm.matches) { gsap.set(cursor, { opacity: 1, scale: 1 }); return; }
      gsap.fromTo(cursor, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: .6, ease: 'back.out(2)', onComplete() { ripple(g); g.wait = gsap.delayedCall(.5, wander, [g]); } });
    }
    function leave(id) {
      const g = guests.get(id); if (!g) return;
      g.gone = true; g.move?.kill(); g.wait?.kill(); g.rig.swing.tween.kill(); rigs.delete(g.rig); if (g.stroke) lift(g.stroke); gsap.killTweensOf(g.rig.el); guests.delete(id);
    }

    /* The host's own pointer: press and drag anywhere that is not a control */
    const at = e => { const s = stage.getBoundingClientRect(), k = zoom(); return { x: (e.clientX - s.left) / k, y: (e.clientY - s.top) / k }; };
    const control = e => e.target.closest?.('a,button,input,[data-ui]');
    const mine = rig(me);
    const show = on => gsap.to(me, { opacity: on ? 1 : 0, scale: on ? 1 : .6, duration: .18, overwrite: 'auto' });
    const down = e => {
      if (e.button || control(e)) return;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      const p = at(e); live = { id: e.pointerId, s: begin(color(), p) }; put(mine, p); show(true); e.preventDefault();
    };
    const move = e => {
      const p = at(e); put(mine, p);
      if (live && live.id === e.pointerId) { const more = e.getCoalescedEvents?.() || []; (more.length ? more : [e]).forEach(q => extend(live.s, at(q))); }
      else if (e.pointerType === 'mouse') show(!control(e));
    };
    const up = e => { if (live && live.id === e.pointerId) { lift(live.s); live = null; if (e.pointerType !== 'mouse') show(false); } };
    const out = () => { if (!live) show(false); };
    const evs = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: out };
    Object.entries(evs).forEach(([k, f]) => stage.addEventListener(k, f));

    const calmer = () => {
      turn();
      for (const g of guests.values()) { g.move?.kill(); g.wait?.kill(); if (g.stroke) { lift(g.stroke); g.stroke = null; } if (!calm.matches) wander(g); }
    };
    calm.addEventListener('change', calmer);
    const ro = new ResizeObserver(() => { size(); if (calm.matches) guests.forEach(g => { g.goal = somewhere(g); put(g.rig, { x: g.goal.x, y: g.goal.y }); }); });
    const frame = () => { rigs.forEach(pose); paint(); };
    ro.observe(stage); size(); turn(); gsap.ticker.add(frame);
    return {
      join, leave,
      destroy() { dead = true; spin?.kill(); [...guests.keys()].forEach(leave); gsap.killTweensOf(strokes); mine.swing.tween.kill(); gsap.ticker.remove(frame); ro.disconnect(); calm.removeEventListener('change', calmer); Object.entries(evs).forEach(([k, f]) => stage.removeEventListener(k, f)); },
    };
  }
  window.LobbyKit = { mount };
})();
