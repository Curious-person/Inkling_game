import React from 'react';
import { gsap } from 'gsap';
import { AVATARS } from '../lib/avatars.js';
import { CREW } from '../lib/crew.js';
import { LobbyKit } from '../engines/lobby.js';
import Game from './Game.jsx';
import { SoundKit } from '../engines/sound.js';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import './Lobby.css';

const ARRIVALS = [3500, 8000, 14000, 21000], MINUTE = 60000;
export default class Lobby extends React.Component {
  constructor(props) {
    super(props);
    this.state = { here: this.fixed() ?? 0, minute: false, asking: false, copied: '', starting: false, big: '3', over: false };
    for (const k of ['stage', 'radar', 'sweep', 'ink', 'title', 'link', 'go', 'cancel', 'keep', 'big', 'me']) this[k + 'Ref'] = (el) => { this[k + 'El'] = el; };
    this.timers = [];
    this.ask = () => { this.focusKeep = true; this.setState({ asking: true }); };
    this.keep = () => this.setState({ asking: false });
    this.quit = () => this.props.onCancel && this.props.onCancel();
    this.copy = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText('https://' + this.address()); ok = true; } catch { this.linkEl.focus(); this.linkEl.select(); try { ok = document.execCommand('copy'); } catch {} }
      this.setState({ copied: ok ? 'yes' : 'no' });
      clearTimeout(this.copying); this.copying = setTimeout(() => this.setState({ copied: '' }), 2600);
    };
    this.go = () => { SoundKit.music(null); this.setState({ starting: true, big: '3', over: false }, () => this.count(3)); };
    this.again = () => { SoundKit.music('menu'); clearTimeout(this.counting); this.setState({ starting: false, over: false }, () => this.start()); };
  }
  address() { return 'inkling.example/k7tqmz'; }
  fixed() { const n = parseInt(this.props.guests, 10); return Number.isNaN(n) ? null : n; }
  count(n) {
    if (this.gone || !this.state.starting) return;
    SoundKit.play(n ? 'count-' + n : 'go');
    if (!n) { this.stop(); this.setState((s) => ({ over: true, playing: s.here })); return; }
    this.setState({ big: String(n) }, () => { if (this.bigEl && !this.calm()) gsap.fromTo(this.bigEl, { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(1.8)', overwrite: true }); });
    this.counting = setTimeout(() => this.count(n - 1), 900);
  }
  calm() { return !gsap || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  async componentDidMount() {
    SoundKit.music('menu'); SoundKit.prepare('game');
    if (this.fixed() === null) ARRIVALS.forEach((t, i) => this.timers.push(setTimeout(() => this.setState((s) => ({ here: this.fixed() ?? Math.max(s.here, i + 1) })), t)));
    this.timers.push(setTimeout(() => this.setState({ minute: true }), MINUTE));
    this.start();
  }
  // The radar runs only while the lobby is on screen, so it stops for the game and starts again after it
  stop() { if (this.kit) this.kit.destroy(); this.kit = null; this.was = null; }
  start() {
    if (this.gone || this.kit || !LobbyKit || !this.stageEl) return;
    this.kit = LobbyKit.mount({ stage: this.stageEl, radar: this.radarEl, sweep: this.sweepEl, ink: this.inkEl, me: this.meEl, color: () => this.props.red ?? '#d92818' });
    this.sync();
  }
  componentWillUnmount() { this.gone = true; this.timers.forEach(clearTimeout); clearTimeout(this.copying); clearTimeout(this.counting); this.stop(); }
  componentDidUpdate(prev) {
    if (prev && prev.guests !== this.props.guests && this.fixed() !== null && this.fixed() !== this.state.here) { this.setState({ here: this.fixed() }); return; }
    this.sync();
    if (this.focusKeep && this.keepEl) { this.focusKeep = false; this.keepEl.focus(); }
  }
  sync() {
    if (!this.kit) return;
    const now = CREW.slice(0, this.state.here).map((g) => g.id);
    (this.was || []).filter((id) => !now.includes(id)).forEach((id) => this.kit.leave(id));
    now.filter((id) => !(this.was || []).includes(id)).forEach((id) => this.kit.join(id, { cursor: this.stageEl.querySelector('[data-cursor="' + id + '"]'), color: CREW.find((g) => g.id === id).color }));
    if (this.was && this.was.length !== now.length && !this.calm()) gsap.fromTo(this.titleEl, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'power2.out', overwrite: true });
    this.was = now;
    // Buttons arrive with a small spring the first time each one is shown
    for (const k of ['goEl', 'cancelEl']) { const el = this[k]; if (el && el !== this['seen' + k] && !this.calm()) gsap.fromTo(el, { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)', clearProps: 'transform,opacity' }); this['seen' + k] = el; }
  }
  renderVals() {
    const s = this.state, face = (a) => AVATARS[a], red = this.props.red ?? '#d92818', host = this.props.host || 'Sam', mine = this.props.avatar || 'cap', src = face(mine);
    // Nobody shares the host's picture: that guest takes the spare one
    const here = CREW.slice(0, s.here), n = here.length, minute = s.minute || !!this.props.afterOneMinute;
    const tint = (a) => 'color-mix(in srgb, ' + red + ' ' + a + '%, #ffffff)';
    const out = {};
    for (const k of ['stage', 'radar', 'sweep', 'ink', 'title', 'link', 'go', 'cancel', 'keep', 'big']) out[k + 'Ref'] = this[k + 'Ref'];
    return { ...out,
      link: this.address(), copy: this.copy, copyText: s.copied === 'yes' ? 'Copied' : 'Copy',
      linkNote: s.copied === 'no' ? 'The link is selected. Press Ctrl+C or Cmd+C to copy it.' : 'Up to 7 friends can join. They only need a nickname.',
      settings: this.props.settings || 'Race, Animals, 12 × 12, 5 minutes',
      title: n === 0 ? 'Waiting for friends' : n === 1 ? here[0].name + ' is here' : n + ' friends are here',
      redFaint: tint(5), redSoft: tint(28), redDeep: tint(62),
      radarLabel: 'Radar with ' + host + ' in the center' + (n ? ' and ' + here.map((g) => g.name).join(', ') + ' around them' : ''),
      host, hostSrc: src, count: (n + 1) + ' of 8 players',
      players: [{ name: host, color: red, role: 'Host' }, ...here.map((g) => ({ name: g.name, color: g.color, role: '' }))],
      pointers: [{ id: 'me', ref: this.meRef, name: host, pic: false, color: red, text: '#ffffff' }, ...here.map((g) => ({ id: g.id, ref: null, name: g.name, pic: true, src: face(g.avatar === mine ? 'cap' : g.avatar), color: g.color, text: '#151515' }))],
      canGo: n > 0, canCancel: minute, buttons: !s.asking && (n > 0 || minute), asking: s.asking, others: n ? ' and your friends will leave the lobby' : '',
      inFlow: !!this.props.onCancel, alone: !this.props.onCancel,
      ask: this.ask, keep: this.keep, quit: this.quit, go: this.go, again: this.again, starting: s.starting, big: s.big, waiting: !s.over, playing: s.over, avatar: mine, guestCount: String(s.playing ?? n) /* fixed once the game starts, so a late arrival does not restart it */
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-lobby">
      {v.waiting ? (
        <main className="lobby" ref={v.stageRef} style={{ position: 'relative', isolation: 'isolate', minHeight: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif', userSelect: 'none', WebkitUserSelect: 'none' }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', minHeight: '60px', boxSizing: 'border-box', padding: '8px 40px 8px 20px', borderBottom: '1px solid #e6e6e6' }}>
            <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '17px', fontWeight: 700 }}><Brand /><span style={{ color: '#6b6b6b', fontWeight: 500 }}>Lobby</span></p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <p className="lobby-set" style={{ margin: 0, fontSize: '15px', fontWeight: 500, color: '#636363' }}>{v.settings}</p>
              <div style={{ display: 'flex', gap: '8px' }}><SoundButton music /><SoundButton /></div>
            </div>
          </header>
          <div className="lobby-grid" style={{ flex: 1, boxSizing: 'border-box', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gridTemplateRows: '1fr auto', gap: '24px 32px', padding: '36px 40px' }}>
            <section style={{ position: 'relative', zIndex: 2, gridColumn: 1, gridRow: 1, maxWidth: '320px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <h1 ref={v.titleRef} aria-live="polite" style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: 'clamp(44px, 4.6vw, 64px)', lineHeight: 1.02, letterSpacing: '-0.02em', textWrap: 'balance' }}>{v.title}</h1>
              <div data-ui="true" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label htmlFor="invite" style={{ fontSize: '15px', fontWeight: 700 }}>Share this link</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input ref={v.linkRef} id="invite" type="text" readOnly value={v.link} style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', height: '48px', padding: '0 14px', border: '1px solid #cfcfcf', borderRadius: '12px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 500 }} />
                  <button type="button" onClick={v.copy} style={{ flex: 'none', minWidth: '84px', height: '48px', padding: '0 16px', border: 0, borderRadius: '12px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '15px', fontWeight: 700 }}>{v.copyText}</button>
                </div>
                <p aria-live="polite" style={{ margin: 0, minHeight: '20px', fontSize: '14px', lineHeight: 1.45, color: '#636363' }}>{v.linkNote}</p>
              </div>
            </section>
            <div className="lobby-dish" style={{ gridColumn: 2, gridRow: '1 / span 2', alignSelf: 'center', width: 'min(88vw, calc(100vh - 140px), 740px)', minWidth: '300px' }}>
              <div ref={v.radarRef} role="img" aria-label={v.radarLabel} style={{ position: 'relative', width: '100%', aspectRatio: 1, touchAction: 'none' }}>
                <div ref={v.sweepRef} style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: `conic-gradient(from 0deg, ${v.redFaint} 0deg, ${v.redSoft} 200deg, ${v.redDeep} 360deg)` }} />
                <div style={{ position: 'absolute', inset: '17%', border: '1px solid rgba(255, 255, 255, 0.85)', borderRadius: '50%' }} />
                <div style={{ position: 'absolute', inset: 0, border: `1px solid ${v.redSoft}`, borderRadius: '50%', boxSizing: 'border-box' }} />
                <div className="lobby-host" style={{ position: 'absolute', zIndex: 2, left: '50%', top: '50%', width: '180px', transformOrigin: '50% 66px', margin: '-66px 0 0 -90px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <img src={v.hostSrc} alt="" draggable="false" style={{ boxSizing: 'border-box', display: 'block', width: '132px', height: '132px', border: '6px solid #ffffff', borderRadius: '50%' }} />
                  <span style={{ fontSize: '18px', fontWeight: 700, textAlign: 'center' }}>{v.host}</span>
                </div>
              </div>
            </div>
            <section className="lobby-crew" aria-label="Players" style={{ position: 'relative', zIndex: 2, gridColumn: 3, gridRow: 1, justifySelf: 'end', width: '220px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>{v.count}</h2>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: 0, padding: 0, listStyle: 'none' }}>
                {v.players.map((p, i) => (
                  <li key={p.id ?? i} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '16px', fontWeight: 600 }}><span style={{ width: '34px', height: '14px', borderRadius: '3px', background: p.color, transform: 'skewX(-12deg)' }} /><span style={{ flex: 1 }}>{p.name}</span><span style={{ fontSize: '14px', fontWeight: 500, color: '#636363' }}>{p.role}</span></li>
                ))}
              </ul>
            </section>
            <p className="lobby-tip" style={{ position: 'relative', zIndex: 2, gridColumn: 1, gridRow: 2, alignSelf: 'end', margin: 0, maxWidth: '270px', fontSize: '16px', lineHeight: 1.5, fontWeight: 500 }}>Try your highlighter: drag anywhere. Ink fades after 5 seconds.</p>
            <div className="lobby-go" style={{ position: 'relative', zIndex: 2, gridColumn: 3, gridRow: 2, justifySelf: 'end', alignSelf: 'end', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '12px' }}>
              {v.asking ? (
                <div data-ui="true" role="alertdialog" aria-labelledby="cancel-q" style={{ boxSizing: 'border-box', width: 'min(320px, 100%)', display: 'flex', flexDirection: 'column', gap: '14px', padding: '20px', border: '1px solid #151515', borderRadius: '16px', background: '#ffffff' }}>
                  <p id="cancel-q" style={{ margin: 0, fontSize: '16px', lineHeight: 1.45, fontWeight: 600 }}>Cancel this game? The link will stop working{v.others}.</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button ref={v.keepRef} type="button" onClick={v.keep} style={{ flex: 1, minHeight: '48px', padding: '0 14px', border: 0, borderRadius: '24px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '15px', fontWeight: 700, whiteSpace: 'nowrap' }}>Keep waiting</button>
                    {v.inFlow ? (
                      <button type="button" onClick={v.quit} style={{ flex: 1, minHeight: '48px', padding: '0 14px', border: '1px solid #cfcfcf', borderRadius: '24px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, whiteSpace: 'nowrap' }}>Cancel game</button>
                    ) : null}
                    {v.alone ? (
                      <a href="#/setup" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', minHeight: '48px', padding: '0 14px', border: '1px solid #cfcfcf', borderRadius: '24px', color: '#151515', fontSize: '15px', fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' }}>Cancel game</a>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {v.buttons ? (
                <div data-ui="true" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '10px' }}>
                  {v.canCancel ? (
                    <button ref={v.cancelRef} type="button" onClick={v.ask} style={{ minHeight: '56px', padding: '0 24px', border: '1px solid #cfcfcf', borderRadius: '28px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '17px', fontWeight: 600 }}>Cancel</button>
                  ) : null}
                  {v.canGo ? (
                    <button ref={v.goRef} type="button" onClick={v.go} style={{ minHeight: '56px', padding: '0 28px', border: 0, borderRadius: '28px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '17px', fontWeight: 700, whiteSpace: 'nowrap' }}>Continue to game</button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <canvas ref={v.inkRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 1, pointerEvents: 'none' }} />
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 2, overflow: 'hidden', pointerEvents: 'none' }}>
            {v.pointers.map((c, i) => (
              <div key={c.id ?? i} data-cursor={c.id} ref={c.ref} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, opacity: 0 }}><div className="lobby-badge" style={{ width: 0, height: 0 }}>
                  <div data-badge="true" style={{ position: 'absolute', left: 0, top: 0, width: 'max-content', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    {c.pic ? (
                      <><span data-ripple="true" style={{ position: 'absolute', left: '50%', top: 0, width: '62px', height: '62px', marginLeft: '-31px', borderRadius: '14px', background: c.color, opacity: 0 }} /><img src={c.src} alt="" style={{ position: 'relative', boxSizing: 'border-box', display: 'block', width: '62px', height: '62px', marginBottom: '-8px', border: `4px solid ${c.color}`, borderRadius: '14px' }} /></>
                    ) : null}<span style={{ position: 'relative', padding: '1px 9px 2px', borderRadius: '9px', background: c.color, color: c.text, fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap' }}>{c.name}</span>
                  </div>
                  <div data-arrow="true" style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }}><svg width="44" height="44" viewBox="0 0 44 44" style={{ position: 'absolute', left: '-40px', top: '-4px', overflow: 'visible' }}><path d="M40 4 L4 14.5 L21 23 L27 41 Z" fill={c.color} stroke="#ffffff" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke" /></svg></div>
                </div></div>
            ))}
          </div>
          {v.starting ? (
            <div data-ui="true" role="status" style={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '18px', padding: '24px', background: '#ffffff', textAlign: 'center' }}>
              <p ref={v.bigRef} style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: 'clamp(120px, 30vw, 380px)', lineHeight: 1 }}>{v.big}</p>
            </div>
          ) : null}
        </main>
      ) : null}
      {v.playing ? (
        <Game host={v.host} avatar={v.avatar} settings={v.settings} guests={v.guestCount} onLeave={v.again} />
      ) : null}
    
      </div>
    );
  }
}
