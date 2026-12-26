import React from 'react';
import { gsap } from 'gsap';
import { AVATARS } from '../lib/avatars.js';
import { CREW } from '../lib/crew.js';
import { GameKit } from '../engines/game.js';
import Results from './Results.jsx';
import { SoundKit } from '../engines/sound.js';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import './Game.css';

// Sample progress, so the layout can be judged part-way through a game: who found each word so far, then who finds the next ones
const SO_FAR = ['me', 0, 'me', 1, 0, 'me', 2, 'me', 3, 1], NEXT = [0, 3, 0, 1, 2, 0], LOW = 30;
const HOW_MANY = { 10: 8, 12: 12, 15: 18 };
export default class Game extends React.Component {
  constructor(props) {
    super(props);
    for (const k of ['stage', 'grid', 'ink', 'letters', 'clock', 'rank', 'me']) this[k + 'Ref'] = (el) => { this[k + 'El'] = el; };
    this.quit = () => this.props.onLeave && this.props.onLeave();
    // Play again returns to the lobby, or starts this page over when it is open by itself
    this.again = () => this.props.onLeave ? this.props.onLeave() : this.setState(this.fresh(), () => this.open());
    this.state = { ...this.fresh() };
  }
  crew() { return CREW.slice(0, Math.min(7, parseInt(this.props.guests ?? 4, 10) || 0)); }
  fresh() {
    const [mode, theme, grid, time] = (this.props.settings || 'Race, Animals, 12 × 12, 5 minutes').split(', '), size = parseInt(grid, 10) || 12, total = (parseInt(time, 10) || 5) * 60, n = this.crew().length;
    this.board = GameKit ? GameKit.board(theme, size, HOW_MANY[size] || 12) : null;
    const found = {};
    if (this.board) SO_FAR.slice(0, Math.round(this.board.words.length * 0.56)).forEach((who, i) => { found[this.board.words[i].text] = who === 'me' ? 'me' : n ? CREW[who % n].id : 'me'; });
    return { mode, theme, size, total, left: this.props.timeLeft === 'last 30 seconds' ? LOW : Math.round(total * 0.62), found, over: false };
  }
  calm() { return !gsap || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  async componentDidMount() {
    if (this.gone || !GameKit) return;
    if (this.board) this.open(); else this.setState(this.fresh(), () => this.open());
  }
  componentWillUnmount() { this.gone = true; this.close(); }
  componentDidUpdate(prev) {
    if (prev && this.kit && ['guests', 'settings', 'timeLeft'].some((k) => prev[k] !== this.props[k])) { this.close(); this.setState(this.fresh(), () => this.open()); return; }
    this.slide();
    // The game ends when time runs out or every word is found; a short pause lets the last moment land
    if (this.kit && !this.ending && (!this.state.left || this.board.words.every((w) => this.state.found[w.text]))) { SoundKit.music(null); this.ending = setTimeout(() => { this.close(); if (!this.gone) this.setState({ over: true }); }, 1800); }
  }
  close() { clearTimeout(this.ending); this.ending = null; clearInterval(this.ticking); clearTimeout(this.next); if (this.floating) this.floating.kill(); if (this.kit) this.kit.destroy(); this.kit = null; }
  open() {
    if (this.gone || !this.stageEl) return;
    SoundKit.music('game');
    const b = this.board, red = () => this.props.red ?? '#d92818';
    this.kit = GameKit.mount({ stage: this.stageEl, grid: this.gridEl, ink: this.inkEl, me: this.meEl, board: b, color: red, claim: (stroke) => this.claim(stroke) });
    b.words.filter((w) => this.state.found[w.text]).forEach((w, i) => { const id = this.state.found[w.text]; this.kit.mark(w, id === 'me' ? red() : CREW.find((g) => g.id === id).color, 0.5 + i * 0.12); });
    this.crew().forEach((g) => this.kit.join(g.id, { cursor: this.stageEl.querySelector('[data-cursor="' + g.id + '"]'), color: g.color }));
    if (!this.calm()) {
      gsap.fromTo(this.lettersEl.children, { opacity: 0 }, { opacity: 1, duration: 0.4, stagger: { amount: 0.5, grid: [b.size, b.size], from: 'center' } });
      this.floating = gsap.timeline().fromTo(this.clockEl, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, delay: 0.3, ease: 'back.out(1.6)' }).to(this.clockEl, { y: -5, duration: 2.2, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    }
    this.ticking = setInterval(() => this.setState((s) => ({ left: Math.max(0, s.left - 1) })), 1000);
    this.turn = 0; this.queue(4500);
  }
  // Whoever finishes a word first gets it. A stand-in for claim_word() until the live server decides
  take(word, id) {
    if (this.state.found[word.text] || !this.state.left) return false;
    this.before(); this.setState((s) => ({ found: { ...s.found, [word.text]: id } }));
    SoundKit.play(id === 'me' ? 'found' : 'friend');
    return true;
  }
  // Your stroke counts when it covers a hidden word exactly, from either end
  claim({ r, c, dr, dc, len }) {
    const covers = (w, r, c, dr, dc) => w.r === r && w.c === c && w.dr === dr && w.dc === dc && w.text.length - 1 === len;
    const word = this.board.words.find((w) => covers(w, r, c, dr, dc) || covers(w, r + dr * len, c + dc * len, -dr, -dc));
    return !!word && this.take(word, 'me');
  }
  // Every few seconds a guest finds a word, so the grid, lists and standings can be seen changing.
  // By itself this page keeps two words hidden, so it stays open to look at; played from the lobby it runs to the end
  queue(wait) {
    this.next = setTimeout(() => {
      const crew = this.crew(), open = this.board.words.filter((w) => !this.state.found[w.text]);
      if (!this.kit || !crew.length || open.length < (this.props.onLeave ? 1 : 3) || !this.state.left) return;
      const who = crew[NEXT[this.turn++ % NEXT.length] % crew.length], word = open[0];
      this.kit.find(who.id, word, () => this.take(word, who.id));
      this.queue(7000);
    }, wait);
  }
  // Remember where each row was, then slide it from there once the order has changed
  before() { this.rows = new Map([...this.rankEl.children].map((el) => [el.dataset.player, { y: el.offsetTop, n: el.querySelector('[data-score]').textContent }])); }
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
    const s = this.state, red = this.props.red ?? '#d92818', host = this.props.host || 'Sam', mine = this.props.avatar || 'cap', coop = s.mode === 'Co-op', words = this.board ? this.board.words : [];
    // Nobody shares the host's picture: that guest takes the spare one
    const crew = this.crew(), src = (g) => AVATARS[g.avatar === mine ? 'cap' : g.avatar], count = (id) => Object.values(s.found).filter((v) => v === id).length;
    const all = [{ id: 'me', name: host, you: 'You', color: red, src: AVATARS[mine], n: count('me') }, ...crew.map((g) => ({ id: g.id, name: g.name, you: '', color: g.color, src: src(g), n: count(g.id) }))];
    const order = all.map((p, i) => ({ ...p, i })).sort((a, b) => b.n - a.n || a.i - b.i), top = Math.max(1, order[0].n);
    const SIZE = [[72, 5, 18, 23, 44], [60, 4, 15, 19, 34], [52, 4, 13, 17, 28], [44, 3, 12, 16, 22]];
    const yours = words.filter((w) => s.found[w.text] === 'me'), left = words.filter((w) => !s.found[w.text]), theirs = words.filter((w) => s.found[w.text] && s.found[w.text] !== 'me');
    const clock = Math.floor(s.left / 60) + ':' + String(s.left % 60).padStart(2, '0'), low = s.left <= LOW, out = {};
    for (const k of ['stage', 'grid', 'ink', 'letters', 'clock', 'rank']) out[k + 'Ref'] = this[k + 'Ref'];
    return { ...out, playing: !s.over, over: s.over, again: this.again, hostName: host, avatar: mine, rules: this.props.settings || 'Race, Animals, 12 × 12, 5 minutes', guestCount: String(crew.length), result: JSON.stringify(words.map((w) => [w.text, s.found[w.text] || null])),
      red, mode: s.mode, about: [s.theme, s.size + ' × ' + s.size].join(', '), size: s.size,
      title: yours.length ? 'You found ' + yours.length + (yours.length === 1 ? ' word' : ' words') : 'Find your first word',
      yours, left, leftTitle: left.length ? left.length + ' still hidden' : 'Every word is found',
      anyTheirs: theirs.length > 0, theirs: theirs.map((w) => { const g = CREW.find((c) => c.id === s.found[w.text]); return { text: w.text, by: g.name, color: g.color }; }),
      letters: this.board ? this.board.letters.map((ch) => ({ ch })) : [], gridLabel: s.size + ' by ' + s.size + ' letter grid with ' + words.length + ' hidden words',
      clock, clockLabel: clock + ' left', clockNote: !s.left ? 'Time is up' : low ? 'Hurry' : 'Time left', clockBg: low ? red : '#151515', clockInk: low ? '#ffffff' : red, clockPart: s.left / s.total,
      rankTitle: coop ? 'Team, ' + (words.length - left.length) + ' of ' + words.length + ' found' : 'Standings',
      ranks: order.map((p, i) => { const [pic, edge, round, text, score] = SIZE[Math.min(i, 3)]; return { ...p, place: 1 + order.findIndex((q) => q.n === p.n), pic: pic + 'px', edge: edge + 'px', round: round + 'px', text: text + 'px', score: score + 'px', bar: p.n / top * 100 + '%', said: p.n + (p.n === 1 ? ' word' : ' words') }; }),
      pointers: [{ id: 'me', ref: this.meRef, name: host, pic: false, color: red, text: '#ffffff' }, ...crew.map((g) => ({ id: g.id, ref: null, name: g.name, pic: true, src: src(g), color: g.color, text: '#151515' }))],
      inFlow: !!this.props.onLeave, alone: !this.props.onLeave, quit: this.quit
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-game">
      {v.playing ? (
        <main className="gm" ref={v.stageRef} style={{ position: 'relative', isolation: 'isolate', minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif', userSelect: 'none', WebkitUserSelect: 'none' }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', minHeight: '60px', boxSizing: 'border-box', padding: '8px 20px', borderBottom: '1px solid #e6e6e6' }}>
            <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '17px', fontWeight: 700 }}><Brand /><span style={{ color: '#6b6b6b', fontWeight: 500 }}>{v.mode}</span></p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <p className="gm-set" style={{ margin: 0, fontSize: '15px', fontWeight: 500, color: '#636363' }}>{v.about}</p>
              <div style={{ display: 'flex', gap: '8px' }}><SoundButton music /><SoundButton /></div>
              {v.inFlow ? (
                <button type="button" onClick={v.quit} style={{ minHeight: '44px', padding: '0 18px', border: '1px solid #cfcfcf', borderRadius: '22px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600 }}>Leave</button>
              ) : null}
              {v.alone ? (
                <a href="#/lobby" style={{ display: 'flex', alignItems: 'center', boxSizing: 'border-box', minHeight: '44px', padding: '0 18px', border: '1px solid #cfcfcf', borderRadius: '22px', color: '#151515', fontSize: '15px', fontWeight: 600, textDecoration: 'none' }}>Leave</a>
              ) : null}
            </div>
          </header>
          <div className="gm-cols" style={{ flex: 1, display: 'grid', gridTemplateColumns: '300px minmax(0, 1fr) 300px' }}>
            <section className="gm-side gm-words" aria-label="Your words" style={{ boxSizing: 'border-box', padding: '32px 24px', borderRight: '1px solid #e6e6e6', display: 'flex', flexDirection: 'column', gap: '28px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <h1 style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: '46px', lineHeight: 1.04, letterSpacing: '-0.02em', textWrap: 'balance' }}>{v.title}</h1>
                <ul style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', margin: 0, padding: 0, listStyle: 'none' }}>
                  {v.yours.map((w, i) => (
                    <li key={w.id ?? i} data-word={w.text} style={{ position: 'relative', padding: '5px 16px 6px', color: '#ffffff', fontSize: '19px', fontWeight: 700, letterSpacing: '0.06em' }}><span style={{ position: 'absolute', inset: 0, borderRadius: '3px', background: v.red, transform: 'skewX(-10deg) rotate(-0.6deg)' }} /><span style={{ position: 'relative' }}>{w.text}</span></li>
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
                      <li key={w.id ?? i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '16px', fontWeight: 600, letterSpacing: '0.04em' }}><span style={{ position: 'relative', padding: '0 4px' }}><span style={{ position: 'absolute', left: 0, right: 0, bottom: '1px', height: '9px', borderRadius: '2px', background: w.color, transform: 'skewX(-12deg)' }} /><span style={{ position: 'relative' }}>{w.text}</span></span><span style={{ fontSize: '14px', fontWeight: 500, letterSpacing: 0, color: '#636363' }}>{w.by}</span></li>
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
                    <span style={{ flex: 'none', width: '72px', display: 'flex', justifyContent: 'center' }}><img src={p.src} alt="" draggable="false" style={{ boxSizing: 'border-box', display: 'block', width: p.pic, height: p.pic, border: `${p.edge} solid ${p.color}`, borderRadius: p.round }} /></span>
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
      ) : null}
      {v.over ? (
        <Results host={v.hostName} avatar={v.avatar} settings={v.rules} guests={v.guestCount} result={v.result} onAgain={v.again} />
      ) : null}
    
      </div>
    );
  }
}
