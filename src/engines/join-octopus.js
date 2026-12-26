/* The octopus in the Join a game window. It marks words with a highlighter, over and over.
   mount(el) -> { mood, destroy }, where mood(name) is one of:
     'write'    the loop: marks JOIN, marks PLAY, looks up, and the ink fades
     'search'   the same loop, faster, while a code is being looked up
     'wrong'    shakes its head and looks down, then goes back to writing
     'found'    marks both words and hops with its arms up
   Needs GSAP. With reduced motion on, each mood is one still picture. */
import { gsap } from 'gsap';

export const INK = '#46c2ff'; // the octopus stays red; only its ink is this color
// The octopus is public/favicon.svg. A test fails if these stop matching it.
const RED = '#d92818', BLACK = '#151515', ARM_WIDTH = 13.5;
const BODY = 'M50 5C69 5 81 18 81 35c0 11-4 17-6 27H25c-2-10-6-16-6-27C19 18 31 5 50 5z';
const PEN_ARM = 'M71 50C72 70 80 78 90.5 71'; // this one holds the highlighter
const ARMS = ['M29 50C28 70 20 78 9.5 71', 'M42 56C42 78 38 88 26.5 90', 'M58 56C58 78 62 88 73.5 90'];
const EYES = [[37.5, 39], [62.5, 39]], EYE = 11.5, PUPIL = 6.2, LOOK = 4.1;

// The picture is 220 x 164. The octopus sits above two rows of six letters.
const LEFT = 60, TOP = 6, GAP = 26, col = (i) => 110 + (i - 2.5) * GAP;
const ROWS = [{ y: 122, text: 'JOINVK', from: 0, to: 3 }, { y: 149, text: 'BHPLAY', from: 2, to: 5 }]
  .map((r) => ({ ...r, x0: col(r.from) - 12, x1: col(r.to) + 12 }));

const mix = (a, b, k) => a + (b - a) * k, rad = Math.PI / 180, f = (n) => n.toFixed(2);
const cubic = (p, u) => (1 - u) ** 3 * p[0] + 3 * (1 - u) ** 2 * u * p[1] + 3 * (1 - u) * u * u * p[2] + u ** 3 * p[3];

/* Each free arm is a chain of short links, so a wave can run down it.
   A link's direction is in degrees: 0 is down, 90 is away from the body, 180 is up. */
const LINKS = 16;
const chains = ARMS.map((d) => {
  const n = d.match(/[\d.]+/g).map(Number), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2);
  const side = xs[3] < 50 ? -1 : 1;
  return { x: xs[0], y: ys[0], side, links: Array.from({ length: LINKS }, (_, i) => {
    const a = i / LINKS, b = (i + 1) / LINKS, dx = (cubic(xs, b) - cubic(xs, a)) * side, dy = cubic(ys, b) - cubic(ys, a);
    return { s: (i + 0.5) / LINKS, length: Math.hypot(dx, dy), rest: Math.atan2(dx, dy) / rad };
  }) };
});

