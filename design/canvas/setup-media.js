/* The setup banner: a field of letters with words from the chosen theme picked out in marker.
   window.SetupMedia.mount(canvas) -> { show({ words, rows, shared }), destroy() } */
(() => {
  const ABC = 'ABCDEFGHIKLMNOPRSTUVWY', RED = '#d92818', INK = '#151515';
  const noise = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  function mount(canvas) {
    const ctx = canvas.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let W = 0, H = 0, view = null, marks = [], tl = null, dead = false;
    const anim = { fade: 1 };
    function layout() {
      const box = canvas.parentElement;
      W = box.clientWidth; H = box.clientHeight;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      if (!view) return;
      const cell = H / view.rows, cols = Math.ceil(W / cell), last = view.rows - 1, w = view.words;
      const wide = W > 900, side = (cols - 8) * cell > W / 2 + 180; // the upright word only fits beside the title on a wide banner
      const spots = wide
        ? [[1, 1, 1, 0], [0, 3, 1, 0], [cols - 8, 0, 0, 1], [cols - 6, 1, 1, 0]]
        : [[0, 0, 1, 0], [cols - 6, W > 600 ? 0 : last, 1, 0]];
      marks = spots.map(([c, r, dx, dy], i) => (dy && !side ? null : { word: w[i], c, r, dx, dy, p: marks[i]?.p ?? 1, mine: view.shared || i % 2 === 0 })).filter(Boolean);
      view.cell = cell; view.cols = cols;
    }
    function draw() {
      if (!view || dead) return;
      const { cell, cols, rows } = view, put = new Map();
      marks.forEach(m => [...m.word].forEach((ch, i) => put.set((m.c + m.dx * i) + ',' + (m.r + m.dy * i), ch)));
      ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H);
      ctx.font = `100 ${cell * .62}px Grandstander, cursive`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = (c + .5) * cell, y = (r + .5) * cell, key = put.get(c + ',' + r);
        // Letters thin out towards the middle so the title always has clear space
        const d = Math.hypot((x - W / 2) / Math.min(W / 2, 430), (y - H / 2) / (H * .62));
        ctx.globalAlpha = (key ? 1 : Math.max(0, Math.min(1, (d - .72) / .3))) * anim.fade;
        ctx.fillStyle = key ? INK : '#a3a3a3';
        ctx.fillText(key || ABC[Math.floor(noise(c + rows, r) * ABC.length)], x, y + cell * .05);
      }
      ctx.globalCompositeOperation = 'multiply';
      for (const m of marks) if (m.p > 0) (m.mine ? swipe : loop)(m, cell);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    // Local axes: u runs along the word, v across it
    const place = (m, cell, len) => { ctx.translate((m.c + .5) * cell, (m.r + .5) * cell); if (m.dy) ctx.rotate(Math.PI / 2); ctx.translate(-cell * .55, 0); return len * cell + cell * .1; };
    function swipe(m, cell) {
      ctx.save(); const L = place(m, cell, m.word.length), h = cell * .4, bend = cell * .09;
      ctx.beginPath(); ctx.rect(-cell, -cell, cell + (L + cell * .3) * m.p, cell * 2); ctx.clip();
      ctx.globalAlpha = .9 * anim.fade; ctx.fillStyle = ctx.strokeStyle = RED;
      ctx.beginPath(); ctx.moveTo(cell * .06, -h + bend); ctx.bezierCurveTo(L * .35, -h - bend * 1.6, L * .62, -h + bend * 1.7, L, -h - bend);
      ctx.lineTo(L - cell * .07, h - bend); ctx.bezierCurveTo(L * .62, h + bend * 1.7, L * .35, h - bend * 1.6, 0, h + bend); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    function loop(m, cell) {
      ctx.save(); const L = place(m, cell, m.word.length);
      ctx.globalAlpha = anim.fade; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, cell * .04); ctx.lineCap = 'round';
      ctx.beginPath();
      for (let u = 0; u <= m.p; u += .01) {
        const a = (-.6 + u * 2.1) * Math.PI, k = 1 + (u - .5) * .06;
        ctx.lineTo(L / 2 + Math.cos(a) * L * .54 * k, Math.sin(a) * cell * .5 * k);
      }
      ctx.stroke(); ctx.restore();
    }
    function show(next) {
      const first = !view, same = view && next.words.join() === view.words.join() && next.rows === view.rows && next.shared === view.shared;
      if (same) return;
      tl?.kill();
      if (first || reduce.matches || !window.gsap) { view = { ...next }; layout(); marks.forEach(m => { m.p = 1; }); anim.fade = 1; draw(); return; }
      tl = window.gsap.timeline({ onUpdate: draw })
        .to(anim, { fade: 0, duration: .14 })
        .add(() => { view = { ...next }; layout(); marks.forEach(m => { m.p = 0; }); marks.forEach((m, i) => tl.to(m, { p: 1, duration: .5, ease: 'power2.inOut' }, .24 + i * .13)); })
        .to(anim, { fade: 1, duration: .2 });
    }
    const ro = new ResizeObserver(() => { layout(); draw(); });
    ro.observe(canvas.parentElement);
    // Redraw when the thin face arrives, however late
    let tries = 0;
    (async function font() { while (!dead && tries++ < 60) { const f = await document.fonts.load('100 30px Grandstander', 'A').catch(() => []); if (f.length) return draw(); await new Promise(r => setTimeout(r, 90)); } })();
    return { show, destroy() { dead = true; tl?.kill(); ro.disconnect(); } };
  }
  window.SetupMedia = { mount };
})();
