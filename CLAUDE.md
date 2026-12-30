# CLAUDE.md

Guidance for Claude Code when working in this repository.

Inkling is a live word search for 2 to 8 friends. One Node server serves the site, a small API and a live connection. The rules are SQL functions, and only the server calls them.

## Commands

```
npm run dev                                  site, API and live connection on http://localhost:5173, restarts itself
npm run build                                build to dist/
npm start                                    the same server with the built site (PORT, DATABASE_URL)
npm run friends -- k7tqmz 3                  3 practice friends join that room and play. Development only
npm test                                     all tests (throwaway in-memory Postgres, about 15 seconds)
node --test tests/database.test.js           one file
node --test --test-name-pattern "tie" tests/database.test.js   one test
npm run db:setup                             apply new migrations (.data/, or DATABASE_URL)
npm run db:demo                              play a sample game through the SQL and print it
npm run db:bundle                            rebuild database/inkling.sql after changing a migration
```

There is no linter or type checker.

## Read first

- `docs/DECISIONS.md`: what was decided and why. Do not reopen a settled decision unless asked, and add new ones there.
- `docs/GAME.md`: rules, flow, undecided questions. Do not settle an undecided question without asking.
- `docs/DESIGN.md`: before changing anything visible.
- `docs/DATABASE.md`: before touching SQL.

## How it fits together

**Server**

- `server/index.js` starts everything on one address. `dev.js` runs it for `npm run dev` and restarts it, closing the old one first because PGlite allows one program at a time. `.data/in-use` guards that.
- `server/app.js` is the HTTP API and the WebSocket at `/live`. The list of messages is at the top. It checks every message; the player comes from the connection, never from an id in a message.
- `server/room.js` is one open room: who is connected, and everything they are told. `room.run()` handles requests one at a time per room, so everybody hears changes in the same order. Cursors skip that line and are never stored.
- `server/site.js` serves `dist/`, or Vite in development. Any address without a file is the app, so `/k7tqmz` works.
- Open rooms live in this one process's memory. Running two copies of the server at once would split a room.
- `scripts/db.js` gives one interface over PGlite (default) and a Postgres pool (`DATABASE_URL`).

**Browser**

- `src/App.jsx` picks the screen. `/k7tqmz` is a room and `/#/setup` a screen of the site; `src/lib/route.js` tells them apart and takes the code out of the address when a `#/` link is clicked in a room.
- `src/lib/live.js` is the connection: state, reconnecting, the server's clock, claims and cursors. Use `live.now()` for anything timed, never `Date.now()`.
- `src/screens/Room.jsx` owns it and shows `Guest`, `Lobby`, `Game`, `Results` or `Trouble`, as the server's state says. It also shows the short messages and "Reconnecting".
- `src/screens/` has one component and one CSS file per screen. In the class components `renderVals()` works out everything the markup shows; `render()` only places it as `v.something`.
- `src/engines/` holds the canvas, cursor and three.js work, with no React inside. A screen mounts an engine on real elements in `componentDidMount` and must destroy it on unmount. `follow.js` smooths other people's cursors.
- Cursor places are relative: to the radar's center and radius in the lobby, and in letters in the game. Never pixels.
- `src/lib/me.js` keeps the browser's secret and the last nickname and picture.
- `src/lib/board.js` builds the letter grid, on the server only: `buildBoard(words, size, seed)` always gives the same result for the same input.
- `src/data/words.json` is the word pool, used by the tests. `003_starter_data.sql` has the same words, and a test fails if they differ.
- `src/lib/Brand.jsx` is the logo in every header. It shows `public/favicon.svg`, which is also the tab icon.
- `public/loading.js` is the loading screen. It runs before the bundle, so it has no imports. Home is built behind it and calls `onReady` once its pen is drawn; every other screen starts after it, and `Ready` in `App.jsx` tells it to leave. If a screen cannot load or crashes, `fail()` shows a message with a Try again button. It repeats the shapes in `public/favicon.svg`; a test fails if they differ.
- `src/engines/sound.js` plays the sound effects and music. Each screen asks for its track when it mounts; asking for the one already on changes nothing. Browsers block sound until the first click or key press, so a refreshed page is silent at first.
- `src/lib/HowDemo.jsx` draws the How to play demos and `src/engines/how-demo.js` moves them. If Setup, the lobby, the game or the results change their look or rules, check them too. Pass `at={2.5}` to hold one at that second. `src/lib/how-board.js` has their letters, and a test fails if a word is not in them.
- `src/lib/JoinGame.jsx` is the Join a game window, and `src/engines/join-octopus.js` its animation.

## Has to stay true

- A word's place goes to browsers only after somebody found it. `tests/live.test.js` checks every message.
- A browser's secret (`p_token`) goes only to the server: never into a link, a log or a message to others.
- The server decides everything: who is host, who found a word, when a game starts and ends.

## Conventions

- Names and on-screen text are plain and short. No jargon, and exclamation marks are rare.
- GSAP for motion, except the loading screen. Every animation needs a calm version for `prefers-reduced-motion`.
- Layout is in inline styles; the CSS files hold only what inline cannot do (breakpoints, hover, focus). That is why they use `!important`.
- Color is never the only signal: a finder's name or place is always written too.
- Rules belong in SQL functions with a test, not in screens or the server.
- Leave `001` to `004` alone once a database with real data exists, and add `005_...sql` and up. Run `npm run db:bundle` after any change.

## Things that have gone wrong

- React ignores `!important` in inline styles. It has to go in the CSS file.
- No `StrictMode`: it mounts everything twice in development, and engines start on mount. `this.gone` marks a screen as unmounted for good.
- No word in a theme may contain another, forwards or backwards. BLOSSOM backwards contains MOSS, and the grid builder could never finish. A test covers this.
- `board.js` rejects grids that spell something rude by accident. The hidden words themselves are exempt, because PASSPORT and COMPASS would trip it.
- People arriving or leaving must not remount `Game` or `Results`. `Room` keys them by game id.
- `crypto.randomUUID` and the clipboard are missing on plain http, which is what a phone on your Wi-Fi uses. The code has a way around both.
- A phone has no cursor until it is touched, so in the lobby everyone rests on a ring until they move.
- A closing connection can finish after its player is already back. `room.gone()` only counts if that connection still holds the place.
- In the lobby, ink must not use the multiply blend: guest colors turn muddy on the red radar.
- Pictures sit on the side of the cursor facing away from the center. Test with 7 practice friends.
- The timer must stay on screen in short windows. Check 1280 × 640.
- `touch-action: none` stops a phone from scrolling. Only the game grid may have it. Home and Lobby use `src/engines/hold.js` instead: hold to draw, swipe to scroll. Home once had it on the whole page, and phones could not scroll.
- The home page pen needs WebGL. Without it the page still has to work.

## Checking a change

Two windows of one browser count as the same person, so use a normal and a private window, or `npm run friends`.

Open the screen at 1440 × 900, 820 × 1180 and 390 × 844, with 1 and 7 practice friends, and with reduced motion on. Nothing may scroll sideways. Then play once from `#/setup` through to Play again, refresh in the middle, and restart the server in the middle.
