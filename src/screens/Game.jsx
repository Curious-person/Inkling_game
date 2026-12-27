import React from 'react';
import { gsap } from 'gsap';
import { AVATARS } from '../lib/avatars.js';
import { RED } from '../lib/colors.js';
import { GameKit } from '../engines/game.js';
import { SoundKit } from '../engines/sound.js';
import { modeName } from '../lib/settings.js';
import Ask from '../lib/Ask.jsx';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import './Game.css';

const LOW = 30;
/* One game, as the server tells it. The server decides who found what and when it is over; this screen shows that,
   and sends what you marked. It stays for a moment after the end, until Room moves on to the results. */
export default class Game extends React.Component {
  constructor(props) {
    super(props);
    for (const k of ['stage', 'grid', 'ink', 'letters', 'clock', 'rank', 'me']) this[k + 'Ref'] = (el) => { this[k + 'El'] = el; };
    this.ask = () => this.setState({ asking: true });
    this.stay = () => this.setState({ asking: false });
    this.state = { left: this.left(), asking: false };
  }
  left() { const { game } = this.props.room; return Math.max(0, Math.ceil((Math.min(game.endsAt - this.props.live.now(), game.endsAt - game.startsAt)) / 1000)); }
  person(id) { return this.props.room.game.players.find((p) => p.id === id); }
  others() { const { room } = this.props; return room.people.filter((p) => p.id !== room.you); }
  calm() { return !gsap || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  componentDidMount() {
    const { live, room } = this.props, { game } = room;
    // "Go" only for those who were here for the start
    if (live.now() - game.startsAt < 1500) SoundKit.play('go');
    SoundKit.music('game');
    this.kit = GameKit.mount({ stage: this.stageEl, grid: this.gridEl, ink: this.inkEl, me: this.meEl, size: game.size, color: () => live.me?.color ?? RED, claim: (stroke) => this.claim(stroke), cursor: live.cursor('game') });
    this.unhear = live.onCursor((m) => this.kit.hear(m));
    this.marked = new Set(); this.sync(true);
    if (!this.calm()) {
      gsap.fromTo(this.lettersEl.children, { opacity: 0 }, { opacity: 1, duration: 0.4, stagger: { amount: 0.5, grid: [game.size, game.size], from: 'center' } });
      this.floating = gsap.timeline().fromTo(this.clockEl, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, delay: 0.3, ease: 'back.out(1.6)' }).to(this.clockEl, { y: -5, duration: 2.2, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    }
    // Always worked out from the end, never counted down, so a sleeping tab wakes up with the right time
    this.ticking = setInterval(() => { const left = this.left(); if (left !== this.state.left && !this.props.room.game.over) this.setState({ left }); }, 200);
  }
  componentWillUnmount() { clearInterval(this.ticking); this.floating?.kill(); this.unhear(); this.kit.destroy(); }
  // Remember where each row was, then slide it from there once the order has changed
  getSnapshotBeforeUpdate(prev) {
    if (prev.room.game !== this.props.room.game) this.rows = new Map([...this.rankEl.children].map((el) => [el.dataset.player, { y: el.offsetTop, n: el.querySelector('[data-score]').textContent }]));
    return null;
  }
  componentDidUpdate(prev) { this.slide(); if (prev.room !== this.props.room) this.sync(); }
  /* Brings the cursors and the ink up to date with the server's state */
  sync(first) {
    const { room } = this.props, now = this.others(), ids = now.map((p) => p.id);
    (this.was || []).filter((id) => !ids.includes(id)).forEach((id) => this.kit.leave(id));
    now.forEach((p) => { this.kit.join(p.id, { cursor: this.stageEl.querySelector('[data-cursor="' + p.id + '"]'), color: p.color }); this.kit.away(p.id, !p.here); });
    this.was = ids;
    const fresh = room.game.words.filter((w) => w.by && !this.marked.has(w.text));
    fresh.forEach((w, i) => { this.marked.add(w.text); this.kit.mark(w, this.person(w.by).color, first ? 0.5 + i * 0.12 : 0); });
    if (fresh.length && !first) SoundKit.play(fresh.some((w) => w.by === room.you) ? 'found' : 'friend');
  }
  async claim(stroke) {
    const { live } = this.props, { outcome, word, by } = await live.claim(stroke);
    if (outcome === 'taken') live.say(by === this.props.room.you ? 'You already have ' + word + '.' : (this.person(by)?.name ?? 'Somebody') + ' already found ' + word + '.', 3000);
    return outcome === 'found';
  }
  slide() {
    if (!this.rows || !this.rankEl) return;
    const was = this.rows; this.rows = null;
    if (this.calm()) return;
    for (const el of this.rankEl.children) {
      const old = was.get(el.dataset.player), score = el.querySelector('[data-score]'); if (!old) continue;
      const up = old.y > el.offsetTop;
      if (old.y !== el.offsetTop) gsap.fromTo(el, { y: old.y - el.offsetTop, zIndex: up ? 2 : 1, position: 'relative' }, { y: 0, duration: 0.7, ease: 'power3.inOut', overwrite: true, clearProps: 'transform,zIndex,position' });
      if (score.textContent !== old.n) gsap.fromTo(score, { scale: 1.7 }, { scale: 1, duration: 0.6, ease: 'back.out(2.4)', clearProps: 'transform' });
    }
  }
  renderVals() {
    const s = this.state, { room, live } = this.props, { game } = room, me = live.me, coop = game.mode === 'coop', { words } = game;
    const present = new Map(room.people.map((p) => [p.id, p])), count = (id) => words.filter((w) => w.by === id).length;
    // Somebody who left stays in the standings only with the words they found
    const all = game.players.map((p, i) => ({ ...p, i, src: AVATARS[p.avatar], n: count(p.id), fade: present.get(p.id)?.here ? 1 : 0.45, you: p.id === me.id ? 'You' : !present.has(p.id) ? 'Left' : present.get(p.id).here ? '' : 'Away' })).filter((p) => p.n || present.has(p.id));
    const order = all.sort((a, b) => b.n - a.n || a.i - b.i), top = Math.max(1, order[0].n);
    const SIZE = [[72, 5, 18, 23, 44], [60, 4, 15, 19, 34], [52, 4, 13, 17, 28], [44, 3, 12, 16, 22]];
    const yours = words.filter((w) => w.by === me.id), left = words.filter((w) => !w.by), theirs = words.filter((w) => w.by && w.by !== me.id);
    const time = game.over?.reason === 'time_up' ? 0 : s.left, clock = Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0'), low = time <= LOW, out = {};
    for (const k of ['stage', 'grid', 'ink', 'letters', 'clock', 'rank']) out[k + 'Ref'] = this[k + 'Ref'];
    return { ...out, mine: me.color, mineInk: me.ink, mode: modeName(game.mode), about: room.settings.theme + ', ' + game.size + ' × ' + game.size, size: game.size,
      title: yours.length ? 'You found ' + yours.length + (yours.length === 1 ? ' word' : ' words') : 'Find your first word',
      yours, left, leftTitle: left.length ? left.length + ' still hidden' : 'Every word is found',
      anyTheirs: theirs.length > 0, theirs: theirs.map((w) => { const p = this.person(w.by); return { text: w.text, by: p.name, color: p.color }; }),
      letters: [...game.letters].map((ch) => ({ ch })), gridLabel: game.size + ' by ' + game.size + ' letter grid with ' + words.length + ' hidden words',
      clock, clockLabel: clock + ' left', clockNote: !time ? 'Time is up' : low ? 'Hurry' : 'Time left', clockBg: low ? RED : '#151515', clockInk: low ? '#ffffff' : RED, clockPart: time * 1000 / (game.endsAt - game.startsAt),
      rankTitle: coop ? 'Team, ' + (words.length - left.length) + ' of ' + words.length + ' found' : 'Standings',
      ranks: order.map((p, i) => { const [pic, edge, round, text, score] = SIZE[Math.min(i, 3)]; return { ...p, place: 1 + order.findIndex((q) => q.n === p.n), pic: pic + 'px', edge: edge + 'px', round: round + 'px', text: text + 'px', score: score + 'px', bar: p.n / top * 100 + '%', said: p.n + (p.n === 1 ? ' word' : ' words') }; }),
      pointers: [{ id: 'me', ref: this.meRef, name: me.name, pic: false, color: me.color, text: me.ink }, ...this.others().map((p) => ({ id: p.id, ref: null, name: p.name, pic: true, src: AVATARS[p.avatar], color: p.color, text: p.ink }))],
      ask: this.ask, asking: s.asking && !game.over, stay: this.stay, leave: this.props.onLeave
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-game">
        <main className="gm" ref={v.stageRef} style={{ position: 'relative', isolation: 'isolate', minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif', userSelect: 'none', WebkitUserSelect: 'none' }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', minHeight: '60px', boxSizing: 'border-box', padding: '8px 20px', borderBottom: '1px solid #e6e6e6' }}>
            <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '17px', fontWeight: 700 }}><Brand /><span style={{ color: '#6b6b6b', fontWeight: 500 }}>{v.mode}</span></p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <p className="gm-set" style={{ margin: 0, fontSize: '15px', fontWeight: 500, color: '#636363' }}>{v.about}</p>
              <div style={{ display: 'flex', gap: '8px' }}><SoundButton music /><SoundButton /></div>
              <button type="button" onClick={v.ask} style={{ minHeight: '44px', padding: '0 18px', border: '1px solid #cfcfcf', borderRadius: '22px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600 }}>Leave</button>
            </div>
          </header>
          <div className="gm-cols" style={{ flex: 1, display: 'grid', gridTemplateColumns: '300px minmax(0, 1fr) 300px' }}>
            <section className="gm-side gm-words" aria-label="Your words" style={{ boxSizing: 'border-box', padding: '32px 24px', borderRight: '1px solid #e6e6e6', display: 'flex', flexDirection: 'column', gap: '28px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <h1 style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: '46px', lineHeight: 1.04, letterSpacing: '-0.02em', textWrap: 'balance' }}>{v.title}</h1>
                <ul style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', margin: 0, padding: 0, listStyle: 'none' }}>
                  {v.yours.map((w, i) => (
                    <li key={w.id ?? i} data-word={w.text} style={{ position: 'relative', padding: '5px 16px 6px', color: v.mineInk, fontSize: '19px', fontWeight: 700, letterSpacing: '0.06em' }}><span style={{ position: 'absolute', inset: 0, borderRadius: '3px', background: v.mine, transform: 'skewX(-10deg) rotate(-0.6deg)' }} /><span style={{ position: 'relative' }}>{w.text}</span></li>
                  ))}
                </ul>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>{v.leftTitle}</h2>
                <ul style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', margin: 0, padding: 0, listStyle: 'none' }}>
                  {v.left.map((w, i) => (
                    <li key={w.id ?? i} style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '0.04em' }}>{w.text}</li>
                  ))}
                </ul>
              </div>
              {v.anyTheirs ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>Found by friends</h2>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: 0, padding: 0, listStyle: 'none' }}>
                    {v.theirs.map((w, i) => (
                      <li key={w.id ?? i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '16px', fontWeight: 600, letterSpacing: '0.04em' }}><span style={{ position: 'relative', padding: '0 4px' }}><span style={{ position: 'absolute', left: 0, right: 0, bottom: '1px', height: '9px', borderRadius: '2px', background: w.color, transform: 'skewX(-12deg)' }} /><span style={{ position: 'relative' }}>{w.text}</span></span><span style={{ fontSize: '14px', fontWeight: 500, letterSpacing: 0, color: '#636363', minWidth: 0, overflowWrap: 'anywhere' }}>{w.by}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
            <section className="gm-play" aria-label="Letter grid" style={{ boxSizing: 'border-box', alignSelf: 'start', minHeight: 'calc(100vh - 61px)', padding: '24px 24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
              <div className="gm-grid" ref={v.gridRef} role="img" aria-label={v.gridLabel} style={{ position: 'relative', width: 'var(--g)', height: 'var(--g)', touchAction: 'none' }}>
                <canvas ref={v.inkRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
                <div ref={v.lettersRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${v.size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${v.size}, minmax(0, 1fr))`, fontSize: `calc(var(--g) / ${v.size} * 0.46)`, fontWeight: 600, lineHeight: 1 }}>
                  {v.letters.map((l, i) => (
                    <span key={l.id ?? i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{l.ch}</span>
                  ))}
                </div>
              </div>
              <div className="gm-clock" style={{ position: 'relative', zIndex: 3, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}><div ref={v.clockRef} role="timer" aria-label={v.clockLabel} style={{ display: 'flex', alignItems: 'center', gap: '16px', boxSizing: 'border-box', height: '72px', padding: '0 26px', borderRadius: '36px', background: v.clockBg, color: '#ffffff', boxShadow: '0 14px 30px rgba(21, 21, 21, 0.24), 0 3px 8px rgba(21, 21, 21, 0.16)' }}>
                  <span className="gm-note" style={{ fontSize: '15px', fontWeight: 600 }}>{v.clockNote}</span>
                  <span aria-hidden="true" style={{ position: 'relative', width: '96px', height: '14px', borderRadius: '3px', background: 'rgba(255, 255, 255, 0.2)', transform: 'skewX(-12deg)', overflow: 'hidden' }}><span style={{ position: 'absolute', inset: 0, background: v.clockInk, transformOrigin: '0 50%', transform: `scaleX(${v.clockPart})`, transition: 'transform 1s linear' }} /></span>
                  <span aria-hidden="true" style={{ display: 'flex', fontSize: '34px', fontWeight: 600, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{v.clock}</span>
                </div></div>
            </section>
            <section className="gm-side" aria-label="Standings" style={{ boxSizing: 'border-box', padding: '32px 24px', borderLeft: '1px solid #e6e6e6', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>{v.rankTitle}</h2>
              <ol ref={v.rankRef} style={{ display: 'flex', flexDirection: 'column', gap: '14px', margin: 0, padding: 0, listStyle: 'none' }}>
                {v.ranks.map((p, i) => (
                  <li key={p.id ?? i} data-player={p.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', background: '#ffffff' }}>
                    <span style={{ flex: 'none', width: '16px', fontSize: '15px', fontWeight: 700, color: '#636363' }}>{p.place}</span>
                    <span style={{ flex: 'none', width: '72px', display: 'flex', justifyContent: 'center' }}><img src={p.src} alt="" draggable="false" style={{ boxSizing: 'border-box', display: 'block', width: p.pic, height: p.pic, border: `${p.edge} solid ${p.color}`, borderRadius: p.round, opacity: p.fade }} /></span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}><span style={{ fontSize: p.text, fontWeight: 700, lineHeight: 1.15, overflowWrap: 'anywhere' }}>{p.name}<span style={{ marginLeft: '6px', fontSize: '14px', fontWeight: 500, color: '#636363' }}>{p.you}</span></span><span aria-hidden="true" style={{ width: p.bar, height: '9px', borderRadius: '2px', background: p.color, transform: 'skewX(-12deg)', transition: 'width 0.5s' }} /></span>
                    <span data-score="true" aria-label={p.said} style={{ flex: 'none', fontSize: p.score, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{p.n}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 2, overflow: 'hidden', pointerEvents: 'none' }}>
            {v.pointers.map((c, i) => (
              <div key={c.id ?? i} data-cursor={c.id} ref={c.ref} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, opacity: 0 }}><div className="gm-badge" style={{ width: 0, height: 0 }}>
                  <div data-badge="true" style={{ position: 'absolute', left: 0, top: 0, width: 'max-content', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    {c.pic ? (
                      <img src={c.src} alt="" style={{ boxSizing: 'border-box', display: 'block', width: '46px', height: '46px', marginBottom: '-8px', border: `3px solid ${c.color}`, borderRadius: '12px' }} />
                    ) : null}<span style={{ position: 'relative', padding: '0 7px 1px', borderRadius: '8px', background: c.color, color: c.text, fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>{c.name}</span>
                  </div>
                  <div data-arrow="true" style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }}><svg width="32" height="32" viewBox="0 0 44 44" style={{ position: 'absolute', left: '-29px', top: '-3px', overflow: 'visible' }}><path d="M40 4 L4 14.5 L21 23 L27 41 Z" fill={c.color} stroke="#ffffff" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke" /></svg></div>
                </div></div>
            ))}
          </div>
        </main>
        {v.asking ? <Ask question="Leave this game? Your words stay, but you cannot come back to your place." stay="Keep playing" go="Leave game" onStay={v.stay} onGo={v.leave} /> : null}
      </div>
    );
  }
}
