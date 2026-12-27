# Make Inkling really multiplayer

You are working in the Inkling project, a live word search for 2 to 8 friends. The screens work but every friend is simulated. The database holds the real rules and is tested, but nothing uses it. Connect the two, so that I can create a game, send a link, and have friends join and play with me live.

When you are done:

1. Creating a game makes a real room with a share link that works.
2. A friend who opens the link, or types the code, picks a nickname and picture on a new screen before going in.
3. Lobby, game and results show the real people in the room, live, on everyone's screen.
4. No simulated player, sample score or placeholder link is left in the site people use.

## Before you change anything

1. Read `CLAUDE.md`, then `docs/GAME.md`, `docs/DATABASE.md`, `docs/DESIGN.md` and, if it exists, `docs/DECISIONS.md`. Decisions there are settled unless this prompt says otherwise. Read `database/migrations/002_rules.sql` in full, because most rules you need are already written there.
2. Check which earlier updates this copy has:

| Update | Present if this exists |
|---|---|
| Logo | `src/lib/Brand.jsx` |
| Loading screen | `public/loading.js` |
| Sound effects | `src/engines/sound.js` |
| Music | `SoundKit.music(` in the screens |
| Join a game window | `src/lib/JoinGame.jsx` and `src/lib/rooms.js` |

   If the Join a game window is missing, stop and ask me to add it first. If another one is missing, tell me, carry on without it, and do not recreate it. Keep any changes I made by hand.
3. If a `server/` folder already exists, stop and tell me what is in it. Another version of this work may already be applied.
4. Run `npm install`, `npm run build` and `npm test`, and note the results, so you can tell old failures from new ones.
5. Give me a short plan, then start. Only wait for me where this prompt says to stop.

## How it should be built

- **One Node server** in `server/`. It serves the site, a small HTTP API and a WebSocket at `/live`, using the `ws` package. No outside realtime service. `npm run dev` and `npm start` each start everything on one address.
- **Only the server uses the database**, through `scripts/db.js`: PGlite by default, Postgres when `DATABASE_URL` is set. Apply new migrations when it starts. PGlite allows one process at a time, so a dev restart must close the old one first. For Postgres, use a pool or reconnect after a dropped connection; today `db.js` opens a single client that does neither.
- **Rules stay in SQL.** Use the existing functions: `create_room`, `join_room`, `is_player`, `set_connected`, `leave_room`, `pick_words`, `start_game`, `claim_word`, `play_again`, `tidy_up`. Leave `001` to `003` alone. Put new functions in `004_live_server.sql`, block public access to them as the end of `002` does, add tests, and run `npm run db:bundle`.
- **The server builds the grid:** `pick_words()`, then `buildBoard()` with a random seed, then `start_game()`. Send browsers the letters and the word list, never where unfound words are.
- **The server is the only judge.** Browsers send what the player did. The server answers with what happened and tells the whole room.
- **On connecting or reconnecting, send the full room state:** people, host, settings, status, and the current game with its found words, scores and times. After that, send small updates. A browser that is unsure asks for the full state again.
- Cursors and unfinished strokes are passed on to the room and never stored.

### Who is who

- Each browser makes one random secret with `crypto` and keeps it in `localStorage`. It is the `p_token` in the database functions. Never put it in a link, a log, or a message to other players.
- Check it before acting on any message. Work out the player and the room from the connection, never from an id the browser sends.
- Host-only actions are checked on the server, not just hidden on screen.

## The share link

- The link is `https://<site>/<code>`, such as `/k7tqmz`. Build it from the address the site is running on, so it works locally and once hosted.
- The app uses `#/` addresses today. Opening `/<code>` must load the app and go to that room, in dev and in the built site.
- After creating a game, the host's address bar changes to the room's link. Refreshing puts anyone back where they were: lobby, game or results.
- **Watch out:** links such as `#/` and `#/setup` keep the code in the address when clicked from `/k7tqmz`. Going Home or starting a new game must clear it.
- Opening a link must not join anyone by itself. Chat apps open links to make previews.
- Replace the inside of `findRoom()` in `src/lib/rooms.js` with a real request. Keep what it returns and its error names. Limit how many codes one visitor can look up, and return `too_many_tries` with `wait` in seconds.
- The Join a game window leads to the same guest screen. Change its "Taking you to the lobby" note to match.

