import assert from 'node:assert/strict';
import test from 'node:test';
import WORDS from '../src/data/words.json' with { type: 'json' };
import { buildBoard } from '../src/lib/board.js';

const spell = (b, w) => [...w.text].map((_, k) => b.letters[(w.r + w.dr * k) * b.size + w.c + w.dc * k]).join('');

test('every theme fits every grid size, with each word where it says it is', () => {
  for (const [theme, words] of Object.entries(WORDS)) for (const [size, count] of [[10, 8], [12, 12], [15, 18]]) {
    const b = buildBoard(words.slice(0, count), size, 99);
    assert.equal(b.letters.length, size * size, theme);
    assert.deepEqual(b.words.map((w) => spell(b, w)), words.slice(0, count), theme);
  }
});

test('the same seed gives the same grid, and another seed a different one', () => {
  const w = WORDS.Ocean.slice(0, 12);
  assert.deepEqual(buildBoard(w, 12, 5), buildBoard(w, 12, 5));
  assert.notDeepEqual(buildBoard(w, 12, 5).letters, buildBoard(w, 12, 5000).letters);
});

test('no word hides inside another, forwards or backwards', () => {
  for (const words of Object.values(WORDS)) for (const a of words) for (const b of words) if (a !== b) assert.ok(!b.includes(a) && !b.includes([...a].reverse().join('')), `${a} is inside ${b}`);
});
