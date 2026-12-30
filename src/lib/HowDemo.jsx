import React from 'react';
import { HowDemo as Engine, GRID } from '../engines/how-demo.js';
import { AVATARS } from './avatars.js';
import { COLORS, RED } from './colors.js';
import { LETTERS, WORDS } from './how-board.js';

/* The pictures in How to play, drawn from the same pieces as the real screens. src/engines/how-demo.js moves them.
   Drawn 320 wide and scaled as one, so nothing wraps or shifts on a phone. */
const INK = '#151515', QUIET = '#636363', LINE = '#d4d4d4', [, YELLOW, GREEN, BLUE] = COLORS, TITLE = 'Grandstander, \'Comic Neue\', cursive';
const FRIENDS = { me: ['You', 'cap', RED, '#ffffff'], mia: ['Mia', 'curls', YELLOW, INK], jun: ['Jun', 'phones', GREEN, INK], leo: ['Leo', 'specs', BLUE, INK] };
const SAID = {
  setup: 'The host picks a game mode, a theme, a grid size and a time limit, one after the other.',
  invite: 'The host copies the link. Mia, Jun and Leo appear in the lobby.',
  'race-hunt': 'You mark OTTER and Mia marks ZEBRA. Then you both drag across TIGER, and you finish first, so it is yours.',
  'coop-hunt': 'You, Mia and Jun spread out over the grid, and each marks words in a different part of it.',
  'race-win': 'You find one more word and pass Mia just before time runs out. You won.',
  'coop-win': 'Mia marks the last hidden word with time to spare. Your team won.',
  teams: 'Two teams of two. Teams mode is coming later.'
};
const T = ({ size = 13, weight = 600, fill = INK, at, ...rest }) => <text x={at[0]} y={at[1]} fontSize={size} fontWeight={weight} fill={fill} {...rest} />;

