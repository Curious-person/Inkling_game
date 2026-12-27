/* "npm run dev": runs the server and starts it again when its files change. The old one has to close first,
   because only one program at a time can have the PGlite database open. Vite handles changes to the screens. */
import { fork } from 'node:child_process';
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
let child, timer, again = false, ending = false;
function start() {
  again = false; child = fork(at('./index.js'), ['--dev']);
  child.on('exit', () => { child = null; if (ending) process.exit(); if (again) start(); else console.log('The server stopped. It starts again when a file changes.'); });
}
function restart(file) {
  if (!/\.(js|sql)$/.test(file ?? '')) return;
  clearTimeout(timer); timer = setTimeout(() => { console.log(`${file} changed, starting again`); if (child) { again = true; child.send('stop'); } else start(); }, 150);
}
for (const folder of ['./', '../database/migrations/']) watch(at(folder), (_, file) => restart(file));
watch(at('../src/lib/'), (_, file) => { if (file === 'board.js') restart(file); });
watch(at('../scripts/'), (_, file) => { if (file === 'db.js') restart(file); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { ending = true; if (child) { try { child.send('stop'); } catch { /* it got the signal too */ } } else process.exit(); });
start();