## New screen: the guest joins

It appears after a guest opens a link or enters a valid code, and before the lobby or a running game. No design exists, so build it from the "Who is hosting?" step in Setup and follow `docs/DESIGN.md`: same picture choices, same nickname field, one black button.

- Title: "Join Sam's game", using the host's real name. Below it, show the settings and how many people are in.
- **Nickname:** required, up to 16 characters, trimmed. Refuse names that are only spaces or invisible characters, on the server too.
- **Picture:** the eight characters. Ones already in use are greyed out and labelled "Taken", and this updates live while the guest is choosing. Start with the first free one selected. If someone takes their choice, move them to a free one and say so.
- Remember their last nickname and picture in this browser and fill them in next time.
- **Button:** "Join game". While joining, it is disabled and cannot be pressed twice.
- If the game is running, say that they start at zero, then take them into the game. If the room is on results, tell them the next game will start soon and take them to the lobby view to wait.
- If this browser already has a place in the room, skip this screen. That includes the host opening their own link, and a returning player when the room is full.
- If the server changed their nickname or picture ("Sam" becomes "Sam 2"), tell them once.
- Works at 390 px wide with the phone keyboard open, with only a keyboard, and with a screen reader.

## Real people on every screen

The screens assume that "me" is the host and is red. That is no longer true, so check every use of `me`, `host` and `red`.

- **Colors** come from the server for each player. Use `text_hex` from `player_colors` for text on them, since only red uses white. My own marker, words and cursor use my color.
- **Pictures:** remove the workaround that swaps a guest's picture for `cap` when it matches the host's.
- **Settings** come from the room, not from props passed down from Setup.
- **`src/lib/crew.js`** and the simulated movement and finds go away, including in `src/engines/lobby.js` and `src/engines/game.js`. Those engines should instead be told where each real person is.

### Lobby

- The host's picture is in the middle of the radar for everyone. Everyone else is a live cursor with their picture and name. Guests see their own cursor in their own color.
- People, count and title update as people come and go. Test ink shows live to everyone and still fades after 5 seconds.
- Only the host gets Continue, once two people are connected, and Cancel. Guests see "Waiting for Sam to start" and a Leave button.
- Continue starts the same countdown for everyone, timed from the server's `starts_at`. A browser that hears late joins the countdown part-way, so the grid appears for everyone at the same moment.
- Cancel closes the room for everyone. There is no database function for this yet: `leave_room` hands the room to someone else instead. Add `close_room`.

### Game

- Everyone sees the same letters, words, time and scores.
- Other people's cursors move smoothly, and their marker shows while they are still dragging, not only when they finish.
- Send positions as grid positions in the game, and relative to the radar's center and size in the lobby. Never send pixels, because every screen is a different size. Send about 20 a second at most.
- When I let go, keep my ink while the server decides. `found`: it stays and scores. `taken`: it fades, with a short note saying who got it first. `no_word`: it fades. If no answer comes, fade it and ask for the full state. `claim` in the game engine answers immediately today, so it must learn to wait.
- A found word appears for everyone in the finder's color, with the word lists, standings and sounds.
- Count down to the server's `ends_at`, corrected for the difference between the browser's clock and the server's. The game ends when the server says so, not when a browser reaches zero.
- Leave asks first, then leaves for good.

### Results

- Everyone sees the same result, each from their own side: "You won" for the winner, "Mia has won" for the rest. Ties and co-op keep working as designed.
- Decide who won by player id from `game_standings` (first place with at least one word). `game_results.winners` only holds nicknames.
- The host gets Play again, which takes the whole room back to the lobby with the same link. Guests see that they are waiting for the host.

