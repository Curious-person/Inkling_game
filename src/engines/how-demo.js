/* The How to play demos: short silent loops on the drawings in src/lib/HowDemo.jsx.
   HowDemo.play(svg, name) -> stop(). With reduced motion on, it shows one telling moment and stays still.
   Everything moves on one timeline per demo, so a demo can be put at any second: play(svg, name, 2.5). */
import { gsap } from 'gsap';
import { WORDS, reverse } from '../lib/how-board.js';
import { COLORS, RED } from '../lib/colors.js';

export const GRID = { x: 25, y: 15, cell: 27 };
const YELLOW = COLORS[1], GREEN = COLORS[2];
const spot = (r, c) => ({ x: GRID.x + (c + .5) * GRID.cell, y: GRID.y + (r + .5) * GRID.cell });

/* The marker swipe of src/engines/game.js, as an SVG path */
function swipe({ r, c, dr, dc }, len) {
  const { x, y, cell } = GRID, n = Math.hypot(dr, dc) * len, ux = n ? dc * len / n : 1, uy = n ? dr * len / n : 0, half = .33, tip = .36, full = n + tip * 2, phase = (r * 3 + c) % 5, up = [], down = [];
  for (let i = 0; i <= 14; i++) {
    const t = full * i / 14, bow = Math.sin(t / full * Math.PI * 1.6 + phase) * .035, lean = .09;
    const p = (side) => (x + (c + .5 + ux * (t - tip + side * lean) - uy * (bow + side * half)) * cell).toFixed(1) + ' ' + (y + (r + .5 + uy * (t - tip + side * lean) + ux * (bow + side * half)) * cell).toFixed(1);
    up.push(p(-1)); down.unshift(p(1));
  }
  return 'M' + [...up, ...down].join('L') + 'Z';
}