/* `side` is where the name sits, seen from the tip, in degrees: 90 is below */
function Cursor({ id, side = 90, pic = true }) {
  const [name, face, color, text] = FRIENDS[id], a = side * Math.PI / 180, x = Math.cos(a) * 34, y = Math.sin(a) * 30, w = name.length * 6.5 + 9;
  return (
    <g data-cursor={id} opacity="0">
      <g data-arrow="true"><path transform={`rotate(${side - 135}) scale(.56) translate(-40 -4)`} d="M40 4 L4 14.5 L21 23 L27 41 Z" fill={color} stroke="#ffffff" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke" /></g>
      <g transform={`translate(${x} ${y})`}>
        {pic ? <Face id={id} src={face} color={color} size={26} y={-6} square /> : null}
        <rect x={-w / 2} y={pic ? 4 : -7} width={w} height="14" rx="6" fill={color} /><T at={[0, pic ? 14.4 : 3.4]} size={10} weight={700} fill={text} textAnchor="middle">{name}</T>
      </g>
    </g>
  );
}
function Face({ id, src, color, size, x = 0, y = 0, edge = 2, square }) {
  const clip = React.useId(), r = square ? size * .27 : size / 2;
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2})`}>
      <clipPath id={clip}><rect width={size} height={size} rx={r} /></clipPath>
      <image href={AVATARS[src ?? FRIENDS[id][1]]} width={size} height={size} clipPath={`url(#${clip})`} />
      <rect width={size} height={size} rx={r} fill="none" stroke={color ?? FRIENDS[id][2]} strokeWidth={edge} />
    </g>
  );
}
/* Part of a larger grid: the letters around the edge are faint */
function Letters() {
  const { x, y, cell } = GRID, middle = { textAnchor: 'middle', fontSize: 13, fontWeight: 600 }, at = (r, c) => ({ x: x + (c + .5) * cell, y: y + (r + .5) * cell + 4.6 });
  return (
    <g {...middle}>
      {LETTERS.flatMap((row, r) => [...row].map((ch, c) => <text key={r + '-' + c} {...at(r, c)} fill={INK}>{ch}</text>))}
      {[...'BMSUD'].map((ch, r) => <text key={'l' + r} {...at(r, -1)} fill="#c4c4c4">{ch}</text>)}
      {[...'HYLNK'].map((ch, r) => <text key={'r' + r} {...at(r, 10)} fill="#c4c4c4">{ch}</text>)}
    </g>
  );
}
const Marker = ({ x, y, w, h, color = RED, ...rest }) => <rect x={x} y={y} width={w} height={h} rx="2" fill={color} transform={`translate(${(y + h / 2) * .2} 0) skewX(-11.3)`} {...rest} />;
function Clock({ x, y, from }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="166" height="28" rx="14" fill={RED} />
      <T at={[14, 18.2]} size={11} fill="#ffffff" data-text="note">Hurry</T>
      <g transform="translate(80 10) skewX(-12)"><rect width="34" height="8" rx="1.5" fill="#ffffff" opacity=".3" /><rect data-bar="true" width="34" height="8" rx="1.5" fill="#ffffff" /></g>
      <T at={[154, 19]} size={15} weight={700} fill="#ffffff" textAnchor="end" data-text="time">{'0:0' + from}</T>
    </g>
  );
}
/* The badge of the results screen */
function End({ team, title, note }) {
  const hex = 'M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z', mix = (a) => `color-mix(in srgb, ${RED} ${a}%, #151515)`, faces = team ? ['me', 'mia', 'jun'] : ['me'], size = team ? 28 : 38;
  return (
    <g data-end="true" opacity="0">
      <g data-badge="true">
        <g transform="translate(116 6) scale(.44)">
          <path d={hex} fill={RED} stroke={RED} strokeWidth="22" strokeLinejoin="round" />
          <path d={hex} fill={mix(72)} stroke={mix(72)} strokeWidth="10" strokeLinejoin="round" transform="translate(100 100) scale(.86) translate(-100 -100)" />
          <path d={hex} fill={mix(88)} stroke={mix(88)} strokeWidth="10" strokeLinejoin="round" transform="translate(100 104) scale(.8) translate(-100 -100)" />
          <path d={hex} fill="#ffffff" stroke="#ffffff" strokeWidth="30" strokeLinejoin="round" transform="translate(100 76) scale(.31) translate(-100 -100)" />
          {team ? <path d="M84 77 L96 89 L118 64" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /> : <T at={[100, 92]} size={46} weight={800} textAnchor="middle">1</T>}
        </g>
        {faces.map((id, i) => <g key={id} transform={`translate(${160 + (i - (faces.length - 1) / 2) * (size + 3)} 82)`}><circle r={size / 2 + 3} fill={FRIENDS[id][2]} /><Face id={id} size={size} color="#ffffff" /></g>)}
      </g>
      <T data-in="true" at={[160, 143]} size={34} weight={100} textAnchor="middle" fontFamily={TITLE} letterSpacing="-.02em">{title}</T>
      <T data-in="true" at={[160, 164]} size={12} weight={500} fill={QUIET} textAnchor="middle">{note}</T>
    </g>
  );
}
const Say = ({ children, w, ...rest }) => <g {...rest}><rect x={295 - w} y="153" width={w} height="20" rx="10" fill={INK} /><T at={[295 - w / 2, 167]} size={11} fill="#ffffff" textAnchor="middle">{children}</T></g>;

