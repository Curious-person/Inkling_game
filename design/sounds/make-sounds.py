"""Makes every sound effect in the game. Everything is drawn from scratch except the clapping under the win cheer,
which is applause.mp3 beside this file (CC0, see docs/DESIGN.md).

    python3 design/sounds/make-sounds.py        needs numpy and ffmpeg

Writes src/assets/sounds/*.mp3. The palette is a marker, paper, bubbles and wooden keys; the crowd is made of small
cartoon voices. Nothing here is music: no tune, no beat, nothing over four seconds."""
import pathlib, subprocess, sys
import numpy as np

SR = 44100
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parents[2] / 'src/assets/sounds')
rng = np.random.default_rng(33)  # the same sounds every time

time = lambda s: np.arange(int(s * SR)) / SR
ease = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
sweep = lambda f: 2 * np.pi * np.cumsum(f) / SR


def band(x, low, high):
    """Keep the part of a sound between two pitches, with soft edges"""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    keep = 1 / np.sqrt(1 + (low / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / high) ** 6)
    return np.fft.irfft(np.fft.rfft(x) * keep, len(x))


def put(out, x, at, gain=1, pan=0):
    """Add a mono sound to a stereo one. pan: -1 left, 1 right"""
    i = int(at * SR)
    x = x[:max(0, len(out) - i)]
    out[i:i + len(x), 0] += x * gain * np.cos((pan + 1) * np.pi / 4)
    out[i:i + len(x), 1] += x * gain * np.sin((pan + 1) * np.pi / 4)


def room(x, seconds, amount):
    """A small room around a stereo sound"""
    t, n = time(seconds), len(x) + int(seconds * SR)
    out = np.zeros((n, 2))
    for side in (0, 1):
        echo = band(rng.normal(size=len(t)), 250, 5000) * np.exp(-6 * t / seconds)
        echo /= np.sqrt(np.sum(echo ** 2))
        wet = np.fft.irfft(np.fft.rfft(x[:, side], n) * np.fft.rfft(echo, n), n)
        out[:, side] = wet * amount
        out[:len(x), side] += x[:, side]
    return out


def key(f, s=0.5):
    """A wooden key, struck softly"""
    t = time(s)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.28 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 22) + 0.1 * np.sin(2 * np.pi * f * 9.5 * t) * np.exp(-t * 60)
    return x * np.minimum(1, t / 0.002) * ease((s - t) / 0.05)


def bubble(low, high, s=0.12):
    """A bloop: pitch jumps up as the bubble closes"""
    t = time(s)
    return np.sin(sweep(low + (high - low) * (t / s) ** 1.7)) * np.minimum(1, t / 0.006) * ease((s - t) / (s * 0.6))


def swipe(s=0.2):
    """A marker dragged across paper: a rising hiss with a little squeak in it"""
    t, noise = time(s), rng.normal(size=int(s * SR))
    k = t / s
    hiss = band(noise, 1500, 4000) * (1 - k) + band(noise, 3000, 9000) * k
    squeak = np.sin(sweep(1500 + 900 * k + 40 * np.sin(2 * np.pi * 38 * t))) * 0.16
    return (hiss * 0.8 + squeak) * np.sin(np.pi * k ** 0.7) ** 1.2


def pop(s=0.16):
    """A party popper: a crack on top of a small thump"""
    t = time(s)
    return band(rng.normal(size=len(t)), 700, 9000) * np.exp(-t * 85) * 1.3 + np.sin(sweep(90 + 260 * np.exp(-t * 45))) * np.exp(-t * 28) * 0.9


def flutter(out, start, s, count):
    """Scraps of paper falling"""
    for _ in range(count):
        at = start + s * rng.beta(1.2, 2.6)
        t = time(rng.uniform(0.006, 0.022))
        tick = band(rng.normal(size=len(t) + 400), 2500, 9500)[:len(t)] * np.hanning(len(t))
        put(out, tick, at, rng.uniform(0.05, 0.3) * (1 - 0.7 * (at - start) / s), rng.uniform(-0.9, 0.9))


# What a mouth does while shouting "yay": (how far through, first three resonances in Hz)
YAY = [(0, 290, 2250, 3000), (0.07, 330, 2200, 2950), (0.2, 720, 1750, 2600), (0.55, 640, 1950, 2650), (1, 430, 2250, 2850)]


def shout(mouth, f0, s, size, tune):
    """One cartoon voice. size above 1 is a smaller person; tune is the pitch over time, as (part, times f0)"""
    t, k = time(s), np.linspace(0, 1, int(s * SR))
    slow = np.interp(np.arange(0, len(t) + 2048, 1024), np.arange(0, len(t) + 4096, 4096), rng.normal(size=len(np.arange(0, len(t) + 4096, 4096))))
    drift = np.interp(np.arange(len(t)), np.arange(0, len(t) + 2048, 1024)[:len(slow)], slow)
    f = f0 * np.interp(k, *zip(*tune)) * (1 + 0.012 * drift + 0.014 * np.sin(2 * np.pi * rng.uniform(5, 7) * t + rng.uniform(0, 6)) * ease(k * 3))
    turn = sweep(f)
    grid = np.arange(0, len(t), 256)
    parts, freq = np.array(mouth), f[grid]
    peaks = [np.interp(k[grid], parts[:, 0], parts[:, i]) * size for i in (1, 2, 3)]
    x = np.zeros(len(t))
    for h in range(1, int(8500 / f0) + 1):
        at = freq * h
        level = sum(g / (1 + ((at - p) / w) ** 2) for p, w, g in zip(peaks, (95, 130, 190), (1, 0.75, 0.42))) + 0.015
        level = level * h ** -0.55 * (at < 11000)
        x += np.sin(turn * h + rng.uniform(0, 6.28)) * np.interp(np.arange(len(t)), grid, level)
    breath = band(rng.normal(size=len(t)), 1500 * size, 6000) * 0.035
    return (x + breath) * ease(t / 0.05) * ease((s - t) / (s * 0.35)) * (1 + 0.06 * drift)


