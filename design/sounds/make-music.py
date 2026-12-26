"""Writes the two background loops. No recordings and no samples: every note is drawn here.

    python3 design/sounds/make-music.py [menu|game]    needs numpy and ffmpeg

One tune, two moods. "menu" is in C major, a little swung, on wooden keys and plucked strings. "game" is the same tune
note for note, faster and straight, over the matching minor chords, with a running bass and a ticking clock.
Each is 32 bars: the tune, the tune again, a middle part, and the tune once more.

Both files hold half a second more than the loop at each end (EDGE), copied from the other end. MP3 adds a little
silence at the start, so src/engines/sound.js loops a stretch inside the file, and the join can never be heard."""
import importlib.util, pathlib, subprocess, sys
import numpy as np

HERE = pathlib.Path(__file__)
spec = importlib.util.spec_from_file_location('sounds', HERE.with_name('make-sounds.py'))
sfx = importlib.util.module_from_spec(spec); sys.dont_write_bytecode = True; spec.loader.exec_module(sfx)
SR, time, ease, band, sweep = sfx.SR, sfx.time, sfx.ease, sfx.band, sfx.sweep
OUT = HERE.parents[2] / 'src/assets/music'
EDGE = 0.5
rng = np.random.default_rng(26)

# The tune, one bar per group, eight steps to a bar. "." holds or rests
TUNE = '''G4 .  E4 G4 .  A4 G4 .  | E4 .  .  C4 D4 E4 .  .  | A4 .  G4 A4 .  C5 A4 .  | G4 .  .  E4 D4 .  .  .
        | G4 .  E4 G4 .  A4 G4 .  | E4 .  .  G4 A4 C5 .  .  | D5 .  C5 A4 .  G4 D4 .  | E4 .  D4 C4 .  .  .  .'''
MIDDLE = '''C5 .  .  A4 .  .  F4 .  | G4 .  .  E4 .  .  .  .  | A4 .  .  C5 .  .  D5 .  | E5 .  D5 C5 .  G4 .  .
          | F4 .  A4 .  D5 .  .  .  | G4 .  B4 .  E5 .  .  .  | D5 .  C5 .  A4 .  C5 .  | B4 .  D5 .  G4 .  .  .'''
CHORD = {'C': 'C3 E3 G3', 'Am': 'A2 C3 E3', 'F': 'F2 A2 C3', 'G': 'G2 B2 D3', 'Dm': 'D3 F3 A3', 'Em': 'E3 G3 B3'}
MENU = 'C Am F G C Am F/G C'.split(), 'F C F C Dm Em F G'.split()
GAME = 'Am F Dm G Am F Dm/G Am'.split(), 'F C F Am Dm Em F G'.split()


def hz(note, up=0):
    return 440 * 2 ** (('C D EF G A B'.index(note[0]) + 12 * (int(note[-1]) + 1) + up - 69) / 12)


def bars(tune):
    return [bar.split() for bar in tune.split('|')]


def chords(plan):
    """Each bar as its two halves"""
    return [[CHORD[c].split() for c in (bar.split('/') * 2)[:2]] for bar in plan]


class Loop:
    """A piece of tape joined end to end: a note that rings past the end carries on at the start"""
    def __init__(self, bpm, count, swing):
        self.step, self.swing, self.bars = 60 / bpm / 2, swing, count
        self.n = round(count * 8 * self.step * SR)
        self.x = np.zeros((self.n, 2))

    def at(self, bar, step):
        """step is in eighths and may be a half; swing makes every second eighth late"""
        late = self.swing if step % 2 >= 1 else 0
        return (bar * 8 + step + late) * self.step

    def put(self, sound, bar, step, gain, pan=0, loose=0.004):
        i = int((self.at(bar, step) + rng.uniform(0, loose)) * SR)
        where = (i + np.arange(len(sound))) % self.n
        self.x[where, 0] += sound * gain * np.cos((pan + 1) * np.pi / 4)
        self.x[where, 1] += sound * gain * np.sin((pan + 1) * np.pi / 4)

    def room(self, seconds, amount):
        t = time(seconds)
        for side in (0, 1):
            echo = band(rng.normal(size=len(t)), 300, 4500) * np.exp(-6 * t / seconds)
            echo /= np.sqrt(np.sum(echo ** 2))
            wet = np.fft.irfft(np.fft.rfft(self.x[:, side]) * np.fft.rfft(echo, self.n), self.n)
            self.x[:, side] += wet * amount


