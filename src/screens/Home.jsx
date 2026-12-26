import React from 'react';
import { gsap } from 'gsap';
import * as HeroPen from '../engines/hero-pen.js';
import Brand from '../lib/Brand.jsx';
import './Home.css';

const MODES = [
  { id: 'race', name: 'Race', note: 'Multiplayer, timed', steps: [
    ['Set up', 'Pick a theme and a timer.', 'The host chooses the word theme, the grid size and the time limit.'],
    ['Invite', 'Share the link with friends.', 'They join with just a nickname. Up to 8 people can play.'],
    ['Hunt', 'Drag across a word to claim it.', 'Everyone sees your highlight live. The first to finish a word gets it.'],
    ['Win', 'Find the most words.', 'Every word is worth one point. When time runs out, the top score wins.']] },
  { id: 'coop', name: 'Co-op', note: 'One team, timed', steps: [
    ['Set up', 'Pick a theme and a timer.', 'The host chooses the word theme, the grid size and the time limit.'],
    ['Invite', 'Share the link with friends.', 'They join with just a nickname. Up to 8 people can play.'],
    ['Hunt', 'Split up and search together.', 'Watch where your friends are looking and cover the rest of the grid.'],
    ['Win', 'Clear the grid in time.', 'Find every word before time runs out and you all win.']] },
  { id: 'teams', name: 'Teams', note: 'Coming later', steps: [
    ['Set up', 'Pick a theme and a timer.', 'The host chooses the word theme, the grid size and the time limit.'],
    ['Team up', 'Share the link and split up.', 'Friends join with a nickname and form two teams.'],
    ['Hunt', 'Claim words for your team.', 'Both teams search the same grid. The first to finish a word gets it.'],
    ['Win', 'Beat the other team.', 'When time runs out, the team with the most words wins.']] }
];
export default class Home extends React.Component {
  constructor(props) {
    super(props);
    this.state = { letters: 0, done: false, holding: false, open: false, mode: 0, step: 0 };
    this.stageRef = (el) => { this.stage = el; };
    this.nameRef = (el) => { this.nameEl = el; };
    this.inkRef = (el) => { this.ink = el; };
    this.glRef = (el) => { this.gl = el; };
    this.clear = () => this.pen && this.pen.clear();
    this.fill = () => this.pen && this.pen.fill();
    this.howRef = (el) => { this.how = el; };
    this.joinRef = (el) => { this.joinSvg = el; };
    // Join a game: one paused GSAP timeline. Hover plays it, leaving reverses it from wherever it got to.
    this.stroke = (on) => {
      if (!this.joinInk) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.joinInk.pause().progress(on ? 1 : 0);
      else if (on) this.joinInk.timeScale(1).play();
      else this.joinInk.timeScale(1.35).reverse();
    };
    this.inkIn = (e) => { if (e.pointerType === 'mouse' && !e.buttons) this.stroke(true); };
    this.inkOut = (e) => { if (!e.currentTarget.matches(':focus-visible')) this.stroke(false); };
    this.focusIn = (e) => { if (e.currentTarget.matches(':focus-visible')) this.stroke(true); };
    this.focusOut = () => this.stroke(false);
    // Mouse: hover opens, leaving closes after a short grace. Touch and keyboard: the button toggles.
    this.enter = (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; clearTimeout(this.closing); this.hovering = true; this.setState({ open: true }); };
    this.leave = (e) => { if (e.pointerType !== 'mouse') return; this.hovering = false; clearTimeout(this.closing); this.closing = setTimeout(() => this.setState({ open: false }), 220); };
    this.toggle = () => this.setState((s) => ({ open: this.hovering ? true : !s.open }));
    this.blur = (e) => { if (!this.hovering && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) this.setState({ open: false }); };
    this.keys = (e) => {
      if (e.key === 'Escape' && this.state.open) { this.hovering = false; this.setState({ open: false }); if (this.how) this.how.focus(); return; }
      const tab = e.target.closest('[role="tab"]'), move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!tab || !move) return;
      e.preventDefault();
      const all = [...tab.parentElement.querySelectorAll('[role="tab"]')], next = (all.indexOf(tab) + move + all.length) % all.length;
      this.setState({ step: next }); all[next].focus();
    };
  }
  componentDidMount() { this.start(); this.setUpJoin(); }
  async setUpJoin() {
    if (this.gone || !gsap || !this.joinSvg) return;
    const path = this.joinSvg.querySelector('mask path'), len = path.getTotalLength() + 1;
    // The hand presses down, sweeps, then eases off; the stroke straightens slightly as it lands
    this.joinInk = gsap.timeline({ paused: true })
    .set(path, { strokeDasharray: len + ' ' + len })
    .fromTo(path, { strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.55, ease: 'power2.inOut' }, 0)
    .fromTo(this.joinSvg, { rotation: -2.5, transformOrigin: '0% 50%' }, { rotation: 0, duration: 0.55, ease: 'power2.out' }, 0);
  }
  componentWillUnmount() { this.gone = true; clearTimeout(this.closing); if (this.joinInk) this.joinInk.kill(); if (this.pen) this.pen.destroy(); }
  async start() {
    if (this.gone || !HeroPen) return;
    try { await this.mountPen(); } catch (e) { console.error(e); } // the page works without the pen
    // Two frames on, the name and the pen have really been painted, so the loading screen can leave
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!this.gone && this.props.onReady) this.props.onReady(); }));
  }
  async mountPen() {
    this.pen = await HeroPen.mount({
      stage: this.stage, name: this.nameEl, ink: this.ink, gl: this.gl,
      red: this.props.red ?? '#d92818',
      cancelled: () => this.gone,
      onChange: (s) => this.setState(s.holding ? { ...s, open: false } : s),
      mode: 'free', pen: 'chunky', label: 'Pick me up', size: 1.18, fit: 0.86, maxH: 0.5,
      home: ({ W, H, S, box }) => ({ x: W / 2 - 215 * S, y: box.base - box.asc + 34 * S, z: 30 * S, ang: 17, el: 1.5, roll: 0 })
    });
    if (this.gone && this.pen) this.pen.destroy();
  }
  renderVals() {
    const s = this.state, mode = MODES[s.mode], step = mode.steps[s.step], open = s.open || !!this.props.menuOpen;
    return {
      stageRef: this.stageRef, nameRef: this.nameRef, inkRef: this.inkRef, glRef: this.glRef,
      clear: this.clear, fill: this.fill,
      howRef: this.howRef, joinRef: this.joinRef, inkIn: this.inkIn, inkOut: this.inkOut, focusIn: this.focusIn, focusOut: this.focusOut, enter: this.enter, leave: this.leave, toggle: this.toggle, keys: this.keys, blur: this.blur,
      open, expanded: String(open), chevron: open ? 'rotate(180deg)' : 'none',
      red: this.props.red ?? '#d92818',
      steps: mode.steps.map((t, i) => ({ id: 'how-step-' + (i + 1), label: (i + 1) + '. ' + t[0], title: t[1], on: String(i === s.step), tab: i === s.step ? 0 : -1, pick: () => this.setState({ step: i }) })),
      modes: MODES.map((m, i) => ({ name: m.name, on: String(i === s.mode), pick: () => this.setState({ mode: i, step: 0 }) })),
      modeName: mode.name, modeNote: mode.note, detail: step[2],
      stepId: 'how-step-' + (s.step + 1), stepCount: 'Step ' + (s.step + 1) + ' of ' + mode.steps.length,
      demoKey: mode.id + '-' + (s.step + 1), demoText: 'Demo placeholder: ' + mode.name + ', ' + step[0].toLowerCase(),
      marked: s.letters > 0 && !s.holding,
      status: s.done ? 'You highlighted the whole name.' : ''
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-home">
      <main ref={v.stageRef} style={{ position: 'relative', width: '100%', height: '100vh', minHeight: '560px', overflow: 'hidden', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>
        <h1 style={{ position: 'absolute', left: 0, right: 0, top: '50%', margin: 0, textAlign: 'center', fontSize: 0, lineHeight: 0 }}><span ref={v.nameRef} style={{ display: 'inline-block', fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: 'var(--fs, 26vw)', lineHeight: 1, letterSpacing: '-0.02em', whiteSpace: 'nowrap', transform: 'translateY(calc(-50% + var(--dy, 0px)))' }}>Inkling</span></h1>
        <canvas ref={v.inkRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', mixBlendMode: 'multiply' }} />
        <header style={{ position: 'absolute', zIndex: 5, top: 0, left: 0, right: 0, display: 'flex', pointerEvents: 'none', justifyContent: 'space-between', padding: '14px clamp(20px, 2.8vw, 40px)' }}>
          <div style={{ position: 'absolute', left: '50%', top: '16px', transform: 'translateX(-50%)' }}><Brand size={40} name={false} /></div>
          <div data-ui="true" onPointerEnter={v.enter} onPointerLeave={v.leave} onKeyDown={v.keys} onBlur={v.blur} style={{ position: 'relative', pointerEvents: 'auto' }}>
            <button ref={v.howRef} type="button" onClick={v.toggle} aria-expanded={v.expanded} aria-controls="how-panel" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minHeight: '44px', padding: 0, border: 0, background: 'none', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, cursor: 'pointer' }}>How to play<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style={{ transform: v.chevron }}><path d="M1.5 3.5 L5 7 L8.5 3.5" fill="none" stroke="#151515" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
            {v.open ? (
              <div style={{ position: 'absolute', top: '100%', left: 0, paddingTop: '4px' }}>
                <section id="how-panel" className="drop" aria-label="How to play" style={{ boxSizing: 'border-box', width: 'min(680px, calc(100vw - 40px))', maxHeight: 'calc(100vh - 84px)', overflowY: 'auto', touchAction: 'pan-y', border: '1px solid #e6e6e6', borderRadius: '18px', background: '#ffffff', boxShadow: '0 18px 50px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.05)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', padding: '8px' }}>
                    <div role="tablist" aria-label="Steps" aria-orientation="vertical" style={{ flex: '1 1 250px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {v.steps.map((t, i) => (
                        <button key={t.id ?? i} type="button" role="tab" className="pick" id={t.id} aria-selected={t.on} aria-controls="how-demo" tabIndex={t.tab} onClick={t.pick} style={{ flex: '1 0 auto', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '3px', minHeight: '68px', padding: '10px 14px', border: 0, borderRadius: '11px', color: '#151515', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}><span style={{ fontSize: '12px', fontWeight: 700, color: '#636363' }}>{t.label}</span><span style={{ fontSize: '15px', fontWeight: 600, lineHeight: 1.35 }}>{t.title}</span></button>
                      ))}
                    </div>
                    <div id="how-demo" role="tabpanel" aria-labelledby={v.stepId} style={{ flex: '1.35 1 280px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', borderRadius: '12px', background: '#f3f3f3' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '14px' }}><span aria-hidden="true" style={{ width: '18px', height: '18px', borderRadius: '50%', background: v.red }} /><span style={{ fontWeight: 700 }}>{v.modeName}</span><span style={{ color: '#636363', fontWeight: 500 }}>{v.stepCount}</span></div>
                      <p style={{ margin: 0, minHeight: '42px', fontSize: '15px', lineHeight: 1.4, fontWeight: 500 }}>{v.detail}</p>
                      <div data-demo={v.demoKey} style={{ flex: '1 0 150px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', borderRadius: '12px', background: '#ffffff', boxShadow: '0 1px 4px rgba(0, 0, 0, 0.06)', color: '#636363', fontSize: '13px', fontWeight: 600, textAlign: 'center' }}>{v.demoText}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', padding: '8px 20px 8px 22px', borderTop: '1px solid #e9e9e9', fontSize: '14px' }}>
                    <span id="how-mode" style={{ fontWeight: 700 }}>Mode</span>
                    <div role="group" aria-labelledby="how-mode" style={{ display: 'flex', gap: '2px' }}>
                      {v.modes.map((m, i) => (
                        <button key={m.id ?? i} type="button" className="pick" aria-pressed={m.on} onClick={m.pick} style={{ minHeight: '44px', padding: '0 14px', border: 0, borderRadius: '22px', color: '#151515', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>{m.name}</button>
                      ))}
                    </div>
                    <span aria-live="polite" style={{ marginLeft: 'auto', color: '#636363', fontWeight: 500 }}>{v.modeNote}</span>
                  </div>
                </section>
              </div>
            ) : null}
          </div>
          <a href="#join" onPointerEnter={v.inkIn} onPointerLeave={v.inkOut} onFocus={v.focusIn} onBlur={v.focusOut} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: '#151515', fontSize: '15px', fontWeight: 600, textDecoration: 'none', pointerEvents: 'auto' }}>Join a game<svg ref={v.joinRef} viewBox="0 0 112 40" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', left: '-13px', top: '2px', width: 'calc(100% + 26px)', height: '40px', overflow: 'visible', pointerEvents: 'none', mixBlendMode: 'multiply' }}>
              <mask id="join-ink" maskUnits="userSpaceOnUse" x="-10" y="-10" width="132" height="60"><path d="M-8 22 C 24 15, 46 17, 66 20 S 100 21, 122 16" fill="none" stroke="#ffffff" strokeWidth="44" strokeDasharray="0 999" /></mask>
              <g mask="url(#join-ink)"><path d="M7.5 13 C 20 7, 35 6.2, 53 9.4 C 71 12.6, 88 12.2, 105 7.2 C 104.6 12.5, 103.6 19, 101.5 26.4 C 87 31.6, 70 32.4, 52 29.6 C 35 27, 20 27.8, 5 32.4 C 4.6 26, 5.6 19, 7.5 13 Z" fill={v.red} stroke={v.red} strokeWidth="4" strokeLinejoin="round" opacity="0.9" /></g>
            </svg></a>
        </header>
        <div style={{ position: 'absolute', left: '20px', right: '20px', bottom: 'clamp(24px, 5vh, 48px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '18px', textAlign: 'center' }}>
          <p style={{ margin: 0, maxWidth: '420px', fontSize: '18px', lineHeight: 1.5, fontWeight: 500, textWrap: 'balance' }}>A word search you play live with friends. Pick a theme, share the link, start hunting.</p>
          <a href="#/setup" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '56px', padding: '0 30px', borderRadius: '28px', background: '#151515', color: '#ffffff', fontSize: '17px', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>Create a game</a>
        </div>
        <div style={{ position: 'absolute', top: '58px', left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
          {v.marked ? (
            <button type="button" onClick={v.clear} style={{ minHeight: '44px', padding: '0 4px', border: 0, background: 'none', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer' }}>Wipe it clean</button>
          ) : null}
        </div>
        <canvas ref={v.glRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
        <p aria-live="polite" style={{ position: 'absolute', width: '1px', height: '1px', margin: 0, overflow: 'hidden', clipPath: 'inset(50%)' }}>{v.status}</p>
      </main>
    
      </div>
    );
  }
}
