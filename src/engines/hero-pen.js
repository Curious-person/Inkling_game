import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PENS } from './pens.js';
import { onHold } from './hold.js';

const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

/* ---------- the 3D pen: a transparent three.js layer where 1 unit = 1 CSS px ---------- */
export function createPen(canvas, kind, red, text) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  const env = pmrem.fromScene(room, .03);
  scene.environment = env.texture; scene.environmentIntensity = .7;
  const DIST = 1700, camera = new THREE.PerspectiveCamera(30, 1, 100, 4000);
  camera.position.z = DIST;
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-420, 640, 1100); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 20; sun.shadow.blurSamples = 25; sun.shadow.bias = -.0004;
  sun.shadow.camera.near = 50; sun.shadow.camera.far = 3200;
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: .24 }));
  paper.receiveShadow = true;
  const pen = PENS[kind](new THREE.Color(red), text);
  pen.group.traverse(o => { if (!o.isMesh) return; o.castShadow = !o.userData.flat;
    // three.js only honours envMapIntensity when the map is set on the material itself
    if (o.material.envMapIntensity !== undefined && o.material.envMapIntensity !== 1) o.material.envMap = env.texture; });
  scene.add(sun, sun.target, paper, pen.group);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), R = new THREE.Quaternion();
  let W = 1, H = 1;
  return {
    pen, scale: 1,
    resize(w, h) {
      W = w; H = h;
      renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = 2 * Math.atan(h / 2 / DIST) / RAD; camera.updateProjectionMatrix();
      paper.scale.set(w * 1.5, h * 1.5, 1);
      const c = sun.shadow.camera, r = Math.max(w, h) * .62;
      c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix();
    },
    draw(p) {
      const a = p.ang * RAD, e = p.el * RAD;
      Y.set(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e));
      Z.set(0, 0, 1).addScaledVector(Y, -Y.z).normalize();
      X.crossVectors(Y, Z);
      pen.group.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)).multiply(R.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.roll * RAD));
      pen.group.position.set(p.x - W / 2, H / 2 - p.y, p.z);
      pen.group.scale.setScalar(this.scale);
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
      env.dispose(); pmrem.dispose(); room.dispose(); renderer.dispose();
    },
  };
}

/* ---------- ink helpers ---------- */
// Sweep a slanted chisel nib along the points, as one path so a stroke never doubles over itself
function chiselPath(pts, h) {
  const nib = [[-h * .2, h * .5], [-h * .08, -h * .46], [h * .2, -h * .5], [h * .08, h * .46]], path = new Path2D();
  const poly = q => {
    let area = 0;
    q.forEach((p, i) => { const n = q[(i + 1) % q.length]; area += p[0] * n[1] - n[0] * p[1]; });
    if (area < 0) q.reverse();
    q.forEach((p, i) => i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]));
    path.closePath();
  };
  pts.forEach((p, i) => {
    poly(nib.map(n => [p.x + n[0], p.y + n[1]]));
    if (i) nib.forEach((n, k) => {
      const m = nib[(k + 1) % 4], o = pts[i - 1];
      poly([[o.x + n[0], o.y + n[1]], [o.x + m[0], o.y + m[1]], [p.x + m[0], p.y + m[1]], [p.x + n[0], p.y + n[1]]]);
    });
  });
  return path;
}

/* ---------- the hero ----------
   mode "free": draw anywhere.  "grid": capsules snap to a letter grid.  "line": bars snap to the name's letters. */
