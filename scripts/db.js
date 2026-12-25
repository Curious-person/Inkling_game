import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const DIR = at('../database/migrations/');

/* One small interface over both databases:
   - no DATABASE_URL: PGlite, a real Postgres that runs inside Node and saves to .data/
   - DATABASE_URL set: that Postgres server
   Pass { memory: true } for an empty, throwaway database. */
export async function connect({ memory = false } = {}) {
  try { process.loadEnvFile(at('../.env')); } catch { /* no .env file is fine */ }
  const url = !memory && process.env.DATABASE_URL;
  if (url) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    return { where: 'your Postgres server', query: async (sql, args) => (await client.query(sql, args)).rows, run: (sql) => client.query(sql), close: () => client.end() };
  }
  if (!memory) mkdirSync(at('../.data/'), { recursive: true });
  const lite = await PGlite.create(memory ? undefined : at('../.data/inkling'));
  return { where: memory ? 'memory' : '.data/inkling', query: async (sql, args) => (await lite.query(sql, args)).rows, run: (sql) => lite.exec(sql), close: () => lite.close() };
}

/* Applies each migration once, in order. A file that fails leaves nothing behind */
export async function migrate(db) {
  await db.run('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now()); alter table schema_migrations enable row level security;');
  const done = new Set((await db.query('select name from schema_migrations')).map((r) => r.name)), fresh = readdirSync(DIR).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
  for (const f of fresh) {
    try { await db.run(`begin;\n${readFileSync(DIR + f, 'utf8')}\ninsert into schema_migrations (name) values ('${f}');\ncommit;`); } catch (e) { await db.run('rollback'); throw new Error(`${f}: ${e.message}`, { cause: e }); }
  }
  return fresh;
}
