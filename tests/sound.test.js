import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const at = (path) => new URL('../' + path, import.meta.url);

test('every sound has a file and a level', () => {
  const files = readdirSync(at('src/assets/sounds')).map((f) => f.replace('.mp3', '')).sort();
  const levels = readFileSync(at('src/engines/sound.js'), 'utf8').match(/const LEVEL = \{(.+?)\}/)[1].split(',').map((s) => s.split(':')[0].trim().replaceAll("'", '')).sort();
  assert.deepEqual(files, levels);
});

test('every music track has a loop length', () => {
  const files = readdirSync(at('src/assets/music')).map((f) => f.replace('.mp3', '')).sort();
  const loops = readFileSync(at('src/engines/sound.js'), 'utf8').match(/const LOOP = \{(.+?)\}/)[1].split(',').map((s) => s.split(':')[0].trim()).sort();
  assert.deepEqual(files, loops);
});