export async function mount(o) {
  const { stage, name, ink, gl, mode, red = '#d92818', onChange = () => {} } = o;
  // The font stylesheet can arrive after us, and load() resolves empty until it does, so ask again for a few seconds
  const need = ['100 200px Grandstander', '600 40px Manrope', '800 40px Manrope'], until = performance.now() + 5000;
  while (performance.now() < until && !o.cancelled?.()) {
    const got = await Promise.all(need.map(f => document.fonts.load(f, 'Inkling').catch(() => [])));
    if (got.every(g => g.length)) break;
    await new Promise(r => setTimeout(r, 80));
  }
  if (o.cancelled?.()) return null;
  const ctx = ink.getContext('2d');
  let pen3d = null;
  try { pen3d = createPen(gl, o.pen, red, o.label || ''); } catch (e) { console.warn('3D pen unavailable', e); }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, S = 1, box = null, letters = [], cell = 0, grid = null;
  let strokes = [], live = null, found = new Set(), fading = [];
  let home = {}, pose = null, drag = null, hover = false, raf = 0, last = 0, homeTimer = 0, dead = false, inkLeft = 1, dirty3d = true, t0 = performance.now();

  const text = () => (name?.textContent || '').trim();
  function measure() {
    const r = stage.getBoundingClientRect(), k = r.width / stage.offsetWidth || 1;
    W = stage.offsetWidth; H = stage.offsetHeight;
    const local = q => ({ x: (q.left - r.left) / k, y: (q.top - r.top) / k, w: q.width / k, h: q.height / k });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ink.width = W * dpr; ink.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mode === 'grid') {
      const n = o.rows[0].length, m = o.rows.length;
      cell = W < 760 ? (W - 12) / o.span : Math.min(W / n, (H - 170) / m);
      stage.style.setProperty('--cell', cell + 'px');
      grid = { x: W / 2 - n * cell / 2, y: H / 2 - m * cell / 2, n, m };
      box = { x: W / 2 - o.span * cell / 2, y: H / 2 - cell / 2, w: o.span * cell, h: cell };
    } else {
      stage.style.setProperty('--fs', '200px');
      const w200 = name.getBoundingClientRect().width / k;
      const fs = Math.min((W * (o.fit || .88)) / w200 * 200, H * (o.maxH || .56));
      stage.style.setProperty('--fs', fs + 'px');
      box = { ...local(name.getBoundingClientRect()), fs };
      const node = document.createTreeWalker(name, NodeFilter.SHOW_TEXT).nextNode();
      letters = node ? [...node.data].map((ch, i) => {
        const g = document.createRange(); g.setStart(node, i); g.setEnd(node, i + 1);
        return { ch, ...local(g.getBoundingClientRect()) };
      }).filter(l => l.ch.trim()) : [];
      // Optical centre: sit the letters' visual middle on the page's middle, not the line box
      ctx.font = `100 ${fs}px Grandstander, sans-serif`;
      const m = ctx.measureText(text());
      box.asc = m.actualBoundingBoxAscent; box.desc = m.actualBoundingBoxDescent;
      box.xh = ctx.measureText('n').actualBoundingBoxAscent;
      box.base = H / 2 + box.asc / 2 - (o.lift || 0) * fs;
      const lineMid = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      stage.style.setProperty('--dy', (box.base - H / 2 - lineMid) + 'px');
    }
    S = clamp(W / 1440, .5, 1.25) * (o.size || 1);
    if (pen3d) { pen3d.scale = S; pen3d.resize(W, H); }
    home = { z: 0, roll: 0, ...o.home({ W, H, S, box, cell, grid, letters }) };
    if (!drag) pose = { ...home };
    dirty3d = true;
  }

  /* what has been highlighted so far */
  function report() {
    if (mode === 'grid') return onChange({ found: [...found], total: o.words.length, lit: strokes.flatMap(cellsOf) });
    const hit = letters.filter((l, i) => mode === 'line'
      ? strokes.some(s => s.a <= i && s.b >= i)
      : strokes.some(s => s.pts.some((p, j) => {
        const q = s.pts[j - 1] || p, cx = l.x + l.w / 2;
        return Math.min(p.x, q.x) - box.fs * .08 <= cx && Math.max(p.x, q.x) + box.fs * .08 >= cx && Math.abs((p.y + q.y) / 2 - (box.base - box.xh / 2)) < box.fs * .5;
      })));
    onChange({ letters: hit.length, total: letters.length, done: letters.length > 0 && hit.length === letters.length });
  }

  const cellAt = p => ({ c: clamp(Math.floor((p.x - grid.x) / cell), 0, grid.n - 1), r: clamp(Math.floor((p.y - grid.y) / cell), 0, grid.m - 1) });
  const centre = q => ({ x: grid.x + (q.c + .5) * cell, y: grid.y + (q.r + .5) * cell });
  function snap(a, p) {
    const A = centre(a), dx = p.x - A.x, dy = p.y - A.y, n0 = Math.hypot(dx, dy) / cell;
    if (n0 < .5) return a;
    const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)), ux = Math.round(Math.cos(k * Math.PI / 4)), uy = Math.round(Math.sin(k * Math.PI / 4));
    let n = Math.round(n0 / Math.hypot(ux, uy));
    while (n > 0 && (a.c + ux * n < 0 || a.c + ux * n >= grid.n || a.r + uy * n < 0 || a.r + uy * n >= grid.m)) n--;
    return { c: a.c + ux * n, r: a.r + uy * n };
  }
  const cellsOf = s => {
    const n = Math.max(Math.abs(s.b.c - s.a.c), Math.abs(s.b.r - s.a.r));
    return Array.from({ length: n + 1 }, (_, i) => (s.a.r + Math.sign(s.b.r - s.a.r) * i) * grid.n + s.a.c + Math.sign(s.b.c - s.a.c) * i);
  };
  function read(s) {
    const n = Math.max(Math.abs(s.b.c - s.a.c), Math.abs(s.b.r - s.a.r));
    let w = '';
    for (let i = 0; i <= n; i++) w += o.rows[s.a.r + Math.sign(s.b.r - s.a.r) * i][s.a.c + Math.sign(s.b.c - s.a.c) * i];
    return w;
  }
  const letterAt = x => { let b = 0; letters.forEach((l, i) => { if (x >= l.x - 2) b = i; }); return b; };

  function capsule(s, alpha) {
    const a = centre(s.a), b = centre(s.b);
    ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineWidth = cell * .9; ctx.strokeStyle = red;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x + .01, b.y); ctx.stroke();
  }
  function bar(x0, x1) {
    const h = box.xh * 1.22, y = box.base - box.xh / 2 - h / 2, sk = h * .05;
    ctx.globalAlpha = 1; ctx.fillStyle = red;
    ctx.beginPath(); ctx.moveTo(x0 + sk, y); ctx.lineTo(x1 + sk, y + 2); ctx.lineTo(x1 - sk, y + h); ctx.lineTo(x0 - sk, y + h - 2); ctx.fill();
  }
  const span = (a, b) => [letters[a].x - box.fs * .015, letters[b].x + letters[b].w + box.fs * .005];

  function drawInk(now) {
    ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    if (mode === 'free') {
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = red; ctx.globalAlpha = .9;
      for (const s of live ? [...strokes, live] : strokes) if (s.pts.length) ctx.fill(s.path ||= chiselPath(s.pts, box.fs * .4));
      ctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'grid') {
      strokes.forEach(s => capsule(s, 1));
      fading = fading.filter(f => now - f.t < 380);
      fading.forEach(f => capsule(f, (1 - (now - f.t) / 380) * .8));
      if (live) capsule(live, .85);
    } else if (letters.length) {
      strokes.forEach(s => s.b < letters.length && bar(...span(s.a, s.b)));
      if (live) bar(Math.min(live.x0, live.x1), Math.max(live.x0, live.x1));
      (o.friends || []).forEach((f, i) => friend(f, i, now));
    }
    ctx.globalAlpha = 1;
  }

  /* demo friends (line mode): each circles some letters, holds, lets go, and drifts back */
  function friend(f, i, now) {
    const a = letters[f.from], b = letters[Math.min(f.to, letters.length - 1)];
    if (!a || !b || !f.el) return;
    const T = 8200, t = motion.matches ? .5 : (((now - t0) / T) + f.phase) % 1;
    const p = t < .32 ? ease(t / .32) : 1, fade = t > .8 ? 1 - Math.min(1, (t - .8) / .08) : 1;
    const xh = box.xh, cx = (a.x + b.x + b.w) / 2, rx = (b.x + b.w - a.x) / 2 + box.fs * .03;
    const tall = f.tall ? box.asc : xh, low = f.low ? box.desc : 0;
    const cy = box.base - (tall - low) / 2, ry = (tall + low) / 2 + box.fs * .07;
    const at = u => { const g = (-.62 + u * 2.12) * Math.PI, k = 1 + (u - .5) * .07; return [cx + Math.cos(g) * rx * k, cy + Math.sin(g) * ry * k]; };
    ctx.globalAlpha = fade; ctx.strokeStyle = f.color; ctx.lineWidth = Math.max(2, box.fs * .009); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let u = 0; u <= p; u += .012) { const q = at(u); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    let q = at(p);
    if (t > .32) {
      const e = at(1), s = at(0), rest = t > .84 ? ease((t - .84) / .16) : 0, away = ease(clamp((t - .36) / .14, 0, 1));
      q = [e[0] + away * (1 - rest) * f.dx * box.fs + (s[0] - e[0]) * rest, e[1] + away * (1 - rest) * f.dy * box.fs + (s[1] - e[1]) * rest];
    }
    f.el.style.transform = `translate(${q[0]}px, ${q[1]}px)`; f.el.style.opacity = 1;
  }

  /* pointer */
  const at = e => { const r = stage.getBoundingClientRect(), k = r.width / W || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
  function overPen(p) {
    const a = pose.ang * RAD, l = pen3d.pen.length * S * Math.cos(pose.el * RAD), dx = p.x - pose.x, dy = pose.y - p.y;
    const s = dx * Math.cos(a) + dy * Math.sin(a), d = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a));
    return s > -14 && s < l * 1.1 && d < pen3d.pen.width * S / 2 + 12 ? s / Math.cos(pose.el * RAD) : null;
  }
  const WRITE = { ang: o.write?.ang ?? 58, el: o.write?.el ?? 38 };
  function down(e) {
    if (e.button || e.target.closest('a,button,input,label,[data-ui]')) return;
    // A finger has to press and hold the pen itself; anywhere else, and any swipe, belongs to the page
    if (e.pointerType === 'mouse') take(e); else if (!drag && (!pen3d || overPen(at(e)) != null)) hold.press(e);
  }
  function take(e) {
    const p = at(e), s = pen3d ? overPen(p) : null;
    const g = s == null ? 0 : s * Math.cos(WRITE.el * RAD);
    drag = { id: e.pointerId, p, ox: -g * Math.cos(WRITE.ang * RAD), oy: g * Math.sin(WRITE.ang * RAD), touch: false, held: s != null, moved: false };
    try { stage.setPointerCapture(e.pointerId); } catch {}
    clearTimeout(homeTimer);
    stage.style.cursor = 'grabbing';
    onChange({ holding: true });
    e.preventDefault(); wake();
  }
  function move(e) {
    const p = at(e);
    if (drag) { if (e.pointerId === drag.id) { drag.moved ||= Math.hypot(p.x - drag.p.x, p.y - drag.p.y) > 4; drag.p = p; } }
    else if (pen3d && e.pointerType === 'mouse') {
      const h = overPen(p) != null && !e.target.closest('a,button,[data-ui]');
      if (h !== hover) { hover = h; stage.style.cursor = h ? 'grab' : 'crosshair'; wake(); }
    }
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    finish(); drag = null; hover = false;
    stage.style.cursor = 'crosshair';
    onChange({ holding: false });
    homeTimer = setTimeout(() => { homeTimer = 0; wake(); }, 900);
    wake();
  }
  function begin(p) {
    if (mode === 'free') live = { pts: [{ ...p }] };
    else if (mode === 'grid') { const c = cellAt(p); live = { a: c, b: c }; }
    else live = { x0: clamp(p.x, box.x, box.x + box.w), x1: clamp(p.x, box.x, box.x + box.w) };
  }
  function extend(p) {
    if (mode === 'free') { const l = live.pts.at(-1); if (Math.hypot(l.x - p.x, l.y - p.y) > 2) { live.pts.push({ ...p }); live.path = null; inkLeft -= .0004; } }
    else if (mode === 'grid') live.b = snap(live.a, p);
    else { const x = clamp(p.x, box.x, box.x + box.w); inkLeft = Math.max(.12, inkLeft - Math.abs(x - live.x1) / W * .3); live.x1 = x; }
  }
  function finish() {
    const s = live; live = null;
    if (!s) return;
    if (mode === 'free') { strokes.push(s); }
    else if (mode === 'grid') {
      const w = read(s), hit = o.words.find(k => k === w || k === [...w].reverse().join(''));
      if (hit && !found.has(hit)) { found.add(hit); strokes.push(s); }
      else if (!hit) fading.push({ ...s, t: performance.now() });
    } else if (Math.abs(s.x1 - s.x0) > 6) {
      const a = letterAt(Math.min(s.x0, s.x1) + 3), b = letterAt(Math.max(s.x0, s.x1) - 3);
      const all = [...strokes, { a, b: Math.max(a, b) }].sort((m, n) => m.a - n.a);
      strokes = all.reduce((r, q) => { const l = r.at(-1); if (l && q.a <= l.b + 1) l.b = Math.max(l.b, q.b); else r.push({ ...q }); return r; }, []);
    }
    report();
  }

  /* loop: runs only while something is moving */
  function frame(now) {
    raf = 0; if (dead) return;
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    let busy = false;
    if (pose) {
      let goal, rate;
      if (drag) {
        let x = drag.p.x + drag.ox, y = drag.p.y + drag.oy;
        if (mode === 'line') { const l = box.base - box.xh / 2; if (Math.abs(y - l) < box.fs * .55) y = l + (y - l) * .12; }
        const vx = clamp((x - pose.x) * .16, -16, 16);
        goal = { x, y, z: 0, ang: WRITE.ang + vx, el: WRITE.el, roll: vx * .8 }; rate = 26;
      } else if (homeTimer) { goal = { ...pose, z: pose.z, ang: WRITE.ang, roll: 0 }; rate = 10; }
      else { goal = { ...home, ...(hover ? { z: home.z + 16 * S, roll: home.roll + 5, ang: home.ang + 1.5 } : {}) }; rate = 5.5; inkLeft += (1 - inkLeft) * dt * 2; }
      const k = motion.matches && !drag ? 1 : 1 - Math.exp(-dt * rate), kr = motion.matches ? 1 : 1 - Math.exp(-dt * Math.min(rate, 14));
      for (const q of ['x', 'y', 'z', 'ang', 'el', 'roll']) {
        const d = goal[q] - pose[q];
        if (Math.abs(d) > .05) { busy = true; pose[q] += d * (q === 'x' || q === 'y' ? k : kr); } else pose[q] = goal[q];
      }
      if (drag) {
        const tip = { x: pose.x, y: pose.y };
        if (!live && !drag.touch && Math.hypot(goal.x - pose.x, goal.y - pose.y) < 30 && Math.abs(pose.el - WRITE.el) < 9 && (drag.moved || !drag.held)) { drag.touch = true; begin(tip); }
        else if (live) extend(tip);
        busy = true;
      }
      if (inkLeft < .995) busy ||= !drag && !homeTimer;
    }
    if (live || fading.length || dirty3d || drag || o.friends || busy) drawInk(now);
    if (pen3d && (busy || dirty3d)) { pen3d.pen.setInk?.(clamp(inkLeft, 0, 1)); pen3d.draw(pose); }
    dirty3d = false;
    if (busy || fading.length || (o.friends && !motion.matches)) raf = requestAnimationFrame(frame);
  }
  const wake = () => { dirty3d = true; if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  function reset() {
    strokes = (o.start || []).map(s => ({ ...s })); found = new Set(mode === 'grid' ? strokes.map(read) : []);
    live = null; report(); wake();
  }
  const refit = () => { measure(); strokes = mode === 'free' ? [] : strokes; report(); wake(); };
  measure(); reset();
  if (mode === 'free' && o.sample && !strokes.length) { strokes = [{ pts: o.sample({ box, letters }) }]; report(); }
  const ro = new ResizeObserver(() => { if (stage.offsetWidth !== W || stage.offsetHeight !== H) refit(); });
  ro.observe(stage);
  const late = () => { if (!strokes.length || mode !== 'free') refit(); };
  document.fonts.addEventListener('loadingdone', late);
  const hold = onHold(stage, take, up);
  const evs = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]];
  evs.forEach(([k, f]) => stage.addEventListener(k, f));
  motion.addEventListener('change', wake);
  stage.style.cursor = 'crosshair';
  return {
    clear() { strokes = []; found.clear(); live = null; report(); wake(); },
    // Keyboard and one-tap route to the same result as dragging
    fill() {
      if (mode === 'free') strokes = [{ pts: [{ x: letters[0].x + box.fs * .1, y: box.base - box.xh / 2 }, { x: box.x + box.w - box.fs * .1, y: box.base - box.xh / 2 }] }];
      else if (mode === 'line') strokes = [{ a: 0, b: letters.length - 1 }];
      report(); wake();
    },
    refit,
    destroy() { dead = true; cancelAnimationFrame(raf); clearTimeout(homeTimer); ro.disconnect(); document.fonts.removeEventListener('loadingdone', late); motion.removeEventListener('change', wake); hold.stop(); evs.forEach(([k, f]) => stage.removeEventListener(k, f)); pen3d?.dispose(); },
  };
}