function stageFor(svg) {
  const $ = (q) => svg.querySelector(q), tl = gsap.timeline({ repeat: -1 }), jobs = [];
  /* A number that writes itself into the drawing whenever the timeline moves */
  const value = (from, write) => { const v = { n: from }; let was; jobs.push(() => { if (v.n !== was) { was = v.n; write(v.n); } }); return v; };
  const text = (name, from, show = String) => { const el = $(`[data-text="${name}"]`); return value(from, (n) => { el.textContent = show(n); }); };
  const step = (v, n, at) => tl.set(v, { n }, at);
  /* Grows from its own middle. Written by hand, because GSAP misplaces drawings that start at no size at all */
  const grow = (el, from, to, t, duration, ease, [x, y] = [0, 0]) => {
    const size = value(to, (n) => el.setAttribute('transform', `translate(${x} ${y}) scale(${n}) translate(${-x} ${-y})`));
    tl.fromTo(size, { n: from }, { n: to, duration, ease, immediateRender: false }, t);
  };
  const pop = (q, at) => grow($(q), 1.6, 1, at, .5, 'back.out(2.4)');

  /* A cursor: the arrow points one way and its name or picture sits on the other side, as in the game */
  const cursor = (id) => {
    const q = `[data-cursor="${id}"]`, el = $(q), arrow = $(q + ' [data-arrow]');
    return {
      at: (p, t = 0) => tl.set(el, { x: p.x, y: p.y }, t),
      show: (t) => tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .25 }, t),
      hide: (t) => tl.to(el, { opacity: 0, duration: .25 }, t),
      go: (p, t, duration = .6, ease = 'power2.inOut') => tl.to(el, { x: p.x, y: p.y, duration, ease }, t),
      press: (t) => tl.to(arrow, { scale: .8, duration: .1, yoyo: true, repeat: 1, svgOrigin: '0 0' }, t)
    };
  };
  /* Somebody drags across a word. Light while they drag, solid once it is theirs, gone if somebody was faster */
  function drag(who, word, color, t, duration, { kept = true, upTo = 1, light = .45 } = {}) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); $('[data-ink]').append(path);
    path.setAttribute('fill', color); path.setAttribute('opacity', 0);
    const run = value(0, (n) => path.setAttribute('d', swipe(word, Math.round(n)))), ease = 'sine.inOut', end = word.len * upTo;
    tl.set(path, { opacity: light }, t).to(run, { n: end, duration, ease }, t);
    who.go(spot(word.r + word.dr * end, word.c + word.dc * end), t, duration, ease);
    tl.to(path, { opacity: kept ? .92 : 0, duration: kept ? .2 : .45 }, t + duration);
  }
  /* The same scraps every time: one burst from the badge */
  function confetti(t, x, y) {
    const box = $('[data-confetti]');
    for (let i = 0; i < 30; i++) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect'), k = (i * .618) % 1, j = Math.abs(Math.sin(i * 12.9) * 43.7) % 1, a = -Math.PI * (.08 + .84 * k), far = 55 + j * 95;
      for (const [n, v] of Object.entries({ x: -4, y: -1.8, width: 7 + j * 4, height: 3.6, fill: COLORS[i % 8], opacity: 0 })) el.setAttribute(n, v);
      box.append(el);
      tl.set(el, { x, y, opacity: 1, rotation: k * 360, skewX: -14 }, t)
        .to(el, { x: x + Math.cos(a) * far * 1.35, duration: 2.1, ease: 'power2.out' }, t)
        .to(el, { y: Math.max(6, y + Math.sin(a) * far), duration: .6, ease: 'power3.out' }, t).to(el, { y: 190, duration: 1.5 + j * .5, ease: 'power1.in' }, t + .6)
        .to(el, { rotation: '+=' + (k > .5 ? 400 : -400), duration: 2.4, ease: 'none' }, t);
    }
  }
  /* The badge springs up, then the words under it */
  function badge(t) {
    tl.set($('[data-end]'), { opacity: 1 }, t)
      .fromTo(svg.querySelectorAll('[data-in]'), { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: .4, stagger: .1, ease: 'power3.out' }, t + .3);
    grow($('[data-badge]'), 0, 1, t, .6, 'back.out(1.7)', [160, 52]);
  }
  return { $, svg, tl, jobs, text, step, grow, pop, cursor, drag, confetti, badge };
}
/* The clock runs down one second at a time, and its bar with it */
function clock(s, from, t, every) {
  const time = s.text('time', from, (n) => '0:' + String(n).padStart(2, '0')), note = s.text('note', 0, (n) => ['Hurry', 'Time is up'][n]);
  for (let i = 1; i <= from; i++) s.step(time, from - i, t + i * every);
  s.tl.fromTo(s.$('[data-bar]'), { scaleX: from / 12 }, { scaleX: 0, duration: from * every, ease: 'none', transformOrigin: '0 50%' }, t);
  return note;
}

