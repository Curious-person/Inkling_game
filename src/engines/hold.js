/* Press and hold for fingers, so a swipe still scrolls the page. A mouse does not need this: it scrolls with its wheel.
   onHold(stage, take, drop) -> { press, stop }
   Call press(e) on pointerdown. If the finger stays put for a moment, take(e) runs with its latest event and the page
   stops scrolling until it lifts. If it moves first, the browser scrolls and take never runs.
   On a busy phone a swipe can arrive late and look like a hold. Its own clock gives it away, and drop(e) undoes the take.
   The elements under it must not have touch-action: none, or the page cannot scroll from there. */
const WAIT = 250, SLIP = 10;

export function onHold(stage, take, drop) {
  let first = null, last = null, timer = null, held = null, start = null;
  const forget = () => { clearTimeout(timer); timer = first = last = null; };
  function press(e) {
    if (held !== null) return;
    forget();
    if (!e.isPrimary) return; // a second finger means pinching
    first = last = start = e;
    timer = setTimeout(() => { const now = last; held = now.pointerId; forget(); take(now); }, WAIT);
  }
  const move = (e) => {
    if (e.pointerId !== start?.pointerId) return;
    const slid = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > SLIP;
    if (held !== null) { if (slid && e.timeStamp - start.timeStamp < WAIT) { held = null; drop(e); } return; }
    if (first) { last = e; if (slid) forget(); }
  };
  const up = (e) => { if (e.pointerId === held) held = null; if (e.pointerId === first?.pointerId) forget(); };
  // The browser asks here whether a moving finger may scroll. It has to be listening before the finger lands.
  const still = (e) => { if (held !== null && e.cancelable) e.preventDefault(); };
  // A long press also opens a menu on some phones, which would take the finger away
  const menu = (e) => { if (first || held !== null) e.preventDefault(); };
  const evs = { pointerdown: (e) => { if (first && !e.isPrimary) forget(); }, pointermove: move, pointerup: up, pointercancel: up, contextmenu: menu };
  Object.entries(evs).forEach(([k, f]) => stage.addEventListener(k, f));
  stage.addEventListener('touchmove', still, { passive: false });
  return {
    press,
    stop() { forget(); Object.entries(evs).forEach(([k, f]) => stage.removeEventListener(k, f)); stage.removeEventListener('touchmove', still); },
  };
}
