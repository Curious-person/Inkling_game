/* Confetti for the winner: marker-shaped scraps thrown from behind the badge, all moved by GSAP.
   ResultsKit.confetti(canvas, { x, y }, colors) -> stop() */
(() => {
  function confetti(canvas, from, colors) {
    const gsap = window.gsap, W = canvas.offsetWidth, H = canvas.offsetHeight, d = Math.min(window.devicePixelRatio || 1, 2), ctx = canvas.getContext('2d'), R = gsap.utils.random;
    canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    const bits = [], tl = gsap.timeline({ onComplete: stop });
    // One burst from the badge, then one from each lower corner
    const throwFrom = (x, y, n, at, aim) => {
      for (let i = 0; i < n; i++) {
        const b = { x, y, spin: R(0, 360), flip: R(0, 6), alpha: 0, w: R(12, 26), h: R(6, 10), color: colors[i % colors.length] }, t = at + R(0, .25), rise = R(.55, .95), fall = R(1.7, 2.9), a = aim + R(-.75, .75), push = R(.35, 1) * Math.min(W, H) * .75;
        const px = x + Math.cos(a) * push, py = y + Math.sin(a) * push;
        bits.push(b);
        tl.set(b, { alpha: 1 }, t)
          .to(b, { x: px + R(-90, 90), duration: rise + fall, ease: 'power2.out' }, t)
          .to(b, { y: py, duration: rise, ease: 'power3.out' }, t).to(b, { y: H + 40, duration: fall, ease: 'power1.in' }, t + rise)
          .to(b, { spin: '+=' + R(-540, 540), flip: '+=' + R(8, 18), duration: rise + fall, ease: 'none' }, t);
      }
    };
    const up = -Math.PI / 2, n = W < 640 ? 34 : 60;
    throwFrom(from.x, from.y, n, 0, up); throwFrom(0, H * .8, n / 2, .55, up + .6); throwFrom(W, H * .8, n / 2, .55, up - .6);
    function draw() {
      ctx.clearRect(0, 0, W, H);
      for (const b of bits) {
        if (!b.alpha || b.y > H + 30) continue;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin * Math.PI / 180); ctx.scale(1, Math.cos(b.flip)); ctx.transform(1, 0, -.25, 1, 0, 0); ctx.fillStyle = b.color; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
      }
    }
    function stop() { tl.kill(); gsap.ticker.remove(draw); ctx.clearRect(0, 0, W, H); }
    gsap.ticker.add(draw);
    return stop;
  }
  window.ResultsKit = { confetti };
})();
