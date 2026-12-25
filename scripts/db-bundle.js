/* Joins the migrations into database/inkling.sql, to paste into a SQL editor or run with psql */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../database/', import.meta.url), names = readdirSync(new URL('migrations/', root)).filter((f) => f.endsWith('.sql')).sort();
const parts = names.map((f) => `-- ===== ${f} =====\n${readFileSync(new URL('migrations/' + f, root), 'utf8')}insert into schema_migrations (name) values ('${f}');\n`);
export const bundle = `-- The whole Inkling database in one file, for an empty Postgres 15 or newer.\n-- Made by "npm run db:bundle" from database/migrations. Edit those, not this.\n\nbegin;\ncreate table schema_migrations (name text primary key, applied_at timestamptz not null default now());\nalter table schema_migrations enable row level security;\n\n${parts.join('\n')}commit;\n`;
if (process.argv[1]?.endsWith('db-bundle.js')) { writeFileSync(new URL('inkling.sql', root), bundle); console.log(`Wrote database/inkling.sql from ${names.length} migrations`); }
