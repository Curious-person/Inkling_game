import React from 'react';
import { gsap } from 'gsap';
import { AVATARS } from '../lib/avatars.js';
import { COLORS, RED } from '../lib/colors.js';
import { LobbyKit } from '../engines/lobby.js';
import { SoundKit } from '../engines/sound.js';
import { roomLink } from '../lib/rooms.js';
import { settingsText } from '../lib/settings.js';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import { STEPS } from './Setup.jsx';
import './Lobby.css';

const MINUTE = 60000;
// What the host can change before a rematch: the same choices as in Setup, in fewer words
const CHOICES = STEPS.filter((s) => s.options).map((s) => ({ key: s.key, name: { mode: 'Mode', grid: 'Grid', time: 'Time' }[s.key] ?? s.name,
  options: s.options.filter((o) => !o.off).map((o) => ({ id: o.id, name: s.key === 'grid' ? o.big : s.key === 'time' ? o.id + ' min' : o.name })) }));
/* The lobby, and the countdown to a game. room is the server's state; live is the connection.
   Someone who joins while the others are looking at results waits here too. */
export default class Lobby extends React.Component {
  constructor(props) {
    super(props);
    this.state = { minute: this.age() >= MINUTE, asking: false, copied: '', big: 0 };
    for (const k of ['stage', 'radar', 'sweep', 'ink', 'title', 'link', 'go', 'cancel', 'keep', 'big', 'me']) this[k + 'Ref'] = (el) => { this[k + 'El'] = el; };
    this.ask = () => { this.focusKeep = true; this.setState({ asking: true }); };
    this.keep = () => this.setState({ asking: false });
    this.copy = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(this.link()); ok = true; } catch { this.linkEl.focus(); this.linkEl.select(); try { ok = document.execCommand('copy'); } catch {} }
      this.setState({ copied: ok ? 'yes' : 'no' });
      clearTimeout(this.copying); this.copying = setTimeout(() => this.setState({ copied: '' }), ok ? 2600 : 8000);
    };
    this.go = () => this.props.live.start();
    // Everyone sees a choice as soon as it is made
    this.pick = (key, id) => this.props.live.change(key === 'time' ? { seconds: id * 60 } : { [key]: id });
  }
  link() { return roomLink(this.props.room.code); }
  age() { return this.props.live.now() - this.props.room.madeAt; }
  startsAt() { const { room } = this.props; return room.status === 'playing' ? room.game.startsAt : null; }
  /* Everyone but you. The host is in the middle of the radar, so as a cursor they are only a name */
  others() { const { room } = this.props; return room.people.filter((p) => p.id !== room.you); }
  /* 3, 2, 1 by the server's clock, so whoever hears late joins in part-way */
  count() {
    clearTimeout(this.counting);
    const at = this.startsAt(); if (this.gone || at === null) { if (this.state.big) { this.setState({ big: 0 }); SoundKit.music('menu'); } return; }
    const left = at - this.props.live.now(), n = Math.max(1, Math.min(3, Math.ceil(left / 1000)));
    if (n !== this.state.big) {
      if (!this.state.big) SoundKit.music(null);
      SoundKit.play('count-' + n);
      this.setState({ big: n }, () => { if (this.bigEl && !this.calm()) gsap.fromTo(this.bigEl, { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(1.8)', overwrite: true }); });
    }
    if (left > 0) this.counting = setTimeout(() => this.count(), Math.max(20, Math.min(left - (n - 1) * 1000, 1000) + 10));
  }
  calm() { return !gsap || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  componentDidMount() {
    SoundKit.music('menu'); SoundKit.prepare('game');
    this.minute = setTimeout(() => this.setState({ minute: true }), Math.max(0, MINUTE - this.age()));
    const { live } = this.props, color = () => live.me?.color ?? RED;
    this.kit = LobbyKit.mount({ stage: this.stageEl, radar: this.radarEl, sweep: this.sweepEl, ink: this.inkEl, me: this.meEl, color, cursor: live.cursor('lobby') });
    this.unhear = live.onCursor((m) => this.kit.hear(m));
    this.sync(); this.count();
  }
  componentWillUnmount() { this.gone = true; clearTimeout(this.minute); clearTimeout(this.copying); clearTimeout(this.counting); this.unhear(); this.kit.destroy(); }
  componentDidUpdate(prev) {
    this.sync();
    if (prev.room.status !== this.props.room.status || prev.room.game?.id !== this.props.room.game?.id) this.count();
    if (this.focusKeep && this.keepEl) { this.focusKeep = false; this.keepEl.focus(); }
  }
  sync() {
    const { room } = this.props, others = this.others(), now = others.map((p) => p.id), title = this.titleEl.textContent;
    (this.was || []).filter((id) => !now.includes(id)).forEach((id) => this.kit.leave(id));
    others.forEach((p) => { this.kit.join(p.id, { cursor: this.stageEl.querySelector('[data-cursor="' + p.id + '"]'), color: p.color, place: COLORS.indexOf(p.color), center: p.id === room.host }); this.kit.center(p.id, p.id === room.host); });
    if (this.was && this.said !== title && !this.calm()) gsap.fromTo(this.titleEl, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'power2.out', overwrite: true });
    this.was = now; this.said = title;
    // Buttons arrive with a small spring the first time each one is shown
    for (const k of ['goEl', 'cancelEl']) { const el = this[k]; if (el && el !== this['seen' + k] && !this.calm()) gsap.fromTo(el, { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)', clearProps: 'transform,opacity' }); this['seen' + k] = el; }
  }
  renderVals() {
    const s = this.state, { room, live } = this.props, host = live.host ?? live.me, me = live.me, others = this.others(), isHost = live.isHost, between = room.status === 'results';
    const here = others.filter((p) => p.here), n = here.length, minute = isHost && s.minute;
    const tint = (a) => 'color-mix(in srgb, ' + RED + ' ' + a + '%, #ffffff)';
    const pick = { ...room.pick, ...(isHost ? live.picked : null) }, set = { ...pick, time: String(pick.seconds / 60) };
    const out = {};
    for (const k of ['stage', 'radar', 'sweep', 'ink', 'title', 'link', 'go', 'cancel', 'keep', 'big']) out[k + 'Ref'] = this[k + 'Ref'];
    return { ...out,
      link: this.link(), copy: this.copy, copyText: s.copied === 'yes' ? 'Copied' : 'Copy',
      linkNote: s.copied === 'no' ? 'The link is selected. Press Ctrl+C or Cmd+C to copy it.' : room.people.length >= 8 ? 'All 8 places are taken.' : 'Or tell friends the code: ' + room.code.toUpperCase(),
      settings: settingsText(room.settings),
      // Before the first game everything was just chosen in Setup, so this waits for a rematch
      again: room.rounds > 0 && room.status !== 'playing',
      choices: CHOICES.map((c) => ({ ...c, value: c.options.find((o) => o.id === set[c.key])?.name, options: c.options.map((o) => ({ ...o, on: o.id === set[c.key], pick: () => this.pick(c.key, o.id) })) })),
      title: n === 0 ? 'Waiting for friends' : n === 1 ? here[0].name + ' is here' : n + ' friends are here',
      redFaint: tint(5), redSoft: tint(28), redDeep: tint(62),
      radarLabel: 'Radar with ' + host.name + ' in the center' + (room.people.length > 1 ? ' and ' + room.people.filter((p) => p !== host).map((p) => p.name).join(', ') + ' around them' : ''),
      host: host.name, hostSrc: AVATARS[host.avatar], hostFade: host.here ? 1 : 0.45, count: room.people.length + ' of 8 players',
      tip: matchMedia('(hover: none)').matches ? 'Try your highlighter: press, hold, then drag.' : 'Try your highlighter: drag anywhere.',
      players: [...room.people].sort((a, b) => (b.id === host.id) - (a.id === host.id)).map((p) => ({ id: p.id, name: p.name, color: p.color, fade: p.here ? 1 : 0.45, role: [p.id === me.id && 'You', p.id === host.id && 'Host', !p.here && 'Away'].filter(Boolean).join(', ') })),
      pointers: [{ id: 'me', ref: this.meRef, name: me.name, pic: false, color: me.color, text: me.ink, fade: 1 }, ...others.map((p) => ({ id: p.id, ref: null, name: p.name, pic: p.id !== host.id, src: AVATARS[p.avatar], color: p.color, text: p.ink, fade: p.here ? 1 : 0.4 }))],
      canGo: isHost && n > 0, canCancel: minute, buttons: isHost && !s.asking && (n > 0 || minute), asking: isHost && s.asking, others: others.length ? ' and your friends will leave the lobby' : '',
      guest: !isHost, waitingFor: between ? 'The next game will start soon. Waiting for ' + host.name + '.' : 'Waiting for ' + host.name + ' to start',
      ask: this.ask, keep: this.keep, quit: this.props.onCancel, leave: this.props.onLeave, go: this.go, starting: s.big > 0, big: s.big
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-lobby">
        <main className={v.again ? 'lobby again' : 'lobby'} ref={v.stageRef} style={{ position: 'relative', isolation: 'isolate', minHeight: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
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
              {v.again && !v.guest ? (
                <div data-ui="true" role="group" aria-labelledby="next-game" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h2 id="next-game" style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>Choose the next game</h2>
                  {v.choices.map((c) => (
                    <div key={c.key} role="radiogroup" aria-label={c.name} className={'lobby-pick ' + c.key}>
                      <span aria-hidden="true">{c.name}</span>
                      <div>
                        {c.options.map((o) => (
                          <label key={o.id} className={o.on ? 'on' : ''}><input type="radio" name={'next-' + c.key} value={o.id} checked={o.on} onChange={o.pick} /><b>{o.name}</b></label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {v.again && v.guest ? (
                <div>
                  <h2 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 700 }}>Next game</h2>
                  <dl className="lobby-next" aria-live="polite">
                    {v.choices.map((c) => <div key={c.key}><dt>{c.name}</dt><dd key={c.value}>{c.value}</dd></div>)}
                  </dl>
                  <p style={{ margin: '6px 0 0', fontSize: '14px', lineHeight: 1.45, color: '#636363' }}>{v.host} can change these.</p>
                </div>
              ) : null}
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
              <div ref={v.radarRef} role="img" aria-label={v.radarLabel} style={{ position: 'relative', width: '100%', aspectRatio: 1 }}>
                <div ref={v.sweepRef} style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: `conic-gradient(from 0deg, ${v.redFaint} 0deg, ${v.redSoft} 200deg, ${v.redDeep} 360deg)` }} />
                <div style={{ position: 'absolute', inset: '17%', border: '1px solid rgba(255, 255, 255, 0.85)', borderRadius: '50%' }} />
                <div style={{ position: 'absolute', inset: 0, border: `1px solid ${v.redSoft}`, borderRadius: '50%', boxSizing: 'border-box' }} />
                <div className="lobby-host" style={{ position: 'absolute', zIndex: 2, left: '50%', top: '50%', width: '180px', transformOrigin: '50% 66px', margin: '-66px 0 0 -90px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <img src={v.hostSrc} alt="" draggable="false" style={{ boxSizing: 'border-box', display: 'block', width: '132px', height: '132px', border: '6px solid #ffffff', borderRadius: '50%', opacity: v.hostFade }} />
                  <span style={{ fontSize: '18px', fontWeight: 700, textAlign: 'center' }}>{v.host}</span>
                </div>
              </div>
            </div>
            <section className="lobby-crew" aria-label="Players" style={{ position: 'relative', zIndex: 2, gridColumn: 3, gridRow: 1, justifySelf: 'end', width: '220px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>{v.count}</h2>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: 0, padding: 0, listStyle: 'none' }}>
                {v.players.map((p, i) => (
                  <li key={p.id ?? i} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '16px', fontWeight: 600 }}><span style={{ flex: 'none', opacity: p.fade, width: '34px', height: '14px', borderRadius: '3px', background: p.color, transform: 'skewX(-12deg)' }} /><span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}</span><span style={{ fontSize: '14px', fontWeight: 500, color: '#636363' }}>{p.role}</span></li>
                ))}
              </ul>
            </section>
            <p className="lobby-tip" style={{ position: 'relative', zIndex: 2, gridColumn: 1, gridRow: 2, alignSelf: 'end', margin: 0, maxWidth: '270px', fontSize: '16px', lineHeight: 1.5, fontWeight: 500 }}>{v.tip} Ink fades after 5 seconds.</p>
            <div className="lobby-go" style={{ position: 'relative', zIndex: 2, gridColumn: 3, gridRow: 2, justifySelf: 'end', alignSelf: 'end', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '12px' }}>
              {v.asking ? (
                <div data-ui="true" role="alertdialog" aria-labelledby="cancel-q" style={{ boxSizing: 'border-box', width: 'min(320px, 100%)', display: 'flex', flexDirection: 'column', gap: '14px', padding: '20px', border: '1px solid #151515', borderRadius: '16px', background: '#ffffff' }}>
                  <p id="cancel-q" style={{ margin: 0, fontSize: '16px', lineHeight: 1.45, fontWeight: 600 }}>Cancel this game? The link will stop working{v.others}.</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button ref={v.keepRef} type="button" onClick={v.keep} style={{ flex: 1, minHeight: '48px', padding: '0 14px', border: 0, borderRadius: '24px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '15px', fontWeight: 700, whiteSpace: 'nowrap' }}>Keep waiting</button>
                    <button type="button" onClick={v.quit} style={{ flex: 1, minHeight: '48px', padding: '0 14px', border: '1px solid #cfcfcf', borderRadius: '24px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, whiteSpace: 'nowrap' }}>Cancel game</button>
                  </div>
                </div>
              ) : null}
              {v.guest ? (
                <div data-ui="true" style={{ display: 'flex', flexDirection: 'column', alignItems: 'inherit', gap: '12px' }}>
                  <p className="lobby-wait" role="status" style={{ margin: 0, maxWidth: '260px', fontSize: '16px', lineHeight: 1.45, fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' }}>{v.waitingFor}</p>
                  <button type="button" onClick={v.leave} style={{ minHeight: '56px', padding: '0 28px', border: '1px solid #cfcfcf', borderRadius: '28px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '17px', fontWeight: 600 }}>Leave</button>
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
              <div key={c.id ?? i} data-cursor={c.id} ref={c.ref} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, opacity: 0 }}><div className="lobby-badge" style={{ width: 0, height: 0, opacity: c.fade }}>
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
      </div>
    );
  }
}