# Instruments
def wood(f, s=0.7):
    return sfx.key(f, s)


def bell(f, s=1.1):
    t = time(s)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 5) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 9)) * np.minimum(1, t / 0.002) * ease((s - t) / 0.2)


def string(f, s=0.5, dull=1.0, choke=1.0):
    """A plucked string: every overtone fades, the high ones first"""
    t, x = time(s), 0
    for h in range(1, min(16, int(9000 / f)) + 1):
        x = x + np.sin(2 * np.pi * f * h * t * (1 + 0.0002 * h * h)) * np.sin(np.pi * h * 0.23) / h ** (0.9 + 0.5 * dull) * np.exp(-t * choke * (3.5 + 1.6 * h))
    return x * np.minimum(1, t / 0.002) * ease((s - t) / 0.06)


def bass(f, s):
    t = time(s)
    return (0.42 * np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t) * np.exp(-t * 4) + 0.14 * np.sin(6 * np.pi * f * t) * np.exp(-t * 8)) * np.exp(-t * 2.2) * np.minimum(1, t / 0.006) * ease((s - t) / 0.05)


def kick():
    t = time(0.22)
    return np.sin(sweep(52 + 90 * np.exp(-t * 38))) * np.exp(-t * 17) * ease((0.22 - t) / 0.05)


def snap():
    t = time(0.12)
    return band(rng.normal(size=len(t)), 1300, 3600) * (np.exp(-t * 55) + 0.5 * np.exp(-((t - 0.011) / 0.003) ** 2)) * np.minimum(1, t / 0.001)


def shake(s=0.07):
    t = time(s)
    return band(rng.normal(size=len(t)), 5000, 10000) * np.sin(np.pi * t / s) ** 1.5


def tick(f):
    t = time(0.06)
    return (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 2.6 * t)) * np.exp(-t * 90) * np.minimum(1, t / 0.0008)


def sing(loop, start, tune, play, gain, up=0, pan=0, only=None):
    for b, bar in enumerate(bars(tune)):
        for s, note in enumerate(bar):
            if note != '.' and (only is None or b in only):
                loop.put(play(hz(note, up)), start + b, s, gain * (1 if s % 4 == 0 else 0.82), pan)


def menu():
    m = Loop(104, 32, 0.16)
    plan = chords(MENU[0]) * 2 + chords(MENU[1]) + chords(MENU[0])
    for b, halves in enumerate(plan):
        part, last = b // 8, b % 8 == 7
        for half, notes in enumerate(halves):
            root = hz(notes[0], -12)
            m.put(bass(root * (2 if root < 50 else 1), 0.5), b, half * 4, 0.5)
            if half and not last:
                m.put(bass(hz(notes[2], -12), 0.25), b, 7, 0.26)
            # Off the beat, like a ukulele that is only half awake
            for s in (2, 3) if part != 2 else (2,):
                for i, note in enumerate(notes):
                    m.put(string(hz(note, 12), 0.34, 1.2, 1.6), b, half * 4 + s, 0.24 if s == 2 else 0.13, -0.35 + 0.1 * i, 0.012)
            if part == 2:  # the middle part floats: broken chords instead
                for i, k in enumerate((0, 1, 2, 1)):
                    m.put(wood(hz(notes[k], 24), 0.5), b, half * 4 + i, 0.1, 0.45)
        for s in range(8):
            m.put(shake(), b, s, 0.05 if s % 2 else 0.025, 0.4)
        if part:
            m.put(snap(), b, 2, 0.13, 0.15); m.put(snap(), b, 6, 0.13, 0.15)
        m.put(kick(), b, 0, 0.17); m.put(kick(), b, 4, 0.11)
        if last:  # a bubble closes every part
            m.put(sfx.bubble(420, 980, 0.11), b, 5, 0.16, 0.3); m.put(sfx.bubble(560, 1300, 0.09), b, 6, 0.12, -0.3)
    sing(m, 0, TUNE, wood, 0.48)
    sing(m, 8, TUNE, wood, 0.46); sing(m, 8, TUNE, bell, 0.07, 12, 0.35, (1, 3, 5, 7))
    sing(m, 16, MIDDLE, lambda f: string(f, 0.9, 0.9, 0.6), 0.52, 0, -0.1)
    sing(m, 24, TUNE, wood, 0.36); sing(m, 24, TUNE, lambda f: string(f, 0.6, 1), 0.2, 0, -0.3)
    m.room(0.9, 0.16)
    return m


