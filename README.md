# Inkling

A word search you play live with friends. Pick a theme, share the link, and hunt for words on the same grid.

**Where it stands:** all five screens run and link together, and the database holds the real game rules with tests. They are **not connected yet**. The friends you see are simulated, and nothing you do on a screen is saved. The missing piece is a live server between the two; [CLAUDE.md](CLAUDE.md) says how it should fit.

## Start it

You need [Node.js](https://nodejs.org) 22.12 or newer. In this folder:

```
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173.

## Look around

| Screen | Address | Try |
|---|---|---|
| Home | `#/` | Drag the pen over the name |
| Setup | `#/setup` | Five steps, then Create game |
| Lobby | `#/lobby` | Friends arrive after a few seconds, then Continue |
| Game | `#/game` | Drag across the letters |
| Results | `#/results` | Badge first, leaderboard after 5 seconds |

To jump to a state, add it to the address:

- `#/lobby?guests=7` shows a full room, and `#/lobby?afterOneMinute=yes` shows the Cancel button.
- `#/game?guests=7`, or `#/game?timeLeft=last 30 seconds`.
- `#/results?winner=a guest`. The others are `a tie`, `co-op team` and `co-op, time ran out`.

## The database

No setup or account needed. This makes a real Postgres database in the `.data` folder:

```
npm run db:setup    create it, with 8 themes and 144 words
npm run db:demo     play one sample game through the rules and print the score
npm test            check the word grids and every game rule
```

To use your own Postgres 15 or newer, such as Supabase, copy `.env.example` to `.env`, fill in `DATABASE_URL`, and run `npm run db:setup` again. Or paste [database/inkling.sql](database/inkling.sql) into its SQL editor. Do one or the other, not both.

## What is in here

```
src/            the app: screens, animation engines, shared data
database/       tables, rules and starter words, as SQL
tests/          checks for the grids and the rules
docs/           design readme, game rules, database guide
design/         the original design canvas
CLAUDE.md       what Claude Code needs to know to continue
```

- [docs/DESIGN.md](docs/DESIGN.md): colors, type, motion and each screen
- [docs/GAME.md](docs/GAME.md): how the game works, and what is still undecided
- [docs/DATABASE.md](docs/DATABASE.md): tables and functions

## Put it online

`npm run build` writes a plain website to `dist/` that any static host can serve. It will be the prototype, with simulated friends, until the live server exists.

## Licenses

Manrope and Grandstander are under the SIL Open Font License; the texts are beside the fonts in `src/assets/fonts/`. GSAP uses its own [standard license](https://gsap.com/standard-license). React, three.js and Vite are MIT.
