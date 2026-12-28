import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const DIR = at('../database/migrations/'), LOCK = at('../.data/in-use');

/* One small interface over both databases:
   - no DATABASE_URL: PGlite, a real Postgres that runs inside Node and saves to .data/
   - DATABASE_URL set: that Postgres server, through a pool that replaces dropped connections
   Pass { memory: true } for an empty, throwaway database. */
export async function connect({ memory = false } = {}) {
  // The first value wins, so .env.local, where the Neon CLI writes, goes before .env
  for (const file of ['../.env.local', '../.env']) try { process.loadEnvFile(at(file)); } catch { /* no such file is fine */ }
  const url = !memory && process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000, keepAlive: true });
    pool.on('error', (e) => console.error('A database connection dropped:', e.message)); // the pool opens a new one when it is needed
    // Several statements at once, on one connection, so a failed migration is rolled back where it ran
    const run = async (sql) => {
      const client = await pool.connect();
      try { await client.query(sql); } catch (e) { await client.query('rollback').catch(() => {}); throw e; } finally { client.release(); }
    };
    return { where: 'your Postgres server', query: async (sql, args) => (await pool.query(sql, args)).rows, run, close: () => pool.end() };
  }
  if (!memory) { mkdirSync(at('../.data/'), { recursive: true }); lock(); }
  const lite = await PGlite.create(memory ? undefined : at('../.data/inkling'));
  return { where: memory ? 'memory' : '.data/inkling', query: async (sql, args) => (await lite.query(sql, args)).rows, run: (sql) => lite.exec(sql), close: async () => { await lite.close(); if (!memory) rmSync(LOCK, { force: true }); } };
}

// Two programs in the same PGlite folder would damage it
function lock() {
  let other = 0;
  try { other = Number(readFileSync(LOCK, 'utf8')); } catch { /* not in use */ }
  if (other && other !== process.pid && alive(other)) throw new Error(`The database in .data is in use by another program (process ${other}). Stop "npm run dev" or "npm start" first. If neither is running, delete .data/in-use.`);
  writeFileSync(LOCK, String(process.pid));
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* Applies each migration once, in order. A file that fails leaves nothing behind */
export async function migrate(db) {
  await db.run('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now()); alter table schema_migrations enable row level security;');
  const done = new Set((await db.query('select name from schema_migrations')).map((r) => r.name)), fresh = readdirSync(DIR).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
  for (const f of fresh) {
    try { await db.run(`begin;\n${readFileSync(DIR + f, 'utf8')}\ninsert into schema_migrations (name) values ('${f}');\ncommit;`); } catch (e) { await db.run('rollback'); throw new Error(`${f}: ${e.message}`, { cause: e }); }
  }
  return fresh;
}
