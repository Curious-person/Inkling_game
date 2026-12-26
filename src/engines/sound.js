/* Sound effects and background music.
   SoundKit.play('found') plays an effect, SoundKit.stop('win') fades one out early.
   SoundKit.music('menu') or ('game') loops a track, ('menu', 4) after 4 seconds, (null) fades to silence.
   Asking for the track that is already on changes nothing, so it runs on from screen to screen.
   Browsers allow no sound before the first click or key press. An effect asked for before then is skipped, never played
   late; music starts at that first click. The files are made by design/sounds/; swap one by replacing it in src/assets/. */
const name = (path) => path.split('/').pop().replace('.mp3', ''), named = (files) => Object.fromEntries(Object.entries(files).map(([path, url]) => [name(path), url]));
const EFFECTS = named(import.meta.glob('../assets/sounds/*.mp3', { eager: true, query: '?url', import: 'default' }));
const TRACKS = named(import.meta.glob('../assets/music/*.mp3', { eager: true, query: '?url', import: 'default' }));

// How loud each one is. A friend's find stays in the background, because it can happen every few seconds
const LEVEL = { 'count-3': 0.7, 'count-2': 0.7, 'count-1': 0.7, go: 0.8, found: 0.6, friend: 0.3, confetti: 0.8, win: 0.6, loss: 0.4 };
const LATE = 300; // ms an effect may be late before it is better left out
// Seconds before each track repeats, as printed by make-music.py. The files start half a second early; see there
const LOOP = { menu: 73.846145, game: 58.181814 }, EDGE = 0.5, MUSIC = 0.3;
const KEYS = { effects: 'inkling-sound', music: 'inkling-music' };

const saved = (kind) => { try { return localStorage.getItem(KEYS[kind]); } catch { return null; } };
// Before there was music, one button silenced everything. Whoever used it gets quiet from both
const off = { effects: saved('effects') === 'off', music: (saved('music') ?? saved('effects')) === 'off' };
const buffers = {}, playing = new Map(), listeners = new Set();
let context, song = null, wanted = null, notBefore = 0, waiting;

// Fetching and decoding needs no permission, so a sound can be ready before it is wanted
function load(key, url) {
  return buffers[key] ??= fetch(url).then((r) => r.arrayBuffer()).then((data) => new OfflineAudioContext(2, 1, 44100).decodeAudioData(data)).catch(() => { delete buffers[key]; return null; });
}
function wake() {
  try {
    if (!context) { context = new AudioContext(); context.onstatechange = tune; }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {}
}
function fade({ source, gain }, seconds) {
  gain.gain.cancelScheduledValues(context.currentTime); gain.gain.setTargetAtTime(0, context.currentTime, seconds / 4); source.stop(context.currentTime + seconds);
}
function voice(buffer) {
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = buffer; source.connect(gain).connect(context.destination);
  return { source, gain };
}

async function play(key) {
  if (off.effects || !context || document.hidden) return;
  const asked = performance.now(), buffer = await load(key, EFFECTS[key]);
  if (context.state !== 'running') await Promise.race([context.resume().catch(() => {}), new Promise((done) => setTimeout(done, LATE))]);
  if (off.effects || !buffer || context.state !== 'running' || performance.now() - asked > LATE) return;
  stop(key);
  const now = voice(buffer);
  now.gain.gain.value = LEVEL[key]; playing.set(key, now);
  now.source.onended = () => { if (playing.get(key) === now) playing.delete(key); };
  now.source.start();
}
function stop(key) {
  const now = playing.get(key); if (!now) return;
  playing.delete(key); fade(now, 0.4);
}

function music(track, after = 0) {
  if (track === wanted) return;
  wanted = track; notBefore = performance.now() + after * 1000;
  if (song && song.track !== track) hush();
  if (track && context) load(track, TRACKS[track]);
  clearTimeout(waiting); waiting = setTimeout(tune, after * 1000);
}
function hush() { if (song) fade(song, 0.9); song = null; }
async function tune() {
  const track = wanted, ready = () => track && track === wanted && !song && !off.music && context?.state === 'running' && performance.now() >= notBefore - 5;
  if (!ready()) return;
  const buffer = await load(track, TRACKS[track]);
  if (!buffer || !ready()) return;
  song = { track, ...voice(buffer) };
  Object.assign(song.source, { loop: true, loopStart: EDGE, loopEnd: EDGE + LOOP[track] });
  song.gain.gain.value = 0; song.gain.gain.setTargetAtTime(MUSIC, context.currentTime, track === 'game' ? 0.05 : 0.5);
  song.source.start(0, EDGE);
}

if (typeof window !== 'undefined' && window.AudioContext) {
  Object.entries(EFFECTS).forEach(([key, url]) => load(key, url));
  for (const event of ['pointerdown', 'pointerup', 'keydown']) addEventListener(event, wake, { capture: true, passive: true });
  // Nobody wants a tab they cannot see to keep playing
  document.addEventListener('visibilitychange', () => { if (context) (document.hidden ? context.suspend() : context.resume()).catch(() => {}); });
}

export const SoundKit = {
  play, stop, music,
  prepare: (track) => { load(track, TRACKS[track]); },
  isOff: (kind) => off[kind],
  turn(kind, on) {
    off[kind] = !on;
    if (kind === 'music') { if (on) tune(); else hush(); } else if (!on) [...playing.keys()].forEach(stop);
    try { localStorage.setItem(KEYS[kind], on ? 'on' : 'off'); } catch {}
    listeners.forEach((tell) => tell());
  },
  subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
};
