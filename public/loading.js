/* The loading screen: the octopus swims up from below the page, settles in the middle as the logo,
   looks left, then right. A plain script with no imports, so it runs before the app (and GSAP) has downloaded.

   window.inklingLoading.still      a promise, kept while the octopus holds still looking left: the moment for heavy work
   window.inklingLoading.finished   a promise, kept once the octopus has looked right
   window.inklingLoading.started    main.jsx sets this, so a bundle that never arrived is noticed
   window.inklingLoading.leave()    fades the screen out once the octopus has finished; called when the first screen is ready
   window.inklingLoading.fail()     says that loading failed and offers to try again

   After the look right the octopus floats in place, so a slow connection never looks frozen. */
(() => {
  // The drawing is public/favicon.svg. A test fails if these stop matching it.
  const RED = '#d92818', BLACK = '#151515', ARM_WIDTH = 13.5;
  const BODY = 'M50 5C69 5 81 18 81 35c0 11-4 17-6 27H25c-2-10-6-16-6-27C19 18 31 5 50 5z';
  const ARMS = ['M29 50C28 70 20 78 9.5 71', 'M71 50C72 70 80 78 90.5 71', 'M42 56C42 78 38 88 26.5 90', 'M58 56C58 78 62 88 73.5 90'];
  const EYES = [[37.5, 39], [62.5, 39]], EYE = 11.5, PUPIL = 6.2, LOOK = 4.1;

  // Seconds. Each stroke snaps the open arms shut, and that is what pushes the body up.
  const STROKES = [0.12, 0.8, 1.48], SNAP = 0.26, REOPEN = 0.3;
  const SETTLE = 1.86, ARRIVE = 2.45;
  const LOOK_LEFT = 2.5, STILL = 2.76, LOOK_RIGHT = 3.02, END = 3.45;
  const LAG = 0.13; // how far the tip of an arm trails behind its root

  const clamp = (x) => Math.min(1, Math.max(0, x));
  const mix = (a, b, k) => a + (b - a) * k;
  const span = (t, from, length) => clamp((t - from) / length);
  const smooth = (x) => x * x * (3 - 2 * x);
  const easeOut = (x) => 1 - (1 - x) ** 3;
  const spring = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; // goes a little past, then lands
  const rad = Math.PI / 180;

  /* Arms. Each is a chain of short links; a pose is the direction of every link, in degrees:
     0 points down, 90 points away from the body, 180 points up. */
  const LINKS = 22;
  const arms = ARMS.map((d, i) => {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = d.match(/[\d.]+/g).map(Number);
    const side = i % 2 ? 1 : -1, inner = i > 1;
    const at = (u) => [[x0, x1, x2, x3], [y0, y1, y2, y3]].map((p) =>
      (1 - u) ** 3 * p[0] + 3 * (1 - u) ** 2 * u * p[1] + 3 * (1 - u) * u * u * p[2] + u ** 3 * p[3]);
    const links = Array.from({ length: LINKS }, (_, n) => {
      const a = at(n / LINKS), b = at((n + 1) / LINKS), s = (n + 0.5) / LINKS;
      const dx = (b[0] - a[0]) * side, dy = b[1] - a[1];
      return {
        s, length: Math.hypot(dx, dy),
        logo: Math.atan2(dx, dy) / rad,
        open: inner ? 24 + 74 * s : 48 + 84 * s,
        shut: inner ? 5 - 9 * s : 15 - 22 * s,
      };
    });
    return { x: x0, y: y0, side, inner, links };
  });

  // 1 is arms wide open, 0 is snapped shut
  function openness(t) {
    let open = 1;
    STROKES.forEach((start, i) => {
      if (t < start) return;
      open = 1 - easeOut(span(t, start, SNAP));
      const next = STROKES[i + 1];
      if (next) open += smooth(span(t, start + REOPEN, next - start - REOPEN));
    });
    return open;
  }

  function armPath(arm, t, float) {
    const late = (arm.inner ? 0.035 : 0) + (arm.side > 0 ? 0.02 : 0); // not all four in lockstep
    let x = arm.x, y = arm.y;
    const points = [[x, y]];
    for (const link of arm.links) {
      const then = t - late - LAG * link.s;
      const swim = mix(link.shut, link.open, openness(then));
      const home = span(then, SETTLE, 0.62);
      const angle = mix(swim, link.logo, home > 0 ? spring(home) : 0)
        + float * 9 * link.s * Math.sin(t * 2.6 - link.s * 2.4 - (arm.inner ? 0.9 : 0));
      x += Math.sin(angle * rad) * link.length * arm.side;
      y += Math.cos(angle * rad) * link.length;
      points.push([x, y]);
    }
    return 'M' + points.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L');
  }

  /* The way up, worked out once: every stroke pushes, water slows it down. 0 is below the page, 1 the middle. */
  const STEP = 1 / 240, track = [{ at: 0, speed: 0 }];
  for (let t = 0, at = 0, speed = 0; t < ARRIVE; t += STEP) {
    const push = STROKES.some((start) => t > start && t < start + SNAP) ? 1 : 0;
    speed += (push * 20 - speed * 3.6) * STEP;
    at += speed * STEP;
    track.push({ at, speed });
  }
  const total = track.at(-1).at, fastest = Math.max(...track.map((p) => p.speed));
  function rise(t) {
    const p = track[Math.min(track.length - 1, Math.round(Math.max(0, t) / STEP))];
    return { at: p.at / total, speed: t < ARRIVE ? p.speed / fastest : 0 };
  }

  // Pupils: up while swimming, then left, then right
  function look(t) {
    const left = smooth(span(t, LOOK_LEFT, 0.2)), right = smooth(span(t, LOOK_RIGHT, 0.24));
    return [mix(-LOOK * left, LOOK, right), mix(-3.6, 0, Math.max(smooth(span(t, ARRIVE - 0.4, 0.35)), left))];
  }

  const screen = document.createElement('div');
  screen.id = 'loading';
  screen.setAttribute('role', 'status');
  screen.setAttribute('aria-label', 'Loading Inkling');
  screen.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:hidden;background:#fff;display:grid;place-items:center;transition:opacity .35s ease-out';
  screen.innerHTML = `<style>
    #loading { --octopus: clamp(132px, 26vmin, 240px); }
    #loading .failed { position: absolute; top: calc(50% + var(--octopus) / 2 + 20px); left: 20px; right: 20px; text-align: center; color: ${BLACK}; font: 500 16px/1.5 Manrope, 'Helvetica Neue', sans-serif; }
    #loading .failed p { margin: 0 0 18px; }
    #loading .failed b { display: block; font-size: 19px; font-weight: 700; }
    #loading .failed button { min-height: 56px; padding: 0 30px; border: 0; border-radius: 28px; background: ${BLACK}; color: #fff; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; }
    #loading .failed button:focus-visible { outline: 3px solid ${RED}; outline-offset: 3px; }
    @media (max-height: 480px) { #loading:has(.failed) { --octopus: 84px; align-items: start !important; padding-top: 16px; } #loading .failed { top: 112px; } }
  </style><svg viewBox="0 0 100 100" aria-hidden="true" style="width:var(--octopus);aspect-ratio:1;overflow:visible;will-change:transform"><g>
    <g fill="none" stroke="${RED}" stroke-width="${ARM_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${ARMS.map((d) => `<path d="${d}"/>`).join('')}</g>
    <path fill="${RED}" d="${BODY}"/>
    ${EYES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${EYE}" fill="#fff"/><circle class="pupil" cx="${x + LOOK}" cy="${y}" r="${PUPIL}" fill="${BLACK}"/>`).join('')}
  </g></svg>`;
  document.body.append(screen);
  const svg = screen.querySelector('svg'), body = svg.querySelector('g');
  const armPaths = [...body.querySelector('g').children], pupils = [...svg.querySelectorAll('.pupil')];

  function draw(t) {
    const float = smooth(span(t, END, 1.2)); // only when the app needs longer than the swim
    const { at, speed } = rise(t);
    const size = svg.clientWidth, below = innerHeight / 2 + size * 0.5; // the head just out of sight
    const past = Math.sin(Math.PI * smooth(span(t, ARRIVE - 0.65, 0.95))) * 0.035; // drifts a touch high, sinks back
    svg.style.transform = `translateY(${((1 - at) * below - (past + float * 0.02 * Math.sin((t - END) * 1.7)) * size).toFixed(2)}px)`;

    const calm = 1 - smooth(span(t, ARRIVE - 0.4, 0.4));
    const tall = 1 + calm * (0.11 * speed - 0.05 * openness(t));
    body.setAttribute('transform', `translate(50 45) scale(${(1 / tall).toFixed(4)} ${tall.toFixed(4)}) translate(-50 -45)`);
    arms.forEach((arm, i) => armPaths[i].setAttribute('d', armPath(arm, t, float)));
    const [x, y] = look(t);
    pupils.forEach((pupil, i) => { pupil.setAttribute('cx', EYES[i][0] + x); pupil.setAttribute('cy', EYES[i][1] + y); });
  }

  let frame = 0, gone = false, failed = false, rested, arrived;
  const still = new Promise((resolve) => { rested = resolve; });
  const finished = new Promise((resolve) => { arrived = resolve; });

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { rested(); arrived(); } // the logo, already in place
  else {
    let t = 0, last;
    const tick = (now) => {
      // A busy moment slows the swim down instead of making it jump
      t += Math.min(1 / 30, Math.max(0, (now - (last ?? now)) / 1000));
      last = now;
      draw(t);
      if (t >= STILL) rested();
      if (t >= END) arrived();
      frame = requestAnimationFrame(tick);
    };
    draw(0);
    frame = requestAnimationFrame(tick);
  }

  const loading = window.inklingLoading = {
    still, finished, started: false,
    async leave() {
      await finished;
      if (gone || failed) return;
      gone = true;
      screen.style.opacity = 0;
      screen.style.pointerEvents = 'none';
      setTimeout(() => { cancelAnimationFrame(frame); if (!failed) screen.remove(); }, 400);
    },
    async fail() {
      if (failed) return;
      failed = true;
      await finished;
      cancelAnimationFrame(frame);
      if (frame) draw(END); // rest as the logo: floating would look like it was still loading
      const note = document.createElement('div');
      note.className = 'failed';
      note.setAttribute('role', 'alert');
      note.innerHTML = '<p><b>Inkling couldn’t load</b>Check your connection, then try again.</p><button type="button">Try again</button>';
      note.querySelector('button').onclick = () => location.reload();
      screen.removeAttribute('role');
      screen.removeAttribute('aria-label');
      screen.style.opacity = 1;
      screen.style.pointerEvents = '';
      screen.append(note);
      if (!screen.isConnected) document.body.append(screen); // a later screen can fail too, after this one has left
      note.querySelector('button').focus({ preventScroll: true });
    },
  };

  // The page's load event waits for the app's script, so if it has not started by then it never will
  addEventListener('load', () => { if (!loading.started) loading.fail(); });
})();
