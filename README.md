# Inkling

A word search you play live with friends. Pick a theme, share the link, and hunt for words on the same grid.

Create a game, send the link, and up to 8 people play live on any device with a browser. No accounts.

## Start it

You need [Node.js](https://nodejs.org) 22.12 or newer. In this folder:

```
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173. It starts the site, the live server and a database in the `.data` folder, all at once.

## Play with someone

**On this computer.** Create a game in a normal window, then open its link in a private window. Two normal windows count as the same person.

**With a phone on your Wi-Fi.** When it starts, the server also prints a "Same Wi-Fi" address, such as http://192.168.0.20:5173. Open that address on your computer too, so the share link works for others, and create the game there. If the phone cannot reach it, allow Node.js through your computer's firewall for private networks.

**With practice friends.** They join your room, wave their cursors about and find words:

```
npm run friends -- k7tqmz 3              3 friends in room k7tqmz (1 to 7)
npm run friends -- k7tqmz 7 --every 2    a word every 2 seconds
npm run friends -- k7tqmz 3 --every 0    they only look around
```

## The database

No setup or account needed: `npm run dev` makes a real Postgres database in the `.data` folder. Only one program can use it at a time, so stop the server before `npm run db:setup`.

```
npm run db:setup    create or update it without starting the server
npm run db:demo     play one sample game through the rules and print the score
npm test            check the grids, every game rule and the live server
```

To use your own Postgres 15 or newer, such as Supabase, copy `.env.example` to `.env`, fill in `DATABASE_URL`, and start the server. Or paste [database/inkling.sql](database/inkling.sql) into its SQL editor. Do one or the other, not both.

For Neon, `neon link` and `neon env pull` write `DATABASE_URL` to `.env.local`, which is read before `.env`. Remove `.env.local` to go back to the local database.

## What is in here

```
src/            the app: screens, animation engines, shared code
server/         the live server: site, API and live connection
database/       tables, rules and starter words, as SQL
tests/          checks for the grids, the rules and the server
docs/           design readme, game rules, database guide
design/         the original design canvas
CLAUDE.md       what Claude Code needs to know to continue
```

- [docs/DESIGN.md](docs/DESIGN.md): colors, type, motion and each screen
- [docs/GAME.md](docs/GAME.md): how the game works, and what is still undecided
- [docs/DATABASE.md](docs/DATABASE.md): tables and functions

## Put it online

It needs a host that keeps one Node server running and supports WebSockets. A static host is not enough.

```
npm ci && npm run build     once, when it is deployed
npm start                   keeps running
```

| Setting | For |
|---|---|
| `PORT` | The port to listen on. Most hosts set it |
| `DATABASE_URL` | A Postgres database. Without it, rooms are kept in `.data/`, which needs a disk that survives a restart |
| `TRUST_PROXY=1` | Set it when the host puts a proxy in front, as most do, so the limit on guessing codes counts visitors and not the proxy. On Render, which sets `RENDER` itself, the visitor is read from `cf-connecting-ip` |
| `SITE_URL` | The public address. Only needed if the host changes the `Host` header |

If the host asks for a health check path, give it `/api/health`. It answers 200 with `{"ok":true}` while the server runs.

Run exactly one copy: open rooms live in its memory. A restart is fine, because everyone reconnects and carries on.

## Licenses

Manrope and Grandstander are under the SIL Open Font License; the texts are beside the fonts in `src/assets/fonts/`. GSAP uses its own [standard license](https://gsap.com/standard-license). React, three.js and Vite are MIT.