/* As Setup asks: one question at a time, with the choice in large letters above */
function Setup({ coop }) {
  const scenes = [
    { label: 'Game mode', options: ['Race', 'Co-op'], was: 0, pick: coop ? 1 : 0, big: ['Race', 'Co-op'] },
    { label: 'Theme', options: ['Animals', 'Food', 'Ocean'], was: 0, pick: 2, big: ['Animals', 'Food', 'Ocean'] },
    { label: 'Grid size', options: ['Small', 'Medium', 'Large'], was: 1, pick: 0, big: ['10 × 10', '12 × 12', '15 × 15'] },
    { label: 'Time limit', options: ['3 minutes', '5 minutes', '10 minutes'], was: 1, pick: 0, big: ['3:00', '5:00', '10:00'] }
  ];
  return (
    <>
      {scenes.map(({ label, options, was, pick, big }) => {
        const w = options.length === 2 ? 134 : 88, x = (i) => 160 + (i - (options.length - 1) / 2) * (w + 8), large = { at: [160, 78], size: 46, weight: 100, textAnchor: 'middle', fontFamily: TITLE, letterSpacing: '-.02em' };
        return (
          <g key={label} data-scene="true" data-x={x(pick) + w * .28} opacity="0">
            <T at={[160, 29]} size={12} weight={700} textAnchor="middle">{label}</T>
            {was !== pick ? <T {...large} data-old="true">{big[was]}</T> : null}<T {...large} data-new={was !== pick ? 'true' : undefined}>{big[pick]}</T>
            {options.map((name, i) => {
              const text = name.length * 6.4 + 10;
              return (
                <g key={name} transform={`translate(${x(i)} 124)`} data-pick={i === pick ? 'true' : undefined} data-was={i === was && was !== pick ? 'true' : undefined}>
                  <rect x={-w / 2} y="-22" width={w} height="44" rx="11" fill="#ffffff" stroke={LINE} />
                  {i === pick || i === was ? <><rect data-edge="true" x={-w / 2} y="-22" width={w} height="44" rx="11" fill="none" stroke={INK} strokeWidth="2" /><g data-swipe="true"><Marker x={-text / 2} y={-9} w={text} h={18} opacity=".85" /></g></> : null}
                  <T at={[0, 4.5]} textAnchor="middle">{name}</T>
                </g>
              );
            })}
          </g>
        );
      })}
      <Cursor id="me" side={90} pic={false} />
    </>
  );
}
function Invite() {
  const sweep = React.useId(), seats = { mia: [286, 48], jun: [287, 129], leo: [190, 129] };
  return (
    <>
      <T at={[14, 48]} size={12} weight={500} fill={QUIET} data-text="count">1 of 8 players</T>
      <T at={[14, 68]} size={14} weight={700} data-text="title">Waiting for friends</T>
      <T at={[14, 98]} size={11} weight={700}>Share this link</T>
      <rect x="14" y="105" width="82" height="28" rx="8" fill="#ffffff" stroke="#cfcfcf" /><T at={[22, 123]} size={11} weight={500}>…/k7tqmz</T>
      <rect x="101" y="105" width="52" height="28" rx="8" fill={INK} /><T at={[127, 123]} size={11} weight={700} fill="#ffffff" textAnchor="middle" data-text="copy">Copy</T>
      <defs><linearGradient id={sweep} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={RED} stopOpacity=".5" /><stop offset="1" stopColor={RED} stopOpacity=".06" /></linearGradient></defs>
      <g data-sweep="true"><circle cx="238" cy="88" r="74" fill={`url(#${sweep})`} /></g>
      <circle cx="238" cy="88" r="74" fill="none" stroke={RED} strokeOpacity=".28" /><circle cx="238" cy="88" r="49" fill="none" stroke="#ffffff" />
      <Face id="me" x={238} y={84} size={50} color="#ffffff" edge={4} /><T at={[238, 124]} size={11} weight={700} textAnchor="middle">You</T>
      {Object.entries(seats).map(([id, [x, y]]) => {
        const [name, , color, text] = FRIENDS[id];
        return <g key={id} transform={`translate(${x} ${y})`}><g data-friend={id} opacity="0"><rect data-ripple="true" x="-16" y="-16" width="32" height="32" rx="8" fill={color} /><Face id={id} size={32} square edge={3} /><rect x="-15" y="11" width="30" height="14" rx="6" fill={color} /><T at={[0, 21.4]} size={10} weight={700} fill={text} textAnchor="middle">{name}</T></g></g>;
      })}
      <Cursor id="me" side={90} pic={false} />
    </>
  );
}
const Tally = ({ id, x }) => <g transform={`translate(${x} 163)`}><Face id={id} size={20} x={10} square /><T at={[26, 4.5]} size={12}>{FRIENDS[id][0]}</T><g transform="translate(58 0)"><T at={[0, 5]} size={14} weight={800} textAnchor="middle" data-text={id}>0</T></g></g>;
function RaceHunt() {
  return <><g data-ink="true" /><Letters /><Tally id="me" x={25} /><Tally id="mia" x={103} /><Say w={106} data-say="true" opacity="0">You were first</Say><Cursor id="mia" side={45} /><Cursor id="me" side={100} pic={false} /></>;
}
function CoopHunt() {
  return <><g data-ink="true" /><Letters /><T at={[25, 167.5]} size={12} weight={700} data-text="found">Team, 0 of 8 found</T><g transform="translate(155 159) skewX(-12)"><rect width="140" height="9" rx="2" fill="#ededed" /><rect data-bar="true" width="140" height="9" rx="2" fill={RED} /></g><Cursor id="jun" side={-60} /><Cursor id="mia" side={45} /><Cursor id="me" side={100} pic={false} /></>;
}
function RaceWin() {
  return (
    <>
      <g data-play="true">
        {[['mia', 8, 4, 1], ['leo', 88, 2, 3], ['me', 48, 4, 2]].map(([id, y, n, place]) => (
          <g key={id} data-row={id} transform={`translate(0 ${y})`}>
            <rect x="24" width="272" height="38" fill="#ffffff" />
            <T at={[36, 23]} size={12} weight={700} fill={QUIET} data-text={'place-' + id}>{place}</T><Face id={id} x={68} y={18} size={32} edge={3} square />
            <T at={[94, 15]} weight={700}>{FRIENDS[id][0]}</T><g transform="translate(96 22) skewX(-12)"><rect data-score-bar="true" width={n * 32.5} height="7" rx="1.5" fill={FRIENDS[id][2]} /></g>
            <g transform="translate(268 18)"><T at={[0, 8]} size={22} weight={700} textAnchor="middle" data-text={id}>{n}</T></g>
          </g>
        ))}
        <Clock x={77} y={138} from={4} />
      </g>
      <g data-confetti="true" />
      <End title="You won" note="5 of 12 words found" />
    </>
  );
}
function CoopWin() {
  const { x, y, cell } = GRID, done = [['OTTER', RED], ['ZEBRA', YELLOW], ['PANDA', GREEN]];
  return (
    <>
      <g data-play="true">
        {done.map(([word, color]) => { const w = WORDS[word], len = Math.hypot(w.dr, w.dc) * w.len * cell; return <g key={word} transform={`translate(${x + (w.c + .5) * cell} ${y + (w.r + .5) * cell}) rotate(${Math.atan2(w.dr, w.dc) * 180 / Math.PI})`}><Marker x={-9.5} y={-9} w={len + 19} h={18} color={color} opacity=".92" /></g>; })}
        <g data-ink="true" /><Letters />
        <T at={[25, 167.5]} size={12} weight={700} data-text="found">Team, 7 of 8 found</T>
        <Clock x={142} y={146} from={9} />
      </g>
      <Cursor id="mia" side={45} />
      <g data-confetti="true" />
      <End team title="Your team won" note="8 of 8 words found together" />
    </>
  );
}
function Teams() {
  return (
    <>
      {[['me', 62, 66], ['leo', 104, 66], ['mia', 216, 66], ['jun', 258, 66]].map(([id, x, y], i) => <Face key={id} id={id} x={x} y={y} size={38} edge={3} square color={i < 2 ? RED : BLUE} />)}
      <T at={[160, 71]} size={13} weight={700} fill={QUIET} textAnchor="middle">vs</T>
      <Marker x={42} y={94} w={82} h={8} /><Marker x={196} y={94} w={82} h={8} color={BLUE} />
      <T at={[160, 142]} size={32} weight={100} textAnchor="middle" fontFamily={TITLE} letterSpacing="-.02em">Coming later</T>
    </>
  );
}
const PICTURES = { invite: Invite, 'race-hunt': RaceHunt, 'coop-hunt': CoopHunt, 'race-win': RaceWin, 'coop-win': CoopWin };

export default function HowDemo({ mode, step, at }) {
  const svg = React.useRef(null), name = mode === 'teams' ? 'teams' : step === 0 ? 'setup' : step === 1 ? 'invite' : mode + (step === 2 ? '-hunt' : '-win'), Picture = PICTURES[name];
  React.useEffect(() => Engine.play(svg.current, name, at), [name, at]);
  return (
    <svg ref={svg} viewBox="0 0 320 176" role="img" aria-label={SAID[name]} style={{ display: 'block', width: '100%', height: 'auto', fontFamily: 'inherit' }}>
      <g data-all="true">{name === 'teams' ? <Teams /> : name === 'setup' ? <Setup coop={mode === 'coop'} /> : <Picture />}</g>
    </svg>
  );
}
