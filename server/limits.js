/* A budget per visitor that refills evenly over a minute.
   take(who, cost) is 0 when it is allowed, or the seconds to wait. */
export class Budget {
  constructor(perMinute) { this.max = perMinute; this.used = new Map(); }
  left(who) {
    const u = this.used.get(who); if (!u) return this.max;
    return Math.min(this.max, u.left + (Date.now() - u.at) / 60000 * this.max);
  }
  wait(who, cost = 1) { const short = cost - this.left(who); return short <= 0 ? 0 : Math.ceil(short / this.max * 60); }
  take(who, cost = 1) {
    const wait = this.wait(who, cost);
    if (!wait) this.used.set(who, { left: this.left(who) - cost, at: Date.now() });
    return wait;
  }
  // Takes what is there, even when it is not enough. For a cost known only afterwards
  charge(who, cost) { this.used.set(who, { left: Math.max(0, this.left(who) - cost), at: Date.now() }); }
  tidy() { for (const who of this.used.keys()) if (this.left(who) >= this.max) this.used.delete(who); }
}