def recording(name, s):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(pathlib.Path(__file__).with_name(name)), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4')[:int(s * SR)]


def womp(f, s, wobble=0):
    """A sleepy cartoon horn: dull, then open, then dull again, sagging as it goes"""
    t = time(s)
    k = t / s
    pitch = f * (1 - 0.055 * k ** 2) * (1 + wobble * 0.03 * np.sin(2 * np.pi * 5.2 * t) * ease(k * 2.5))
    turn, wah = sweep(pitch), np.sin(np.pi * np.clip(k * 1.15, 0, 1)) ** 0.8 * (1 + wobble * 0.3 * np.sin(2 * np.pi * 5.2 * t))
    x = sum(np.sin(turn * h) / h ** 0.7 * np.exp(-((f * h) / (380 + 1150 * wah)) ** 2) for h in range(1, 14))
    return x * ease(t / 0.035) * ease((s - t) / (s * 0.3))


def count(step):
    out = np.zeros((int(0.6 * SR), 2))
    put(out, bubble(260 * step, 620 * step), 0, 0.55)
    put(out, key(523.25 * step), 0.045, 0.8)
    return room(out, 0.25, 0.12)


def go():
    out = np.zeros((int(1.0 * SR), 2))
    put(out, bubble(300, 1250, 0.17), 0, 0.5)
    put(out, swipe(0.24), 0.02, 0.22, -0.2)
    for f, pan in ((783.99, -0.25), (1046.5, 0.25), (1318.5, 0)):
        put(out, key(f, 0.8), 0.1, 0.5, pan)
    return room(out, 0.35, 0.16)


def found():
    out = np.zeros((int(1.05 * SR), 2))
    put(out, swipe(0.17), 0, 0.42, -0.3)
    for i, f in enumerate((783.99, 987.77, 1174.66, 1567.98)):
        put(out, key(f, 0.6), 0.11 + i * 0.062, 0.55 + 0.1 * i, -0.3 + 0.2 * i)
    put(out, bubble(700, 1900, 0.08), 0.34, 0.22, 0.4)
    return room(out, 0.35, 0.16)


def friend():
    out = np.zeros((int(0.6 * SR), 2))
    put(out, bubble(330, 760, 0.1), 0, 0.45, 0.2)
    put(out, key(587.33, 0.45), 0.05, 0.5, 0.2)
    return room(out, 0.25, 0.12)


def confetti():
    # results.js throws once from the badge, then from both lower corners 0.55 s later
    out = np.zeros((int(2.5 * SR), 2))
    put(out, pop(), 0, 1)
    put(out, pop(), 0.55, 0.7, -0.8)
    put(out, pop(), 0.6, 0.7, 0.8)
    flutter(out, 0.05, 1.7, 130)
    flutter(out, 0.62, 1.8, 170)
    return room(out, 0.4, 0.14)


def win():
    # Fifteen voices and no more: a bigger crowd of drawn voices blurs into an engine noise
    s = 3.5
    out = np.zeros((int(s * SR), 2))
    for _ in range(15):
        up = rng.uniform(1.08, 1.3)
        tune = [(0, 0.8), (0.18, up), (0.5, up * 1.03), (1, 0.8)]
        put(out, shout(YAY, rng.uniform(300, 430), rng.uniform(1.3, 2.4), rng.uniform(1.05, 1.32), tune), abs(rng.normal(0, 0.1)), rng.uniform(0.5, 1), rng.uniform(-0.8, 0.8))
    for side in (0, 1):
        out[:, side] += 1.5 * band(out[:, side], 1200, 5500)
    loud, hands = lambda x: np.sqrt(np.mean(x ** 2)), recording('applause.mp3', s)
    out = out / loud(out) + 0.35 * hands[:, None] / loud(hands)
    return out * ease((s - time(s)) / 1.3)[:, None]


def loss():
    out = np.zeros((int(2.35 * SR), 2))
    for f, at, s, wobble in ((311.13, 0, 0.3, 0), (293.66, 0.36, 0.3, 0), (277.18, 0.72, 1.05, 1)):
        put(out, womp(f, s, wobble), at, 0.8, -0.1)
    for i, at in enumerate((1.72, 1.86, 1.97)):  # the octopus sinks
        put(out, bubble(300 - 40 * i, 520 - 60 * i, 0.09), at, 0.4 - 0.08 * i, 0.3 * i - 0.3)
    return room(out, 0.35, 0.16)


SOUNDS = {'count-3': lambda: count(1), 'count-2': lambda: count(1.1225), 'count-1': lambda: count(1.2599), 'go': go,
          'found': found, 'friend': friend, 'confetti': confetti, 'win': win, 'loss': loss}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name, make in SOUNDS.items():
        x = make()
        x = x / np.max(np.abs(x)) * 0.8
        raw = (x * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '128k', str(OUT / (name + '.mp3'))], input=raw, check=True)
        print(f'{name:9} {len(x) / SR:.2f} s')
