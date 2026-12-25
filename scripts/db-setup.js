import { connect, migrate } from './db.js';

const db = await connect();
const added = await migrate(db);
const [n] = await db.query('select (select count(*) from themes)::int as themes, (select count(*) from words)::int as words, (select count(*) from rooms)::int as rooms');
console.log(added.length ? `Applied ${added.join(', ')}` : 'Already up to date');
console.log(`Database ready in ${db.where}: ${n.themes} themes, ${n.words} words, ${n.rooms} rooms`);
await db.close();