def game():
    m = Loop(132, 32, 0)
    plan = chords(GAME[0]) * 2 + chords(GAME[1]) + chords(GAME[0])
    for b, halves in enumerate(plan):
        part, last = b // 8, b % 8 == 7
        for half, notes in enumerate(halves):
            low = hz(notes[0], -12); low *= 2 if low < 50 else 1
            for s, k in enumerate((1, 1, 2, 1) if part != 2 else (1, 2, 1, 2)):  # the bass never sits still
                m.put(bass(low * k, 0.2), b, half * 4 + s, 0.44 if s == 0 else 0.3)
            up = [hz(n, 0 if hz(n) > 125 else 12) for n in notes] + [hz(notes[0], 12)]
            for s in range(8):  # sixteenths underneath, the part that hurries you
                if part or b >= 4:
                    m.put(string(up[(0, 2, 1, 3, 2, 1, 3, 2)[s]], 0.16, 1.3, 2.2), b, half * 4 + s / 2, 0.2 if s % 4 == 0 else 0.13, 0.4 if s % 2 else -0.4)
            for i, note in enumerate(notes):  # short chords pushing against the beat
                m.put(string(hz(note, 12), 0.18, 0.7, 2.2), b, half * 4 + 3, 0.19, -0.2 + 0.2 * i, 0.003)
        for s in range(8):
            m.put(tick(1750 if s % 2 == 0 else 1300), b, s, 0.075 if s % 2 == 0 else 0.05, -0.45)  # tick, tock
            m.put(shake(0.045), b, s + 0.5, 0.035, 0.45)
        for beat in range(4):
            m.put(kick(), b, beat * 2, 0.22 if beat % 2 == 0 else 0.16, 0, 0.001)
        m.put(snap(), b, 2, 0.2, 0.1); m.put(snap(), b, 6, 0.2, 0.1)
        if last:  # a run-up into the next part, with a marker swipe
            for i in range(4):
                m.put(snap(), b, 6 + i / 2, 0.07 + 0.035 * i, 0.1)
            m.put(sfx.swipe(4 * m.step), b, 4, 0.05, -0.2)
    keys = lambda f: wood(f, 0.45)
    sing(m, 0, TUNE, keys, 0.5)
    sing(m, 8, TUNE, keys, 0.46); sing(m, 8, TUNE, lambda f: string(f, 0.3, 0.8, 1.5), 0.24, 0, 0.3)
    sing(m, 16, MIDDLE, keys, 0.36); sing(m, 16, MIDDLE, lambda f: string(f, 0.4, 0.7), 0.3, 0, -0.2)
    sing(m, 24, TUNE, keys, 0.46); sing(m, 24, TUNE, lambda f: bell(f, 0.5), 0.05, 12, 0.3)
    m.room(0.5, 0.1)
    return m


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or ['menu', 'game']:
        rng = np.random.default_rng(26)
        m = {'menu': menu, 'game': game}[name]()
        x = m.x - m.x.mean(0)
        x = np.stack([band(x[:, i], 35, 15000) for i in (0, 1)], 1)
        x = np.tanh(x / np.sqrt(np.mean(x ** 2)) * 0.115 * 1.1) / 1.1
        edge = int(EDGE * SR)
        x = np.concatenate([x[-edge:], x, x[:edge]])
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '96k', str(OUT / (name + '.mp3'))],
                       input=(np.clip(x, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
        print(f'{name}: {m.n / SR:.6f} s loop, peak {np.abs(x).max():.2f}')
