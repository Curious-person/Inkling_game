import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LETTERS, WORDS, reverse } from '../src/lib/how-board.js';

const read = ({ r, c, dr, dc, len }) => Array.from({ length: len + 1 }, (_, i) => LETTERS[r + dr * i]?.[c + dc * i]).join('');

test('the words marked in How to play are in its letters, and in the Animals theme', () => {
  const { Animals } = JSON.parse(readFileSync(new URL('../src/data/words.json', import.meta.url), 'utf8'));
  for (const [text, word] of Object.entries(WORDS)) {
    assert.equal(read(word), text);
    assert.equal(read(reverse(word)), [...text].reverse().join(''));
    assert.ok(Animals.includes(text));
  }
});
