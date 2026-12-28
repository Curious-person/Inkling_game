# Database

Postgres 15 or newer. The live server applies new migrations when it starts. It runs three ways from the same files:

- **On your computer, no setup:** `npm run db:setup` uses PGlite, a real Postgres inside Node, and saves to `.data/`. Only one program can have it open at a time.
- **Your own server:** put `DATABASE_URL` in `.env` (or `.env.local`, where the Neon CLI writes it and which wins) and start the server or run `npm run db:setup`.
- **By hand:** run `database/inkling.sql` on an empty database.

`database/migrations/` is the source: `001_tables.sql`, `002_rules.sql`, `003_starter_data.sql`, `004_live_server.sql`. `inkling.sql` is all of them joined together by `npm run db:bundle`.

## Tables

```
themes ──< words
rooms ──< players
rooms ──< games ──< game_words
                └─< game_players >── players
grid_sizes   avatars   player_colors
```

| Table | Holds |
|---|---|
| `themes`, `words` | 8 themes with 18 words each. Set `is_active` to false to retire a word |
| `grid_sizes` | Small, Medium, Large with their word counts |
| `avatars`, `player_colors` | The eight pictures, and the colors in joining order |
| `rooms` | Link code, status (`lobby`, `playing`, `results`, `closed`), settings, host |
| `players` | One row per person per room: nickname, picture, color, connected or not, and since when they are gone |
| `games` | One row per round: the letters, start and end time, how it ended |
| `game_players` | Who took part, as they looked then |
| `game_words` | Where each word is hidden, who found it and when |

There is no score column. Scores are counted from `game_words`, so they can never disagree with the finds.

## Views

| View | For |
|---|---|
| `game_word_list` | The word list. A word's place is empty until it is found or the game ends |
| `game_standings` | Score and place per player. Equal scores share a place |
| `game_results` | Winners, or whether the team won, plus the words nobody found |

## Functions

| Function | Does |
|---|---|
| `create_room(nickname, avatar, token, mode, theme, grid, time_limit)` | Makes the room and its host |
| `join_room(code, nickname, avatar, token)` | Joins, or returns someone to their place |
| `is_player(player, token)` | Checks that a browser is who it says |
| `set_connected(player, yes_or_no)` | A browser connected or dropped |
| `leave_room(player)` | Leaves for good and hands over the host if needed |
| `change_settings(host, mode, theme, grid, time_limit)` | Between games |
| `pick_words(room)` | Words for the next grid, unused ones first |
| `start_game(host, letters, words, countdown)` | Checks the grid, then starts |
| `claim_word(game, player, from_row, from_col, to_row, to_col)` | Someone marked these letters |
| `play_again(host)` | Back to the lobby |
| `close_room(host)` | The host cancels: closed for everyone |
| `clean_nickname(nickname)` | Drops what nobody can see. `src/lib/nickname.js` does the same in the browser |
| `find_player(room, token)` | The player this browser already is in a room |
| `release_absent(after)` | After a minute: frees places in lobbies and hands over absent hosts. Gives back the rooms that changed. Run it every few seconds |
| `reset_connections()` | Marks everyone as disconnected. Run it once when the server starts |
| `tidy_up()` | Ends games that ran out of time and closes empty rooms. Run it every few seconds |

Rows and columns count from 0. `time_limit` is 180, 300 or 600 seconds. Themes are lower case (`animals`), grids are `s`, `m`, `l`, and modes are `race`, `coop`.

`claim_word` answers `found`, `taken`, `no_word`, `not_started` or `too_late`.

A broken rule raises an error whose message starts with a code: `room_full`, `room_not_found`, `room_closed`, `need_two_players`, `not_the_host`, `game_running`, `not_in_this_game`, `game_not_found`, `nickname_missing`, `token_missing`, or, for a bad grid, `bad_grid`, `bad_word_count`, `unknown_word`, `word_off_grid`, `word_not_in_grid`.

## Keeping it fair and private

- **Only the server may connect.** Row level security is on with no policies, and the functions are closed to everyone but the owner. On Supabase that means the public browser key can read nothing, so nobody can look up where words are hidden. The server connects as the owner of the tables.
- **First finder wins, even at the same instant.** Each change locks its room first, so requests are handled one at a time.
- **No personal data** beyond a nickname. A player's browser secret is stored only as a hash.
- Closed rooms are kept, not deleted. Deleting a row from `rooms` removes everything under it.