## Edge cases to handle

Each one needs a clear, plain message on screen where a person would notice it.

| Case | What should happen |
|---|---|
| Wrong, incomplete or old code in the link | Say so, with a way to type a code and a way Home |
| Room closed, before or during joining | Say it has closed, offer to create a new game |
| Room full, or the last place goes while they type | Say it is full, with Try again |
| Two people join in the same moment | Both get in, with different colors and pictures |
| A player's connection drops | They see "Reconnecting". Others see them faded. It retries by itself, waiting a little longer each time |
| They come back | Same place, color and score, with everything they missed |
| Someone is gone for a minute in the lobby | Their place is freed, unless nobody else is connected. A host may be in another app sending the link |
| Someone drops during a game | They keep their place and score until it ends |
| The host leaves | The longest-present connected player becomes host, and everyone is told |
| The host is disconnected for a minute, in any screen | The same handover, but the old host keeps their place if a game or results are showing. Without this nobody can start or play again |
| Everyone else leaves during a game | The last player can keep playing |
| Same room open in two tabs | The newest tab plays. The older one says so and offers to take over. Closing the old tab must not mark the player as gone |
| Phone locked, tab hidden or laptop asleep | Catch up on return, with the right time left |
| Two people finish the same word together | One gets it, decided by `claim_word` |
| A claim arrives before the start or after time is up | It does not count |
| The server restarts during a game | Everyone reconnects and carries on. Nobody is left marked as connected when they are not |
| `localStorage` is blocked | They can still play, but a refresh means joining again. Tell them |
| Copying the link fails | The link is selected so they can copy it, as today |
| Damaged, oversized or too frequent messages | Ignored or cut off, without affecting the room |

Also accept WebSocket connections only from the site's own address, and find dead connections with a regular ping. Call `tidy_up()` every few seconds and tell the room whenever it ends a game or closes the room.

## Not part of this

Teams mode, new words or word APIs, accounts, chat, the How to play demos, a switch to hide the word list, and changing settings from the lobby. If one of these gets in the way, tell me instead of building it.

## Order of work

Keep the site working after each step.

1. Server, database connection, creating and looking up rooms, with tests.
2. Share link and guest screen.
3. Live lobby.
4. Live game.
5. Results and Play again.
6. Reconnecting and the remaining edge cases.
7. Remove what is left of the simulation, then update the docs.

## How to check it

- **Automatic tests** against an in-memory database, using several real WebSocket connections: joining, a full room, a returning player, two people claiming one word, late claims, joining mid-game, the host leaving, the host dropping, cancelling, a server restart, and someone trying a host action who is not the host. Check that no message contains the place of an unfound word.
- Some tests in `tests/join.test.js` rely on the sample codes and the sample link. Replace them with real ones. Do not just delete them.
- **Practice friends:** add a script that joins a room by code with 1 to 7 friends who move and find words through the real server. It replaces the old `#/lobby?guests=7` addresses for checking layouts. It is for development only.
- **By hand, in a browser:** play a whole game with two people, from creating it to Play again, in Race and in Co-op. The two must not share storage, so use a normal and a private window. Two tabs in one window count as the same person.
- Check the new screen, lobby, game and results at 1440 × 900, 820 × 1180 and 390 × 844, with 2 and 8 players, and with reduced motion on. Nothing scrolls sideways.
- `npm run build` and `npm test` pass.

If you cannot check something, say so. Do not report it as working.

## When you are done

1. Update `README.md`, `CLAUDE.md` and the files in `docs/`, so none of them still says that friends are simulated. Add the new choices to `docs/DECISIONS.md`.
2. Show me the guest screen on desktop and phone, and tell me what changed, what you tested, and anything unfinished.
3. Tell me how to try it with a second device on my Wi-Fi.
4. Stop there. Do not commit, create accounts or put it online until I say so. Suggest where to host it and what it costs, after checking current prices. It needs a host that keeps a Node server running and supports WebSockets, so a static host is not enough.
