/* Starts everything on one address: the site, the API and the live connection. "npm start" serves dist/;
   "npm run dev" comes through dev.js and serves the source through Vite. */
import { networkInterfaces } from 'node:os';
import { connect, migrate } from '../scripts/db.js';
import { createApp } from './app.js';
import { builtSite, devSite } from './site.js';

const dev = process.argv.includes('--dev');
let db;
try {
  const site = dev ? devSite() : builtSite();
  db = await connect(); // reads .env.local and .env too
  const added = await migrate(db); if (added.length) console.log(`Applied ${added.join(', ')}`);
  const app = createApp({ db, site });
  await site.attach?.(app.server);
  const port = await app.listen(Number(process.env.PORT) || 5173, process.env.HOST);
  const wifi = Object.values(networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal).map((n) => `http://${n.address}:${port}`);
  console.log(`Inkling is running. Database: ${db.where}\n  This computer:  http://localhost:${port}${wifi.length ? `\n  Same Wi-Fi:     ${wifi.join('  or  ')}` : ''}`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return; stopping = true;
    setTimeout(() => process.exit(1), 8000).unref();
    await app.close(); await site.close?.(); await db.close(); process.exit(0);
  };
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, stop);
  process.on('message', (m) => { if (m === 'stop') stop(); });
  if (process.send) process.on('disconnect', stop); // dev.js is gone
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Port ${e.port} is in use. Stop the other program, or set PORT in .env to another number.` : e.message);
  await db?.close().catch(() => {});
  process.exit(1);
}
