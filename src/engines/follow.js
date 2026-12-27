/* Smooths somebody else's cursor. Points come about 20 times a second; this plays them back evenly, a moment later.
   follow(arrive, glide): arrive(point) for each real point in order, glide(x, y) for the places in between.
   push(points) adds points, each { x, y, ... }; step() runs once a frame. */
const SPREAD = 55; // ms that one message's points are spread over, a little more than the time between two messages

export function follow(arrive, glide) {
  let from = null, line = [];
  const take = () => { const p = line.shift(); from = p; arrive(p); };
  return {
    push(points, calm) {
      const now = performance.now(), start = line.length ? line.at(-1).at : now;
      if (!line.length && from) from = { ...from, at: now };
      // Falling behind, as after a hidden tab: catch up instead of replaying it all
      const each = calm || !from || start - now > 200 ? 0 : SPREAD / points.length;
      points.forEach((p, i) => line.push({ ...p, at: start + each * (i + 1) }));
      if (line.length > 200) this.finish();
    },
    step() {
      const now = performance.now();
      while (line.length && (line[0].at <= now || line[0].at - now > 1000)) take();
      if (line.length && from) { const to = line[0], k = (now - from.at) / (to.at - from.at || 1); glide(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k); }
    },
    /* Everything that is still waiting, at once */
    finish() { while (line.length) take(); },
  };
}