export function mount(host) {
  const [, sx, sy] = PEN_ARM.match(/M([\d.]+) ([\d.]+)/).map(Number);
  host.innerHTML = `<svg viewBox="0 0 220 164" aria-hidden="true" style="display:block;width:100%;height:auto;overflow:visible">
    ${ROWS.map(() => `<path data-ink fill="${INK}"/>`).join('')}
    <g fill="${BLACK}" font-family="Manrope, sans-serif" font-weight="600" font-size="19" text-anchor="middle">
      ${ROWS.map((r) => [...r.text].map((c, i) => `<text x="${col(i)}" y="${r.y + 6.8}">${c}</text>`).join('')).join('')}</g>
    <g data-spark stroke="${INK}" stroke-width="6" stroke-linecap="butt">
      ${[[-62, -14, -74, -22], [-66, 10, -81, 9], [62, -14, 74, -22], [66, 10, 81, 9]].map((l) => `<line x1="${110 + l[0]}" y1="${44 + l[1]}" x2="${110 + l[2]}" y2="${44 + l[3]}"/>`).join('')}</g>
    <g data-octopus>
      <g fill="none" stroke="${RED}" stroke-width="${ARM_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${ARMS.map((d) => `<path data-arm d="${d}"/>`).join('')}</g>
      <path fill="${RED}" d="${BODY}"/>
    </g>
    <g data-pen>
      <path fill="${INK}" d="M-3.4 0 L3.4 -3.6 L4 -9 H-4 Z"/>
      <path fill="${BLACK}" d="M-4.6 -8.4 H4.6 L6.8 -16 H-6.8 Z"/>
      <rect x="-6.8" y="-50" width="13.6" height="34.5" rx="3.4" fill="${INK}"/>
      <rect x="-6.8" y="-46" width="13.6" height="4" fill="${BLACK}"/>
    </g>
    <path data-hold fill="none" stroke="${RED}" stroke-width="${ARM_WIDTH}" stroke-linecap="round"/>
    <g data-octopus>
      ${EYES.map(([x, y]) => `<g data-eye><circle cx="${x}" cy="${y}" r="${EYE}" fill="#fff"/><circle data-pupil cx="${x}" cy="${y}" r="${PUPIL}" fill="${BLACK}"/></g><path data-lid fill="${RED}"/>`).join('')}
    </g>
  </svg>`;
  const all = (k) => [...host.querySelectorAll(`[data-${k}]`)], one = (k) => all(k)[0];
  const octopus = all('octopus'); // the body, and the eyes in front of the reaching arm
  const pen = one('pen'), hold = one('hold'), spark = one('spark');
  const inks = all('ink'), arms = all('arm'), pupils = all('pupil'), eyes = all('eye'), lids = all('lid');

  const [a, b] = ROWS;
  // Everything that moves. x, y: the pen tip. ink: how far each row is marked. The rest go from 0 to 1.
  const s = { x: a.x0, y: a.y, tilt: 32, ink0: 0, ink1: 0, fade: 1, meet: 0, blink: 0, turn: 0, hop: 0, sad: 0, cheer: 0 };
  let time = 0, state = 'write', later;

  function draw() {
    const lean = (s.x - 110) / 80; // the body follows the pen a little
    const bx = LEFT + lean * 9 + s.turn * 7, by = TOP - s.hop * 15 + s.sad * 3 + Math.sin(time * 2.2) * 1.1;
    const spin = (lean * 5 + s.turn * 5) * (1 - s.cheer);
    octopus.forEach((part) => part.setAttribute('transform', `translate(${f(bx)} ${f(by)}) rotate(${f(spin)} 50 60)`));

    chains.forEach((arm, i) => {
      let { x, y } = arm, d = `M${x} ${y}`;
      for (const l of arm.links) {
        const wave = (6 + 5 * s.cheer) * l.s * Math.sin(time * (2.4 + 4 * s.cheer) - l.s * 2.2 - i * 0.9);
        // Only the outer arm goes up; the inner two stay down to stand on
        const up = i ? 26 * l.s : 38 + 112 * l.s;
        const angle = mix(l.rest, up, i ? s.cheer * 0.6 : s.cheer) + wave - s.sad * 10 * l.s;
        x += Math.sin(angle * rad) * l.length * arm.side; y += Math.cos(angle * rad) * l.length;
        d += `L${f(x)} ${f(y)}`;
      }
      arms[i].setAttribute('d', d);
    });

    ROWS.forEach((r, i) => {
      const end = mix(r.x0, r.x1, i ? s.ink1 : s.ink0);
      inks[i].setAttribute('d', `M${r.x0 + 3} ${r.y - 11.5}L${f(end + 3)} ${r.y - 12.3}L${f(end - 3)} ${r.y + 11.6}L${r.x0 - 3} ${r.y + 12.4}Z`);
      inks[i].setAttribute('opacity', end - r.x0 < 0.5 ? 0 : f(s.fade));
    });

    // The pen, and the arm that reaches from the body to it
    const tx = s.x + s.turn * 3, ty = s.y - s.hop * 15, t = s.tilt * rad;
    pen.setAttribute('transform', `translate(${f(tx)} ${f(ty)}) rotate(${f(s.tilt)})`);
    const hx = tx + Math.sin(t) * 28, hy = ty - Math.cos(t) * 28;
    const c = Math.cos(spin * rad), n = Math.sin(spin * rad), px = bx + 50 + (sx - 50) * c - (sy - 60) * n, py = by + 60 + (sx - 50) * n + (sy - 60) * c;
    const reach = Math.hypot(hx - px, hy - py), low = 1 - s.cheer;
    hold.setAttribute('d', `M${f(px)} ${f(py)}C${f(px + 4 + 16 * s.cheer)} ${f(py + reach * 0.42 * low + 20 * s.cheer)} ${f(hx + 24 * low)} ${f(hy - 4 + 26 * s.cheer)} ${f(hx - 3)} ${f(hy)}`);

    // The eyes follow the pen tip, except when it looks up at you
    EYES.forEach(([ex, ey], i) => {
      const dx = tx - bx - ex, dy = ty - by - ey, far = Math.hypot(dx, dy) || 1;
      const lx = mix(mix(dx / far, 0, s.meet), 0, s.sad), ly = mix(mix(dy / far, 0, s.meet), 1, s.sad);
      pupils[i].setAttribute('cx', f(ex + lx * LOOK)); pupils[i].setAttribute('cy', f(ey + ly * LOOK));
      eyes[i].setAttribute('transform', `translate(0 ${f(ey * s.blink * 0.92)}) scale(1 ${f(1 - s.blink * 0.92)})`);
      // Sad eyelids slope down to the outside
      const out = i ? 1 : -1, w = EYE + 1.5, top = ey - EYE - 2, inner = top + 6 * s.sad, outer = top + 14 * s.sad;
      lids[i].setAttribute('d', `M${ex - out * w} ${top}L${ex + out * w} ${top}L${ex + out * w} ${f(outer)}L${ex - out * w} ${f(inner)}Z`);
    });
    spark.setAttribute('opacity', f(s.cheer));
    spark.setAttribute('transform', `translate(110 44) scale(${f(0.8 + 0.2 * s.cheer)}) translate(-110 -44)`);
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const still = { write: { x: a.x1, y: a.y, ink0: 1, ink1: 0, sad: 0, cheer: 0, tilt: 32, meet: 0 } };
  still.search = still.write;
  still.wrong = { ...still.write, sad: 1 };
  still.found = { x: 186, y: 48, tilt: 18, ink0: 1, ink1: 1, sad: 0, cheer: 1, meet: 1 };
  if (calm) {
    const show = (name) => { Object.assign(s, still[name]); draw(); };
    show('write');
    return { mood: show, destroy() { host.innerHTML = ''; } };
  }

  // One loop, about five seconds. It ends where it began
  const loop = gsap.timeline({ repeat: -1, defaults: { ease: 'power2.inOut' } })
    .to(s, { x: a.x1, ink0: 1, duration: 1.05, ease: 'power1.inOut' }, 0.15)
    .to(s, { tilt: 24, duration: 1.05 }, 0.15)
    .to(s, { x: b.x0, duration: 0.6 }, 1.25)
    .to(s, { y: a.y - 12, duration: 0.2, ease: 'power2.out' }, 1.25)
    .to(s, { y: b.y, duration: 0.38, ease: 'power2.in' }, 1.47)
    .to(s, { tilt: 34, duration: 0.6 }, 1.25)
    .to(s, { x: b.x1, ink1: 1, duration: 1.05, ease: 'power1.inOut' }, 1.92)
    .to(s, { tilt: 26, duration: 1.05 }, 1.92)
    .to(s, { x: 196, y: 128, tilt: 14, duration: 0.45, ease: 'power2.out' }, 3.02)
    .to(s, { meet: 1, duration: 0.25 }, 3.15)
    .to(s, { blink: 1, duration: 0.08, repeat: 1, yoyo: true, ease: 'none' }, 3.55)
    .to(s, { meet: 0, duration: 0.25 }, 4.05)
    .to(s, { fade: 0, duration: 0.45, ease: 'none' }, 4.1)
    .to(s, { x: a.x0, tilt: 32, duration: 0.8 }, 4.15)
    .to(s, { y: a.y - 14, duration: 0.45 }, 4.15)
    .to(s, { y: a.y, duration: 0.3, ease: 'power2.in' }, 4.65)
    .set(s, { ink0: 0, ink1: 0, fade: 1 }, 4.94);

  let act; // the current wrong or found move
  const at = { v: 1 }; // speed eases between moods, so the pen never jerks
  const speed = (v) => gsap.to(at, { v, duration: 0.3, overwrite: true, onUpdate: () => loop.timeScale(at.v) });
  const settle = { turn: 0, hop: 0, sad: 0, cheer: 0 };

  function mood(name) {
    if (name === state && name !== 'wrong') return;
    const before = state; state = name;
    later?.kill(); act?.kill();
    if (name === 'write' || name === 'search') {
      act = gsap.to(s, { ...settle, duration: 0.3, ease: 'power2.out' });
      if (before === 'found') loop.restart(); else loop.play();
      speed(name === 'search' ? 2.1 : 1);
    } else if (name === 'wrong') {
      loop.pause();
      act = gsap.timeline()
        .to(s, { sad: 1, hop: 0, cheer: 0, meet: 0, blink: 0, duration: 0.25, ease: 'power2.out' }, 0)
        .to(s, { keyframes: { turn: [0, -1, 1, -0.8, 0.6, 0] }, duration: 0.75, ease: 'sine.inOut' }, 0);
      later = gsap.delayedCall(2.4, () => mood('write'));
    } else {
      loop.pause();
      act = gsap.timeline()
        .to(s, { ink0: 1, ink1: 1, fade: 1, sad: 0, turn: 0, blink: 0, duration: 0.25, ease: 'power2.out' }, 0)
        .to(s, { x: 186, y: 48, tilt: 18, cheer: 1, meet: 1, duration: 0.4, ease: 'back.out(1.6)' }, 0.05)
        .to(s, { hop: 1, duration: 0.2, repeat: 3, yoyo: true, ease: 'power2.out' }, 0.1);
    }
  }
  const tick = (_, delta) => { time += Math.min(delta, 50) / 1000; draw(); };
  draw();
  gsap.ticker.add(tick);
  return { mood, destroy() { gsap.ticker.remove(tick); loop.kill(); act?.kill(); later?.kill(); gsap.killTweensOf([s, at]); host.innerHTML = ''; } };
}
