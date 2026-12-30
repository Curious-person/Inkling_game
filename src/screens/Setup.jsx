import React from 'react';
import { gsap } from 'gsap';
import { AVATARS, FACES } from '../lib/avatars.js';
import { SetupMedia } from '../engines/setup-media.js';
import penLeft from '../assets/pen-left.png';
import penRight from '../assets/pen-right.png';
import { SoundKit } from '../engines/sound.js';
import Brand from '../lib/Brand.jsx';
import SoundButton from '../lib/SoundButton.jsx';
import { lastLook, rememberLook } from '../lib/me.js';
import { cleanNickname } from '../lib/nickname.js';
import { createRoom } from '../lib/rooms.js';
import { goTo } from '../lib/route.js';
import './Setup.css';

const theme = (id, words) => ({ id: id.toLowerCase(), name: id, words, text: words.slice(0, 3).map((w) => w.toLowerCase()).join(', ') });
// The lobby offers the first four again before a rematch
export const STEPS = [
  { key: 'mode', name: 'Game mode', question: 'How do you want to play?', help: 'Both modes are live and timed, for up to 8 players.', options: [
    { id: 'race', name: 'Race', text: 'Find the most words. Each one is worth a point.', note: 'The most words found wins' },
    { id: 'coop', name: 'Co-op', text: 'Clear the whole grid together before time runs out.', note: 'Everyone clears the grid together' },
    { id: 'teams', name: 'Teams', text: 'Two teams compete on one grid.', tag: 'Coming later', off: true }] },
  { key: 'theme', name: 'Theme', question: 'What should the words be about?', help: 'Every game picks new words from the theme you choose.', options: [
    theme('Animals', ['TIGER', 'OTTER', 'PANDA', 'ZEBRA']), theme('Food', ['BREAD', 'MANGO', 'PASTA', 'OLIVE']),
    theme('Ocean', ['CORAL', 'WHALE', 'SQUID', 'SHELL']), theme('Space', ['COMET', 'ORBIT', 'SOLAR', 'LUNAR']),
    theme('Sports', ['RUGBY', 'SERVE', 'RELAY', 'SCORE']), theme('Music', ['PIANO', 'CHORD', 'TEMPO', 'DRUMS']),
    theme('Nature', ['RIVER', 'MAPLE', 'STORM', 'CLIFF']), theme('Travel', ['HOTEL', 'TRAIN', 'BEACH', 'ROUTE'])] },
  { key: 'grid', name: 'Grid size', question: 'How big should the grid be?', help: 'A bigger grid hides more words.', options: [
    { id: 's', name: 'Small', big: '10 × 10', text: '8 words to find', rows: 6 },
    { id: 'm', name: 'Medium', big: '12 × 12', text: '12 words to find', rows: 7 },
    { id: 'l', name: 'Large', big: '15 × 15', text: '18 words to find', rows: 9 }] },
  { key: 'time', name: 'Time limit', question: 'How long should the game last?', help: 'The game ends early if every word is found.', options: [
    { id: '3', name: '3 minutes', big: '3:00', text: 'A quick round' },
    { id: '5', name: '5 minutes', big: '5:00', text: 'A balanced round' },
    { id: '10', name: '10 minutes', big: '10:00', text: 'Room to hunt slowly' }] },
  { key: 'name', name: 'Create game', question: 'Who is hosting?', help: 'Friends see your nickname and picture next to your live cursor.' }
];
export default class Setup extends React.Component {
  constructor(props) {
    super(props);
    const last = lastLook();
    this.state = { step: 0, reached: 0, making: false, failed: '', nickname: last.nickname, avatar: AVATARS[last.avatar] ? last.avatar : 'cap', nameBad: false, pick: { mode: 'race', theme: 'animals', grid: 'm', time: '5' } };
    this.mediaRef = (el) => { this.canvas = el; };
    this.titleRef = (el) => { this.title = el; };
    this.headRef = (el) => { this.head = el; };
    this.nickRef = (el) => { this.nick = el; };
    this.penA = (el) => { this.left = el; };
    this.penB = (el) => { this.right = el; };
    this.typeName = (e) => this.setState({ nickname: e.target.value, nameBad: false, failed: '' });
    this.back = () => this.move(this.state.step - 1);
    this.next = (e) => {
      e.preventDefault();
      const s = this.state;
      if (s.step < STEPS.length - 1) return this.move(s.step + 1);
      if (s.making) return;
      if (!cleanNickname(s.nickname)) { this.setState({ nameBad: true }); if (this.nick) this.nick.focus(); return; }
      this.create();
    };
  }
  async create() {
    const { avatar, pick } = this.state, nickname = cleanNickname(this.state.nickname);
    this.setState({ making: true, failed: '' });
    try {
      const { code } = await createRoom({ nickname, avatar, mode: pick.mode, theme: pick.theme, grid: pick.grid, seconds: pick.time * 60 });
      rememberLook(nickname, avatar);
      if (!this.gone) goTo('/' + code, { replace: true }); // Back goes to Home, not to a form that is already sent
    } catch (e) {
      if (this.gone) return;
      this.setState({ making: false, failed: e.message === 'offline' ? 'You are offline. Reconnect, then try again.' : e.message === 'too_many_tries' ? 'You made a lot of games. Wait ' + e.wait + ' seconds, then try again.' : 'We could not make the game. Try again in a moment.' });
    }
  }
  move(step) { this.focusHead = true; this.setState((s) => ({ step, reached: Math.max(s.reached, step), failed: '', nameBad: false })); }
  chosen(i) { const st = STEPS[i]; return st.options && st.options.find((o) => o.id === this.state.pick[st.key]); }
  async componentDidMount() {
    SoundKit.music('menu');
    if (this.gone || !SetupMedia) return;
    this.ready = true;
    this.paint();
  }
  componentWillUnmount() { this.gone = true; if (this.media) this.media.destroy(); }
  componentDidUpdate() {
    this.paint();
    if (this.focusHead) { this.focusHead = false; if (this.head) this.head.focus(); }
  }
  paint() {
    if (!this.ready) return;
    this.media ??= SetupMedia.mount(this.canvas);
    this.media.show({ words: this.chosen(1).words, rows: this.chosen(2).rows, shared: this.state.pick.mode === 'coop' });
    const now = this.title && this.title.textContent, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.shown && now !== this.shown && !calm && gsap) {
      gsap.fromTo(this.title, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power2.out', overwrite: true });
      gsap.fromTo([this.left, this.right], { y: 10 }, { y: 0, duration: 0.6, ease: 'back.out(2.5)', overwrite: true });
    }
    this.shown = now;
  }
  renderVals() {
    const s = this.state, st = STEPS[s.step], pick = this.chosen(s.step), last = STEPS.length - 1;
    const value = (i) => { const o = this.chosen(i); return o ? (i === 2 ? o.name + ', ' + o.big : o.name) : s.nickname.trim(); };
    const host = s.nickname.trim();
    const title = s.step === last ? (host || 'Your game') : pick.big || pick.name;
    return {
      mediaRef: this.mediaRef, titleRef: this.titleRef, headRef: this.headRef, nickRef: this.nickRef, penA: this.penA, penB: this.penB,
      red: this.props.red ?? '#d92818',
      progress: 'Step ' + (s.step + 1) + ' of ' + STEPS.length,
      steps: STEPS.map((x, i) => {
        const here = i === s.step, seen = i <= s.reached, done = !here && i < s.reached, v = seen ? value(i) : '';
        return { n: i + 1, name: x.name, value: v, done, todo: !done, locked: !seen, current: here ? 'step' : 'false', cursor: seen ? 'pointer' : 'default',
          aria: x.name + (v ? ', ' + v : '') + (done ? ', done' : ''),
          edge: done || here ? '#151515' : '#cfcfcf', fill: done ? '#151515' : '#ffffff', ink: seen ? '#151515' : '#636363', text: seen ? '#151515' : '#636363', go: () => this.move(i) };
      }),
      bannerLabel: s.step === last ? value(0) + ', ' + value(1) : st.name,
      bannerTitle: title, titleSize: title.length > 9 ? 'clamp(30px, 4.2vw, 60px)' : 'clamp(56px, 8vw, 112px)',
      bannerNote: s.step === last ? value(2) + ', ' + value(3) : pick.note || (s.step === 1 ? 'Words like ' + pick.text : pick.big ? (s.step === 2 ? pick.text : 'on the clock') : ''),
      choosing: !!st.options, naming: !st.options, avatar: s.avatar, avatarSrc: AVATARS[s.avatar],
      avatars: FACES.map(([id, label]) => ({ id, label, src: AVATARS[id], on: s.avatar === id, cls: 'face' + (s.avatar === id ? ' on' : ''), pick: () => this.setState({ avatar: id }) })),
      question: st.question, help: st.help, field: st.key, pairs: st.key === 'theme' ? 'pairs' : '',
      options: (st.options || []).map((o) => { const on = s.pick[st.key] === o.id; return { id: o.id, name: o.name, big: o.big || '', text: o.text, tag: o.tag || '', off: !!o.off, on, cls: 'card' + (on ? ' on' : '') + (o.off ? ' off' : ''), pick: () => this.setState((p) => ({ pick: { ...p.pick, [st.key]: o.id } })) }; }),
      nickname: s.nickname, typeName: this.typeName, nameBad: String(s.nameBad), nameEdge: s.nameBad ? '#c02010' : '#8a8a8a', noteColor: s.nameBad ? '#c02010' : '#636363',
      nameNote: s.nameBad ? 'Enter a nickname so your friends know who is hosting.' : 'Up to 16 characters.',
      summary: [0, 1, 2, 3].map((i) => ({ name: STEPS[i].name, value: value(i), aria: 'Change ' + STEPS[i].name.toLowerCase(), edit: () => this.move(i) })),
      canBack: s.step > 0, back: this.back, next: this.next, nextText: s.making ? 'Creating' : s.step === last ? 'Create game' : 'Next', making: s.making, failed: s.failed
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div className="screen-setup">
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#ffffff', color: '#151515', fontFamily: 'Manrope, \'Helvetica Neue\', sans-serif' }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', padding: '8px 20px', borderBottom: '1px solid #e6e6e6' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <a href="#/" aria-label="Back to the home page" style={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', border: '1px solid #dcdcdc', borderRadius: '10px' }}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 3.5 L5.5 9 L11 14.5" fill="none" stroke="#151515" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></a>
              <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '17px', fontWeight: 700 }}><Brand /><span className="su-new" style={{ color: '#6b6b6b', fontWeight: 500 }}>New game</span></p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <p aria-live="polite" style={{ margin: 0, fontSize: '15px', fontWeight: 600, whiteSpace: 'nowrap' }}>{v.progress}</p>
              <SoundButton music />
            </div>
          </header>
          <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
            <nav className="side" aria-label="Setup progress" style={{ flex: '1 1 280px', boxSizing: 'border-box', padding: '14px 12px', borderRight: '1px solid #e6e6e6' }}>
              <ol className="steps" style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: 0, padding: 0, listStyle: 'none' }}>
                {v.steps.map((s, i) => (
                  <li key={s.id ?? i}><button type="button" className="step" aria-current={s.current} aria-label={s.aria} disabled={s.locked} onClick={s.go} style={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '12px', width: '100%', minHeight: '56px', padding: '8px 10px', border: 0, borderRadius: '11px', color: '#151515', fontFamily: 'inherit', textAlign: 'left', cursor: s.cursor }}>
                      <span style={{ flex: 'none', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '30px', height: '30px', border: `1px solid ${s.edge}`, borderRadius: '8px', backgroundColor: s.fill, color: s.ink, fontSize: '14px', fontWeight: 700 }}>
                        {s.done ? (
                          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5 L5.7 10.6 L11.5 3.8" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        ) : null}
                        {s.todo ? (
                          <>{s.n}</>
                        ) : null}
                      </span>
                      <span className="words" style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}><span style={{ fontSize: '16px', fontWeight: 600, color: s.text }}>{s.name}</span>
                        {s.value ? (
                          <span style={{ fontSize: '14px', fontWeight: 500, color: '#636363' }}>{s.value}</span>
                        ) : null}
                      </span>
                    </button></li>
                ))}
              </ol>
            </nav>
            <main className="main" style={{ flex: '999 1 560px', minWidth: 0, boxSizing: 'border-box', padding: '28px 40px 40px' }}>
              <div style={{ maxWidth: '1180px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '32px' }}>
                <section className="banner" aria-label="Your game so far" style={{ position: 'relative', height: '320px', overflow: 'hidden', border: '1px solid #151515', borderRadius: '18px', background: '#ffffff' }}>
                  <canvas ref={v.mediaRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
                  <img className="pen" ref={v.penA} src={penLeft} alt="" style={{ position: 'absolute', left: '-132px', bottom: '-190px', width: '480px', height: '336px' }} />
                  <img className="pen" ref={v.penB} src={penRight} alt="" style={{ position: 'absolute', right: '-150px', bottom: '-196px', width: '480px', height: '336px' }} />
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', padding: '0 16px', textAlign: 'center' }}>
                    {v.naming ? (
                      <img className="banner-face" src={v.avatarSrc} alt="" style={{ boxSizing: 'border-box', width: '88px', height: '88px', marginBottom: '8px', border: `4px solid ${v.red}`, borderRadius: '20px' }} />
                    ) : null}
                    <p style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>{v.bannerLabel}</p>
                    <p ref={v.titleRef} style={{ margin: 0, fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: v.titleSize, lineHeight: 1.05, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{v.bannerTitle}</p>
                    <p style={{ margin: 0, fontSize: '16px', lineHeight: 1.4, fontWeight: 500 }}>{v.bannerNote}</p>
                  </div>
                </section>
                <form onSubmit={v.next} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <h2 ref={v.headRef} id="question" tabIndex="-1" style={{ margin: 0, fontSize: '28px', lineHeight: 1.25, fontWeight: 600, letterSpacing: '-0.015em' }}>{v.question}</h2>
                    <p style={{ margin: 0, fontSize: '16px', lineHeight: 1.5, color: '#636363' }}>{v.help}</p>
                  </div>
                  {v.choosing ? (
                    <div role="radiogroup" className={v.pairs} aria-labelledby="question" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))', gap: '14px' }}>
                      {v.options.map((o, i) => (
                        <label key={o.id ?? i} className={o.cls} style={{ position: 'relative', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px 20px 20px', border: '1px solid #d4d4d4', borderRadius: '16px', backgroundColor: '#ffffff', cursor: 'pointer' }}>
                          <input type="radio" name={v.field} value={o.id} checked={o.on} disabled={o.off} onChange={o.pick} style={{ position: 'absolute', width: '1px', height: '1px', margin: 0, opacity: 0 }} />
                          {o.big ? (
                            <span aria-hidden="true" style={{ fontFamily: 'Grandstander, \'Comic Neue\', cursive', fontWeight: 100, fontSize: '60px', lineHeight: 1, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{o.big}</span>
                          ) : null}
                          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}><span style={{ position: 'relative', fontSize: '20px', lineHeight: 1.3, fontWeight: 600 }}>{o.name}<svg className="ink" viewBox="0 0 112 40" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', left: '-10px', top: '-5px', width: 'calc(100% + 20px)', height: '36px', pointerEvents: 'none', mixBlendMode: 'multiply' }}><path d="M7.5 13 C 20 7, 35 6.2, 53 9.4 C 71 12.6, 88 12.2, 105 7.2 C 104.6 12.5, 103.6 19, 101.5 26.4 C 87 31.6, 70 32.4, 52 29.6 C 35 27, 20 27.8, 5 32.4 C 4.6 26, 5.6 19, 7.5 13 Z" fill={v.red} stroke={v.red} strokeWidth="4" strokeLinejoin="round" opacity="0.9" /></svg></span>
                            {o.tag ? (
                              <span style={{ fontSize: '14px', fontWeight: 600, color: '#636363' }}>{o.tag}</span>
                            ) : null}
                          </span>
                          <span style={{ fontSize: '15px', lineHeight: 1.45, color: '#636363' }}>{o.text}</span>
                        </label>
                      ))}
                    </div>
                  ) : null}
                  {v.naming ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '14px' }}>
                      <div style={{ boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '8px', padding: '22px', border: '1px solid #d4d4d4', borderRadius: '16px' }}>
                        <label htmlFor="nickname" style={{ fontSize: '16px', fontWeight: 700 }}>Your nickname</label>
                        <input ref={v.nickRef} id="nickname" type="text" maxLength="16" autoComplete="nickname" value={v.nickname} onChange={v.typeName} aria-invalid={v.nameBad} aria-describedby="nick-note" style={{ boxSizing: 'border-box', width: '100%', height: '56px', padding: '0 16px', border: `1px solid ${v.nameEdge}`, borderRadius: '12px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '18px', fontWeight: 500 }} />
                        <p id="nick-note" aria-live="polite" style={{ margin: 0, fontSize: '14px', lineHeight: 1.45, color: v.noteColor }}>{v.nameNote}</p>
                        <fieldset style={{ margin: '10px 0 0', padding: 0, border: 0 }}>
                          <legend style={{ padding: 0, marginBottom: '10px', fontSize: '16px', fontWeight: 700 }}>Your picture</legend>
                          <div className="faces" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 92px))', gap: '12px' }}>
                            {v.avatars.map((a, i) => (
                              <label key={a.id ?? i} className={a.cls} style={{ position: 'relative', display: 'block', maxWidth: '92px', borderRadius: '18px', cursor: 'pointer' }}><input type="radio" name="avatar" value={a.id} checked={a.on} onChange={a.pick} aria-label={a.label} style={{ position: 'absolute', width: '1px', height: '1px', margin: 0, opacity: 0 }} /><img src={a.src} alt="" style={{ display: 'block', boxSizing: 'border-box', width: '100%', aspectRatio: 1, borderRadius: '18px' }} />
                                {a.on ? (
                                  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style={{ position: 'absolute', right: '-5px', top: '-5px' }}><circle cx="12" cy="12" r="11" fill="#151515" stroke="#ffffff" strokeWidth="2" /><path d="M7.5 12.4 L10.7 15.4 L16.3 8.8" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                ) : null}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      </div>
                      <dl style={{ boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', margin: 0, padding: '10px 22px', border: '1px solid #d4d4d4', borderRadius: '16px' }}>
                        {v.summary.map((r, i) => (
                          <div key={r.id ?? i} style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px' }}><dt style={{ flex: '0 0 96px', fontSize: '15px', color: '#636363' }}>{r.name}</dt><dd style={{ flex: 1, margin: 0, fontSize: '16px', fontWeight: 600 }}>{r.value}</dd><dd style={{ margin: 0 }}><button type="button" onClick={r.edit} aria-label={r.aria} style={{ minWidth: '44px', minHeight: '44px', padding: 0, border: 0, background: 'none', color: '#151515', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer' }}>Change</button></dd></div>
                        ))}
                      </dl>
                    </div>
                  ) : null}
                  <p role="alert" style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#c02010', textAlign: 'right' }}>{v.failed}</p>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', paddingTop: '4px' }}>
                    <div>
                      {v.canBack ? (
                        <button type="button" onClick={v.back} style={{ minHeight: '56px', padding: '0 26px', border: '1px solid #cfcfcf', borderRadius: '28px', background: '#ffffff', color: '#151515', fontFamily: 'inherit', fontSize: '17px', fontWeight: 600, cursor: 'pointer' }}>Back</button>
                      ) : null}
                    </div>
                    <button type="submit" aria-disabled={v.making} style={{ minHeight: '56px', padding: '0 34px', border: 0, borderRadius: '28px', background: '#151515', color: '#ffffff', fontFamily: 'inherit', fontSize: '17px', fontWeight: 700, cursor: 'pointer' }}>{v.nextText}</button>
                  </div>
                </form>
              </div>
            </main>
          </div>
        </div>
      </div>
    );
  }
}
