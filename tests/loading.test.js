import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8');

test('the loading screen draws the same octopus as the logo', () => {
  const logo = read('favicon.svg'), loading = read('loading.js');
  const shapes = [...logo.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(shapes.length, 5);
  for (const d of shapes) assert.ok(loading.includes(`'${d}'`), `loading.js is missing ${d}`);
  for (const color of new Set(logo.match(/#[0-9a-f]{6}/g))) assert.ok(loading.includes(color), `loading.js is missing ${color}`);
});