/* Each builds its timeline and returns the second that says the most on its own */
const DEMOS = {
  setup(s) {
    const me = s.cursor('me'), scenes = [...s.svg.querySelectorAll('[data-scene]')];
    me.at({ x: 292, y: 168 }); me.show(.1);
    scenes.forEach((el, i) => {
      const t = i * 1.75, pick = el.querySelector('[data-pick]'), hit = { x: +el.dataset.x, y: 134 }, last = i === scenes.length - 1, q = (n) => el.querySelectorAll(n);
      s.tl.fromTo(el, { opacity: 0, x: 24 }, { opacity: 1, x: 0, duration: .3, ease: 'power3.out' }, t);
      me.go(hit, t + .15, .55); me.press(t + .72);
      // What was chosen before lets go as the new one is marked
      s.tl.to(q('[data-was] [data-swipe]'), { scaleX: 0, duration: .15, transformOrigin: '0 50%' }, t + .8).to(q('[data-was] [data-edge]'), { opacity: 0, duration: .1 }, t + .8)
        .fromTo(pick.querySelector('[data-swipe]'), { scaleX: 0 }, { scaleX: 1, duration: .35, ease: 'power2.inOut', transformOrigin: '0 50%' }, t + .8)
        .fromTo(pick.querySelector('[data-edge]'), { opacity: 0 }, { opacity: 1, duration: .1 }, t + .8)
        .to(q('[data-old]'), { opacity: 0, duration: .12 }, t + .8)
        .fromTo(q('[data-new]'), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .3, ease: 'power3.out' }, t + .88);
      if (!last) s.tl.to(el, { opacity: 0, x: -24, duration: .2, ease: 'power2.in' }, t + 1.55);
    });
    s.tl.to({}, { duration: .5 });
    return 3.3;
  },
  invite(s) {
    const me = s.cursor('me'), copied = s.text('copy', 0, (n) => ['Copy', 'Copied'][n]), title = s.text('title', 0, (n) => ['Waiting for friends', 'Mia is here', '2 friends are here', '3 friends are here'][n]), count = s.text('count', 1, (n) => n + ' of 8 players');
    s.tl.fromTo(s.$('[data-sweep]'), { rotation: 0 }, { rotation: 360, duration: 6, ease: 'none', svgOrigin: '238 88' }, 0);
    me.at({ x: 150, y: 168 }); me.show(.1); me.go({ x: 145, y: 126 }, .3, .7); me.press(1.05); s.step(copied, 1, 1.15);
    me.hide(1.8);
    ['mia', 'jun', 'leo'].forEach((id, i) => {
      const t = 2.1 + i * .85, el = s.$(`[data-friend="${id}"]`);
      s.tl.set(el, { opacity: 1 }, t).fromTo(el.querySelector('[data-ripple]'), { opacity: .6 }, { opacity: 0, duration: .7, ease: 'power2.out' }, t + .1);
      s.grow(el, 0, 1, t, .5, 'back.out(2)'); s.grow(el.querySelector('[data-ripple]'), 1, 1.9, t + .1, .7, 'power2.out');
      s.step(title, i + 1, t); s.step(count, i + 2, t);
    });
    s.tl.to({}, { duration: .1 }, 5.9);
    return 5.3;
  },
  'race-hunt'(s) {
    const me = s.cursor('me'), mia = s.cursor('mia'), mine = s.text('me', 0), hers = s.text('mia', 0), { OTTER, TIGER, ZEBRA } = WORDS, last = reverse(TIGER);
    me.at(spot(1.6, 3)); mia.at(spot(2.4, 8)); me.show(.1); mia.show(.1);
    me.go(spot(0, 1), .3, .5); s.drag(me, OTTER, RED, .85, .75, { light: .8 }); s.step(mine, 1, 1.65); s.pop('[data-text="me"]', 1.65);
    mia.go(spot(ZEBRA.r, ZEBRA.c), .4, .7); s.drag(mia, ZEBRA, YELLOW, 1.2, .9); s.step(hers, 1, 2.15); s.pop('[data-text="mia"]', 2.15);
    // Both spot TIGER, from opposite ends
    me.go(spot(TIGER.r, TIGER.c), 1.9, .7); mia.go(spot(last.r, last.c), 2.3, .75);
    s.drag(me, TIGER, RED, 2.8, .85, { light: .8 }); s.drag(mia, last, YELLOW, 3.1, .6, { kept: false, upTo: .5 });
    s.step(mine, 2, 3.7); s.pop('[data-text="me"]', 3.7);
    s.tl.fromTo(s.$('[data-say]'), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .3, ease: 'power3.out' }, 3.75);
    mia.go(spot(2.4, 6.4), 4.1, .7);
    s.tl.to({}, { duration: .1 }, 5.9);
    return 5;
  },
  'coop-hunt'(s) {
    const me = s.cursor('me'), mia = s.cursor('mia'), jun = s.cursor('jun'), found = s.text('found', 0, (n) => 'Team, ' + n + ' of 8 found'), { OTTER, TIGER, ZEBRA, PANDA } = WORDS;
    const bar = (n, t) => { s.step(found, n, t); s.tl.to(s.$('[data-bar]'), { scaleX: n / 8, duration: .4, ease: 'power2.out', transformOrigin: '0 50%' }, t); };
    s.tl.set(s.$('[data-bar]'), { scaleX: 0, transformOrigin: '0 50%' }, 0);
    me.at(spot(1.5, 4)); mia.at(spot(2, 5.5)); jun.at(spot(2.6, 4)); [me, mia, jun].forEach((c) => c.show(.1));
    // They start together, then each takes a part of the grid
    me.go(spot(0, 1), .5, .7); mia.go(spot(ZEBRA.r, ZEBRA.c), .5, .8); jun.go(spot(PANDA.r, PANDA.c), .5, .8);
    s.drag(me, OTTER, RED, 1.35, .8, { light: .8 }); bar(1, 2.2);
    s.drag(jun, PANDA, GREEN, 1.75, .9); bar(2, 2.7);
    s.drag(mia, ZEBRA, YELLOW, 2.1, 1); bar(3, 3.15);
    me.go(spot(TIGER.r, TIGER.c), 2.6, .7); jun.go(spot(2.9, 8), 3, .9); s.drag(me, TIGER, RED, 3.45, .8, { light: .8 }); bar(4, 4.3);
    s.tl.to({}, { duration: .1 }, 5.6);
    return 5;
  },
  'race-win'(s) {
    const mine = s.text('me', 4), note = clock(s, 4, .2, .65), row = (id) => s.$(`[data-row="${id}"]`);
    // One last word lifts you past Mia
    s.step(mine, 5, 1.3); s.pop('[data-text="me"]', 1.3);
    s.tl.to(s.$('[data-row="me"] [data-score-bar]'), { attr: { width: 130 }, duration: .4, ease: 'power2.out' }, 1.3)
      .to(s.$('[data-row="mia"] [data-score-bar]'), { attr: { width: 104 }, duration: .4 }, 1.3)
      .to(s.$('[data-row="leo"] [data-score-bar]'), { attr: { width: 52 }, duration: .4 }, 1.3)
      .to(row('me'), { y: 8, duration: .6, ease: 'power3.inOut' }, 1.4).to(row('mia'), { y: 48, duration: .6, ease: 'power3.inOut' }, 1.4);
    const a = s.text('place-me', 2), b = s.text('place-mia', 1); s.step(a, 1, 1.7); s.step(b, 2, 1.7);
    s.step(note, 1, 2.8);
    s.tl.to(s.$('[data-play]'), { opacity: 0, duration: .25 }, 3.4);
    s.badge(3.65); s.confetti(3.9, 160, 58);
    s.tl.to({}, { duration: .1 }, 6.6);
    return 4.75;
  },
  'coop-win'(s) {
    const mia = s.cursor('mia'), found = s.text('found', 7, (n) => n < 8 ? 'Team, ' + n + ' of 8 found' : 'Every word is found'), { TIGER } = WORDS;
    const time = clock(s, 9, .2, .65); s.step(time, 0, 0);
    mia.at(spot(1.6, 6)); mia.show(.1); mia.go(spot(TIGER.r, TIGER.c), .5, .8);
    s.drag(mia, TIGER, YELLOW, 1.4, .9); s.step(found, 8, 2.35);
    s.tl.to(s.$('[data-play]'), { opacity: 0, duration: .25 }, 3.1); mia.hide(3.1);
    s.badge(3.35); s.confetti(3.6, 160, 58);
    s.tl.to({}, { duration: .1 }, 6.3);
    return 4.45;
  }
};

function play(svg, name, at) {
  if (!DEMOS[name]) return () => {}; // Teams is a picture
  const s = stageFor(svg), still = DEMOS[name](s), { tl } = s, all = svg.querySelector('[data-all]'), draw = () => s.jobs.forEach((job) => job());
  const end = tl.duration();
  tl.fromTo(all, { opacity: 0 }, { opacity: 1, duration: .25 }, 0).to(all, { opacity: 0, duration: .25 }, end);
  tl.eventCallback('onUpdate', draw);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) svg.querySelector('[data-confetti]')?.remove();
  if (calm || at !== undefined) tl.pause(at ?? still);
  draw();
  return () => { tl.kill(); };
}
export const HowDemo = { play };
