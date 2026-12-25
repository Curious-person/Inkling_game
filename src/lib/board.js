import WORDS from '../data/words.json' with { type: 'json' };

// Letter runs that must not appear by chance
const AVOID = /ASS|FUC|FUK|SHIT|CUM|TIT|SEX|CUNT|COCK|DICK|FAG|NIG|SLUT|WHOR|PISS|RAPE|KKK|NAZI|ANUS|PORN/;

/* Hides the words in a grid of random letters. The same words, size and seed always give the same grid.
   Returns { size, letters, words: [{ text, r, c, dr, dc }] } with letters row by row. */
export function buildBoard(words, size, first = 7) {
  const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1]];
  for (let seed = first; ; seed++) {
    const last = seed > first + 400; // never hang on a word list that cannot pass every check
    let s = seed * 7919; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }, pick = n => Math.floor(rnd() * n);
    const g = Array(size * size).fill(''), placed = [];
    const ok = [...words].sort((a, b) => b.length - a.length).every((w, i) => {
      for (let t = 0; t < 300; t++) {
        const [dr, dc] = DIRS[(i + (t >> 5)) % 4], n = w.length - 1, r = dr < 0 ? n + pick(size - n) : pick(size - dr * n), c = pick(size - dc * n);
        const at = [...w].map((_, k) => (r + dr * k) * size + c + dc * k);
        // Words may cross on a shared letter, but not lie along each other
        if (at.filter(p => g[p]).length > 1 || at.some((p, k) => g[p] && g[p] !== w[k])) continue;
        at.forEach((p, k) => { g[p] = w[k]; }); placed.push({ text: w, r, c, dr, dc }); return true;
      }
      return false;
    });
    if (!ok) continue;
    const mine = g.map(Boolean), fill = 'ABCDEFGHIKLMNOPRSTUVWY';
    const lines = () => { const out = []; for (const [dr, dc] of DIRS) for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { const pr = r - dr, pc = c - dc; if (pr >= 0 && pr < size && pc >= 0 && pc < size) continue; let l = ''; for (let y = r, x = c; y >= 0 && y < size && x < size; y += dr, x += dc) l += g[y * size + x]; if (l.length > 2) out.push(l, [...l].reverse().join('')); } return out; };
    for (let t = 0; t < 40; t++) {
      mine.forEach((m, p) => { if (!m) g[p] = fill[pick(fill.length)]; });
      const all = lines();
      // The hidden words themselves may hold a flagged run, as PASSPORT does
      const clean = l => words.reduce((q, w) => q.replace(w, '-').replace([...w].reverse().join(''), '-'), l);
      if (last || !all.some(l => AVOID.test(clean(l))) && words.every(w => all.filter(l => l.includes(w)).length === 1)) return { size, letters: g, words: words.map(w => placed.find(p => p.text === w)) };
    }
  }
}

/* The sample grid the prototype shows for a theme */
export const board = (theme, size, count) => buildBoard((WORDS[theme] || WORDS.Animals).slice(0, count), size);
