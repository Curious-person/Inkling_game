# CLAUDE.md

Guidance for Claude Code when working in this repository.

Inkling is a live word search for 2 to 8 friends. Screens are a working prototype with simulated guests. The database has the real rules and is tested. **Nothing connects the two yet.**

## Commands

```
npm run dev                                  dev server
npm run build                                build to dist/
npm test                                     all tests (throwaway in-memory Postgres, about 5 seconds)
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

- `src/App.jsx` is a small hash router. `#/results?winner=a guest` passes the query on as props, which is how each state of a screen is opened directly.
- `src/screens/` has one class component and one CSS file per screen. `renderVals()` works out everything the markup shows; `render()` only places it as `v.something`.
- `Setup` renders `Lobby`, which renders `Game`, which renders `Results`, passing settings, host, avatar and guest count down as props. Playing through never changes the address after `#/setup`; the other routes open a screen by itself with sample data.
- `src/engines/` holds the canvas, cursor and three.js work, with no React inside. A screen mounts an engine on real elements in `componentDidMount` and must destroy it on unmount.
- `src/lib/board.js` builds the letter grid: `buildBoard(words, size, seed)` always gives the same result for the same input.
- `src/data/words.json` is the word pool for the screens. `003_starter_data.sql` has the same words, and a test fails if they differ.
- `src/lib/Brand.jsx` is the logo in every header. It shows `public/favicon.svg`, which is also the tab icon.
- `public/loading.js` is the loading screen. It runs before the bundle, so it has no imports. Home is built behind it and calls `onReady` once its pen is drawn; every other screen starts after it, and `Ready` in `App.jsx` tells it to leave. If a screen cannot load or crashes, `fail()` shows a message with a Try again button. It repeats the shapes in `public/favicon.svg`; a test fails if they differ.
- `src/engines/sound.js` plays the sound effects and music. Each screen asks for its track when it mounts; asking for the one already on changes nothing. Browsers block sound until the first click or key press, so opening `#/results` directly is silent.
- `Game.take()` gives a word to whoever finished it first, on this device only. The server's `claim_word()` replaces it.
- `src/lib/JoinGame.jsx` is the Join a game window, and `src/engines/join-octopus.js` its animation. `findRoom()` in `src/lib/rooms.js` is simulated: the live server replaces its inside and keeps the same results and error names.
- `src/lib/crew.js` is the simulated guests. It goes away once players are real.
- `scripts/db.js` gives one interface over PGlite (default) and a Postgres server (`DATABASE_URL`).

## Next piece: the live server

It should:

1. Own all database access. The browser never connects to Postgres.
2. Give each browser a random secret on first join, pass it as `p_token`, and check `is_player()` before acting on a player id.
3. Build the grid itself: `pick_words()`, then `buildBoard()` with a random seed, then `start_game()`. Send browsers the letters and the word list, **never the placements**. Today the browser builds the grid, so it knows every answer.
4. On a drag, call `claim_word()` and send the outcome to the whole room.
5. Relay cursors and unfinished strokes straight between browsers. They are never stored.
6. Call `tidy_up()` every few seconds.

No hosting or realtime service has been chosen.

## Conventions

- Names and on-screen text are plain and short. No jargon, and exclamation marks are rare.
- GSAP for motion, except the loading screen. Every animation needs a calm version for `prefers-reduced-motion`.
- Layout is in inline styles; the CSS files hold only what inline cannot do (breakpoints, hover, focus). That is why they use `!important`.
- Color is never the only signal: a finder's name or place is always written too.
- Rules belong in SQL functions with a test, not in screens.
- `001` to `003` can be edited until a database with real data exists. After that, only add `004_...sql` and up. Run `npm run db:bundle` either way.

## Things that have gone wrong

- React ignores `!important` in inline styles. It has to go in the CSS file.
- No `StrictMode`: it mounts everything twice in development, and engines start on mount. `this.gone` marks a screen as unmounted for good.
- No word in a theme may contain another, forwards or backwards. BLOSSOM backwards contains MOSS, and the grid builder could never finish. A test covers this.
- `board.js` rejects grids that spell something rude by accident. The hidden words themselves are exempt, because PASSPORT and COMPASS would trip it.
- Guests who arrive during a game must not remount `Game`, or it restarts. `Lobby` freezes the count in `state.playing`.
- In the lobby, ink must not use the multiply blend: guest colors turn muddy on the red radar.
- Guest pictures sit on the side of the cursor facing away from the center, and guests move at angles that keep them from overlapping. Test with 7 guests.
- The timer must stay on screen in short windows. Check 1280 × 640.
- The home page pen needs WebGL. Without it the page still has to work.

## Checking a change

Open the screen at 1440 × 900, 820 × 1180 and 390 × 844, with 1 and 7 guests, and with reduced motion on. Nothing may scroll sideways. Then play once from `#/setup` through to Play again.
