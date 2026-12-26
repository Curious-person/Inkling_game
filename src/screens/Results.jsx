import React from 'react';
import { gsap } from 'gsap';
import { AVATARS } from '../lib/avatars.js';
import { CREW } from '../lib/crew.js';
import { ResultsKit } from '../engines/results.js';
import { SoundKit } from '../engines/sound.js';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import './Results.css';

const HOLD = 5; // seconds on the champion before the leaderboard
// Sample results for looking at this page by itself: who found each word, null for a word nobody found
const WORDS = ['TIGER', 'PANDA', 'HORSE', 'GIRAFFE', 'MONKEY', 'OTTER', 'CAMEL', 'RABBIT', 'ZEBRA', 'FALCON', 'KOALA', 'LIZARD'];
const SAMPLE = { you: ['me', 'me', 'me', 'me', 'me', 0, 0, 0, 1, 1, 2, null], 'a guest': [0, 0, 0, 0, 0, 'me', 'me', 'me', 1, 1, 2, null], 'a tie': ['me', 'me', 'me', 'me', 1, 0, 0, 0, 0, 1, 2, null], 'co-op team': ['me', 'me', 'me', 0, 0, 1, 1, 2, 3, 'me', 0, 1], 'co-op, time ran out': ['me', 'me', 'me', 0, 0, 1, 1, 2, 3, null, null, null] };
export default class Results extends React.Component {
  constructor(props) {
    super(props);
    for (const k of ['stage', 'champ', 'board', 'ink', 'wait']) this[k + 'Ref'] = (el) => { this[k + 'El'] = el; };
    this.skip = () => this.advance();
    this.again = () => this.props.onAgain && this.props.onAgain();
    this.state = { step: this.opening() };
  }
  // Co-op has no ranking: it ends on one screen, a win or a loss for the whole team
  coop() { return this.rules().startsWith('Co-op'); }
  rules() { return this.props.settings || ((this.props.winner || '').startsWith('co-op') ? 'Co-op' : 'Race') + ', Animals, 12 × 12, 5 minutes'; }
  opening() { if (this.coop()) return 'champ'; return this.props.show === 'leaderboard only' ? 'board' : 'champ'; }
  calm() { return !gsap || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  async componentDidMount() {
    if (!this.gone) { this.ready = true; this.play(); }
  }
  componentWillUnmount() { this.gone = true; this.halt(); }
  componentDidUpdate(prev) {
    if (prev && this.ready && ['winner', 'show', 'guests'].some((k) => prev[k] !== this.props[k])) { this.halt(); this.setState({ step: this.opening() }, () => this.play()); }
  }
  halt() { clearTimeout(this.timer); clearTimeout(this.burst); ['confetti', 'win', 'loss'].forEach(SoundKit.stop); if (this.ctx) this.ctx.revert(); this.ctx = null; if (this.party) this.party(); this.party = null; this.moving = false; }
  play() {
    if (this.gone) return;
    // The cheer or the sad horn comes first, then the music drifts back in
    SoundKit.music('menu', this.state.step === 'board' ? 0 : 3.6);
    if (this.state.step === 'board') { this.enterBoard(null); return; }
    const g = gsap, stay = this.coop() || this.props.show === 'champion only';
    const won = this.tally().won, sounds = won ? ['win'] : ['loss'];
    if (won && !this.calm()) sounds.push('confetti');
    // The same beat as the confetti, just as the badge lands
    this.burst = setTimeout(() => { if (this.gone) return; sounds.forEach(SoundKit.play); if (won && !this.calm()) this.throw(); }, 550);
    if (!stay) this.timer = setTimeout(() => this.advance(), HOLD * 1000);
    if (!g || !this.champEl) return;
    this.ctx = g.context(() => {
      if (!stay && this.waitEl) g.fromTo(this.waitEl, { scaleX: 0 }, { scaleX: 1, duration: HOLD, ease: 'none' });
      if (this.calm()) return;
      const q = g.utils.selector(this.champEl), tl = g.timeline();
      g.to(q('[data-rays]'), { rotation: 360, duration: 60, ease: 'none', repeat: -1 });
      tl.from(q('[data-badge]'), { scale: 0, rotation: -140, duration: 0.9, ease: 'back.out(1.5)', transformOrigin: '50% 50%' })
      .from(q('[data-rays]'), { scale: 0.3, opacity: 0, duration: 0.8, ease: 'power2.out' }, 0.25)
      .from(q('[data-champ]'), { scale: 0, duration: 0.6, ease: 'back.out(2)', stagger: 0.1 }, 0.5)
      .from(q('[data-in]'), { y: 26, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.09 }, 0.7)
      .from(q('[data-chip]'), { clipPath: 'inset(-10% 100% -10% -4%)', duration: 0.4, ease: 'power2.inOut', stagger: 0.09 }, 1);
      g.to(q('[data-badge]'), { y: -6, duration: 2, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1 });
    }, this.champEl);
  }
  throw() {
    if (!this.champEl) return;
    const s = this.stageEl.getBoundingClientRect(), b = this.champEl.querySelector('[data-badge]').getBoundingClientRect(), k = s.width / this.stageEl.offsetWidth || 1;
    this.party = ResultsKit.confetti(this.inkEl, { x: (b.left + b.width / 2 - s.left) / k, y: (b.top + b.height / 2 - s.top) / k }, [this.props.red ?? '#d92818', ...CREW.map((c) => c.color)]);
  }
  // The winner's picture travels from the badge to first place, so both screens read as one move
  advance() {
    if (this.moving || this.gone || this.state.step === 'board') return;
    this.moving = true; clearTimeout(this.timer);
    const g = gsap, from = new Map([...this.champEl.querySelectorAll('[data-champ]')].map((el) => [el.dataset.champ, el.getBoundingClientRect()]));
    const turn = () => { if (this.gone) return; if (this.ctx) this.ctx.kill(); this.ctx = null; this.setState({ step: 'board' }, () => { this.moving = false; this.enterBoard(from); }); };
    if (this.calm()) { turn(); return; }
    const q = g.utils.selector(this.champEl);
    g.timeline({ onComplete: turn }).to(q('[data-in]'), { y: -18, opacity: 0, duration: 0.28, ease: 'power2.in', stagger: { each: 0.03, from: 'end' }, overwrite: true }, 0)
    .to(q('[data-badge],[data-rays]'), { scale: 0.5, opacity: 0, duration: 0.4, ease: 'power2.in', transformOrigin: '50% 50%', overwrite: true }, 0.08);
  }
  enterBoard(from) {
    if (this.calm() || !this.boardEl) return;
    const g = gsap;
    this.ctx = g.context(() => {
      const q = g.utils.selector(this.boardEl);
      g.from(q('[data-wave]'), { yPercent: -100, duration: 0.9, ease: 'power3.out' });
      q('[data-pod]').forEach((li, i) => {
        const img = li.querySelector('[data-face]'), was = from && from.get(li.dataset.pod);
        if (was) {
          const now = img.getBoundingClientRect(), k = now.width / img.offsetWidth || 1;
          g.from(img, { x: (was.left + was.width / 2 - now.left - now.width / 2) / k, y: (was.top + was.height / 2 - now.top - now.height / 2) / k, scale: was.width / now.width, duration: 0.9, ease: 'power3.inOut' });
          g.from(li.querySelectorAll('[data-name],[data-face] + span'), { opacity: 0, y: 10, duration: 0.4, delay: 0.8 });
        } else g.from(li, { y: 60, opacity: 0, duration: 0.6, delay: 0.45 + i * 0.08, ease: 'back.out(1.6)' });
      });
      g.from(q('[data-party]'), { scale: 0.4, opacity: 0, duration: 0.6, delay: 0.85, ease: 'back.out(2)', transformOrigin: '50% 60%' });
      g.from(q('[data-rise]'), { y: 28, opacity: 0, duration: 0.5, delay: 0.55, stagger: 0.07, ease: 'power3.out' });
    }, this.boardEl);
  }
  tally() {
    const n = Math.min(7, parseInt(this.props.guests ?? 4, 10) || 0), crew = CREW.slice(0, n), coop = this.coop();
    // A finished game passes [word, finder] pairs; by itself the page uses the sample
    const pairs = this.props.result ? JSON.parse(this.props.result) : (SAMPLE[this.props.winner] || SAMPLE.you).map((w, i) => [WORDS[i], w === null ? null : w === 'me' ? 'me' : coop && w !== null && n ? crew[w % n].id : crew[w] ? crew[w].id : null]);
    const of = (id) => pairs.filter((p) => p[1] === id).map((p) => p[0]);
    const all = [{ id: 'me', name: this.props.host || 'Sam', avatar: this.props.avatar || 'cap', color: this.props.red ?? '#d92818' }, ...crew].map((p, i) => ({ ...p, i, found: of(p.id) })).sort((a, b) => b.found.length - a.found.length || a.i - b.i);
    all.forEach((p) => { p.place = 1 + all.findIndex((o) => o.found.length === p.found.length); });
    const missed = of(null), champs = coop ? [...all].sort((a, b) => a.i - b.i) : all.filter((p) => p.place === 1 && p.found.length);
    return { pairs, all, champs, missed, coop, won: coop ? !missed.length : champs.some((p) => p.id === 'me') };
  }
  renderVals() {
    const s = this.state, t = this.tally(), mine = this.props.avatar || 'cap', src = (p) => AVATARS[p.id !== 'me' && p.avatar === mine ? 'cap' : p.avatar], words = (n) => n + (n === 1 ? ' word' : ' words');
    const names = t.champs.map((p) => p.id === 'me' ? 'You' : p.name), list = names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names.join(' and ');
    const lead = t.champs[0] || t.all[0], lost = t.coop && !t.won, color = lost ? '#8a8a8a' : t.coop ? (this.props.red ?? '#d92818') : lead.color, mix = (a, to) => 'color-mix(in srgb, ' + color + ' ' + a + '%, ' + to + ')', got = t.champs.flatMap((p) => p.found.map((text) => ({ text, color: p.color, ink: p.id === 'me' ? '#ffffff' : '#151515' })));
    const total = t.pairs.length, top = lead.found.length, next = t.all.find((p) => p.place > 1), longest = got.reduce((a, w) => w.text.length > a.length ? w.text : a, '');
    const gap = next ? top - next.found.length : 0, who = (p) => p.id === 'me' ? 'you' : p.name;
    const facts = [{ big: longest || 'None', small: 'Longest word' }, lost ? { big: words(t.missed.length) + ' left', small: t.missed.length < 4 ? t.missed.join(', ') : t.missed.slice(0, 3).join(', ') + ' and ' + (t.missed.length - 3) + ' more' } : t.coop ? { big: t.all.length + ' players', small: 'One team' } : t.champs.length > 1 ? { big: words(top) + ' each', small: 'Shared first place' } : { big: words(gap) + ' ahead', small: next ? 'Of ' + who(next) : 'Of everyone' }];
    const three = t.all.slice(0, 3), seat = (p) => ({ id: p.id, name: p.id === 'me' ? p.name + ' (you)' : p.name, src: src(p), color: p.color, place: p.place, said: words(p.found.length), list: p.found.join(', ') });
    const out = {}, many = t.champs.length;
    for (const k of ['stage', 'champ', 'board', 'ink', 'wait']) out[k + 'Ref'] = this[k + 'Ref'];
    return { ...out, first: s.step === 'champ', second: s.step === 'board', skip: this.skip, again: this.again, inFlow: !!this.props.onAgain, alone: !this.props.onAgain,
      about: this.rules().split(', ').slice(0, 3).join(', '), soft: s.step === 'board' ? '#4a4a4a' : '#636363',
      title: t.coop ? (lost ? 'Time ran out' : 'Your team won') : many ? list + ' won' : 'Nobody scored',
      score: t.coop ? total - t.missed.length : top, scoreOf: (t.coop ? 'of ' + total + ' words found together' + (lost && t.missed.length < 4 ? '. So close!' : '') : 'of ' + total + ' words found' + (many > 1 ? ' each' : '')),
      champs: t.champs.map((p) => ({ id: p.id, src: src(p), color: p.color, size: many > 4 ? 0.26 : many > 2 ? 0.34 : 0.44, tuck: many > 1 ? '-3px' : '0' })), words: got, facts,
      solo: !t.coop, team: t.coop, rays: lost ? 'hidden' : 'visible',
      // In co-op the badge shows a check for a win and a clock for time running out
      teamWon: t.coop && t.won, teamLost: lost,
      ray: mix(26, 'transparent'), rim: color, deep: mix(72, '#151515'), face: mix(88, '#151515'), tint: mix(t.won ? 30 : 42, '#ffffff'),
      podium: [three[2], three[0], three[1]].filter(Boolean).map((p) => ({ ...seat(p), size: p === three[0] ? 1 : 0.74, lift: p === three[0] ? '30px' : '0', party: p === three[0] && t.won })),
      rest: t.all.slice(3).map(seat), anyMissed: t.missed.length > 0, missed: t.missed.join(', ')
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-results">
      <main className="rs" ref={v.stageRef} style={{ position: 'relative', isolation: 'isolate', minHeight: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif' }}>
        <header style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', minHeight: '60px', boxSizing: 'border-box', padding: '8px 20px' }}>
          <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '17px', fontWeight: 700 }}><Brand /><span style={{ color: v.soft, fontWeight: 500 }}>Results</span></p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <p className="rs-set" style={{ margin: 0, fontSize: '15px', fontWeight: 500, color: v.soft }}>{v.about}</p>
            <div style={{ display: 'flex', gap: '8px' }}><SoundButton music /><SoundButton /></div>
          </div>
        </header>
        {v.first ? (
          <section ref={v.champRef} aria-label="Champion" style={{ flex: 1, boxSizing: 'border-box', padding: '0 20px 28px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div style={{ position: 'relative', width: 'var(--b)', height: 'var(--b)', marginBottom: 'calc(var(--b) * 0.14)' }}>
              <div data-rays="true" style={{ visibility: v.rays, position: 'absolute', inset: '-75%', borderRadius: '50%', background: `repeating-conic-gradient(from 0deg, ${v.ray} 0deg 9deg, transparent 20deg 34deg, ${v.ray} 45deg)`, WebkitMaskImage: 'radial-gradient(circle, #000000 18%, transparent 66%)', maskImage: 'radial-gradient(circle, #000000 18%, transparent 66%)' }} />
              <svg data-badge="true" viewBox="0 0 200 200" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
                <path d="M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z" fill={v.rim} stroke={v.rim} strokeWidth="22" strokeLinejoin="round" />
                <path d="M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z" fill={v.deep} stroke={v.deep} strokeWidth="10" strokeLinejoin="round" transform="translate(100 100) scale(0.86) translate(-100 -100)" />
                <path d="M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z" fill={v.face} stroke={v.face} strokeWidth="10" strokeLinejoin="round" transform="translate(100 104) scale(0.8) translate(-100 -100)" />
                <g data-one="true">
                  <path d="M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z" fill="#ffffff" stroke="#ffffff" strokeWidth="30" strokeLinejoin="round" transform="translate(100 82) scale(0.31) translate(-100 -100)" />
                  {v.solo ? (
                    <text x="100" y="98" textAnchor="middle" fill="#151515" style={{ fontFamily: 'Manrope, sans-serif', fontSize: '46px', fontWeight: 800 }}>1</text>
                  ) : null}
                  {v.teamWon ? (
                    <path d="M84 83 L96 95 L118 70" fill="none" stroke="#151515" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
                  ) : null}
                  {v.teamLost ? (
                    <path d="M100 62 a20 20 0 1 0 0.1 0 Z M100 71 V83 L108 88" fill="none" stroke="#151515" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
                  ) : null}
                </g>
              </svg>
              <div style={{ position: 'absolute', left: '50%', bottom: 'calc(var(--b) * -0.12)', transform: 'translateX(-50%)', display: 'flex' }}>
                {v.champs.map((c, i) => (
                  <img key={c.id ?? i} data-champ={c.id} src={c.src} alt="" style={{ boxSizing: 'border-box', display: 'block', width: `calc(var(--b) * ${c.size})`, height: `calc(var(--b) * ${c.size})`, margin: `0 ${c.tuck}`, border: '5px solid #ffffff', borderRadius: '50%', boxShadow: `0 0 0 4px ${c.color}` }} />
                ))}
              </div>
            </div>
            <h1 data-in="true" aria-live="polite" style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: 'clamp(50px, 9.5vh, 92px)', lineHeight: 1.05, letterSpacing: '-0.02em', textWrap: 'balance' }}>{v.title}</h1>
            <p data-in="true" style={{ margin: '6px 0 0', fontSize: '18px', fontWeight: 500, color: '#636363' }}><strong style={{ color: '#151515', fontWeight: 800 }}>{v.score}</strong> {v.scoreOf}</p>
            <ul data-in="true" aria-label="Words found" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px 10px', maxWidth: '620px', margin: '20px 0 0', padding: 0, listStyle: 'none' }}>
              {v.words.map((w, i) => (
                <li key={w.id ?? i} data-chip="true" style={{ position: 'relative', padding: '5px 15px 6px', color: w.ink, fontSize: '18px', fontWeight: 700, letterSpacing: '0.06em' }}><span style={{ position: 'absolute', inset: 0, borderRadius: '3px', background: w.color, transform: 'skewX(-10deg) rotate(-0.6deg)' }} /><span style={{ position: 'relative' }}>{w.text}</span></li>
              ))}
            </ul>
            <div data-in="true" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', width: 'min(440px, 100%)', marginTop: '22px', textAlign: 'left' }}>
              {v.facts.map((f, i) => (
                <div key={f.id ?? i} style={{ boxSizing: 'border-box', padding: '14px 18px 15px', border: '1px solid #e6e6e6', borderRadius: '16px', background: '#ffffff' }}><p style={{ margin: 0, fontSize: '19px', fontWeight: 700 }}>{f.big}</p><p style={{ margin: '2px 0 0', fontSize: '15px', fontWeight: 500, color: '#636363' }}>{f.small}</p></div>
              ))}
            </div>
            {v.solo ? (
              <button data-in="true" type="button" onClick={v.skip} style={{ position: 'relative', overflow: 'hidden', marginTop: '22px', minHeight: '48px', padding: '0 24px', border: '1px solid #cfcfcf', borderRadius: '24px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '16px', fontWeight: 600 }}><span ref={v.waitRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, background: '#ececec', transform: 'scaleX(0)', transformOrigin: '0 50%' }} /><span style={{ position: 'relative' }}>See the leaderboard</span></button>
            ) : null}
            {v.team ? (
              <div data-in="true" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '22px' }}>
                <a href="#/" style={{ display: 'flex', alignItems: 'center', boxSizing: 'border-box', minHeight: '56px', padding: '0 26px', border: '1px solid #cfcfcf', borderRadius: '28px', background: '#ffffff', color: '#151515', fontSize: '17px', fontWeight: 600, textDecoration: 'none' }}>Leave</a>
                {v.inFlow ? (
                  <button type="button" onClick={v.again} style={{ minHeight: '56px', padding: '0 30px', border: 0, borderRadius: '28px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '17px', fontWeight: 700 }}>Play again</button>
                ) : null}
                {v.alone ? (
                  <a href="#/lobby" style={{ display: 'flex', alignItems: 'center', minHeight: '56px', padding: '0 30px', borderRadius: '28px', background: '#151515', color: '#ffffff', fontSize: '17px', fontWeight: 700, textDecoration: 'none' }}>Play again</a>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
        {v.second ? (
          <section ref={v.boardRef} aria-label="Leaderboard" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ position: 'relative', width: '100%', marginTop: '-60px', paddingTop: '60px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <svg data-wave="true" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 'calc(100% + 60px)' }}><path d="M0 0 H1000 V366 C880 336 800 350 690 354 C540 360 470 398 330 396 C190 394 130 338 0 354 Z" fill={v.tint} /></svg>
              <h1 data-rise="true" style={{ position: 'relative', margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: 'clamp(40px, 6.4vh, 60px)', lineHeight: 1.1, letterSpacing: '-0.02em' }}>Leaderboard</h1>
              <ol className="rs-pod" style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '34px', margin: 0, padding: '26px 16px 26px', listStyle: 'none' }}>
                {v.podium.map((p, i) => (
                  <li key={p.id ?? i} data-pod={p.id} style={{ width: 'calc(var(--p) * 1.05)', paddingBottom: p.lift, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                    <span style={{ position: 'relative', display: 'block', width: `calc(var(--p) * ${p.size})`, height: `calc(var(--p) * ${p.size})` }}>
                      {p.party ? (
                        <svg data-party="true" viewBox="0 0 200 200" aria-hidden="true" style={{ position: 'absolute', inset: '-28%', width: '156%', height: '156%' }}><g><rect x="24" y="52" width="18" height="7" fill="#46c2ff" transform="rotate(-30 33 55)" /><rect x="52" y="22" width="18" height="7" fill="#3df06a" transform="rotate(35 61 25)" /><rect x="92" y="6" width="18" height="7" fill="#ffa02e" transform="rotate(-12 101 9)" /><rect x="132" y="18" width="18" height="7" fill="#ff7ad1" transform="rotate(48 141 21)" /><rect x="162" y="48" width="18" height="7" fill="#ffe600" transform="rotate(-40 171 51)" /><rect x="8" y="88" width="14" height="6" fill="#bd93ff" transform="rotate(60 15 91)" /><rect x="180" y="86" width="14" height="6" fill="#35e3cf" transform="rotate(20 187 89)" /></g></svg>
                      ) : null}
                      <img data-face="true" src={p.src} alt="" style={{ position: 'relative', boxSizing: 'border-box', display: 'block', width: '100%', height: '100%', border: '5px solid #ffffff', borderRadius: '50%', boxShadow: `0 0 0 4px ${p.color}` }} />
                      <span style={{ position: 'absolute', left: '50%', bottom: '-13px', marginLeft: '-16px', width: '32px', height: '32px', boxSizing: 'border-box', border: '3px solid #ffffff', borderRadius: '50%', background: '#151515', color: '#ffffff', fontSize: '15px', fontWeight: 800, lineHeight: '26px' }}>{p.place}</span>
                    </span>
                    <span data-name="true" style={{ marginTop: '20px', fontSize: '18px', fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{p.name}</span>
                    <span data-name="true" style={{ fontSize: '16px', fontWeight: 500 }}>{p.said}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div style={{ position: 'relative', boxSizing: 'border-box', width: 'min(680px, 100%)', padding: '76px 20px 32px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {v.rest.map((p, i) => (
                <div key={p.id ?? i} data-rise="true" style={{ display: 'flex', alignItems: 'center', gap: '14px', boxSizing: 'border-box', minHeight: '68px', padding: '8px 20px 8px 16px', borderRadius: '34px', background: '#f5f5f5' }}>
                  <span style={{ flex: 'none', width: '18px', textAlign: 'center', fontSize: '15px', fontWeight: 700, color: '#595959' }}>{p.place}</span>
                  <img src={p.src} alt="" style={{ flex: 'none', boxSizing: 'border-box', width: '50px', height: '50px', border: `3px solid ${p.color}`, borderRadius: '50%' }} />
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: '17px', fontWeight: 700, overflowWrap: 'anywhere' }}>{p.name}</span><span style={{ fontSize: '15px', fontWeight: 500, color: '#595959' }}>{p.said}</span></span>
                  <span className="rs-words" style={{ fontSize: '15px', fontWeight: 600, letterSpacing: '0.04em', color: '#595959' }}>{p.list}</span>
                </div>
              ))}
              {v.anyMissed ? (
                <p data-rise="true" style={{ margin: '8px 0 0', fontSize: '16px', lineHeight: 1.5, fontWeight: 500, color: '#636363', textAlign: 'center' }}>Nobody found <strong style={{ color: '#151515', fontWeight: 700, letterSpacing: '0.04em' }}>{v.missed}</strong></p>
              ) : null}
              <div data-rise="true" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '16px' }}>
                <a href="#/" style={{ display: 'flex', alignItems: 'center', boxSizing: 'border-box', minHeight: '56px', padding: '0 26px', border: '1px solid #cfcfcf', borderRadius: '28px', background: '#ffffff', color: '#151515', fontSize: '17px', fontWeight: 600, textDecoration: 'none' }}>Leave</a>
                {v.inFlow ? (
                  <button type="button" onClick={v.again} style={{ minHeight: '56px', padding: '0 30px', border: 0, borderRadius: '28px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '17px', fontWeight: 700 }}>Play again</button>
                ) : null}
                {v.alone ? (
                  <a href="#/lobby" style={{ display: 'flex', alignItems: 'center', minHeight: '56px', padding: '0 30px', borderRadius: '28px', background: '#151515', color: '#ffffff', fontSize: '17px', fontWeight: 700, textDecoration: 'none' }}>Play again</a>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
        <canvas ref={v.inkRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 3, width: '100%', height: '100%', pointerEvents: 'none' }} />
      </main>
    
      </div>
    );
  }
}
