# How Inkling works

## The flow

```
Home ── Create a game ── Setup ───────────────┐
  │                                           ▼
  └─ Join a game ─┐                         Lobby ── 3, 2, 1 ── Game ── Results
                  ├─ Pick a name, picture ──► ▲                            │
  Share link ─────┘                           └──────── Play again ────────┘
```

## Rules

**Players.** 2 to 8 in a room, no accounts. A guest opens the link and picks a nickname of up to 16 characters and a picture nobody in the room has. Opening the link does not join by itself. A second Sam becomes "Sam 2". The host is always ketchup red, and guests get a color in the order they arrive.

**Modes.**
- *Race:* each word is one point and the most words wins. Equal scores share the win.
- *Co-op:* one team against the clock. Find every word before time runs out and everyone wins. There is no ranking.
- *Teams:* shown as "Coming later".

**Settings.** Animals, Food, Ocean, Space, Sports, Music, Nature or Travel. Starts on Race, Animals, Medium, 5 minutes.

| Grid | Letters | Words |
|---|---|---|
| Small | 10 × 10 | 8 |
| Medium | 12 × 12 | 12 |
| Large | 15 × 15 | 18 |

Time is 3, 5 or 10 minutes.

**Lobby.** The host gets Continue once a friend is connected, and Cancel after a minute. Cancel closes the room for everyone. Guests can leave.

**Finding words.** Words run across, down or diagonally, and dragging from either end counts. The first finder gets the word, and the server decides who was first. The game ends when every word is found or time runs out.

**Coming and going.**
- Joining mid-game is fine and starts on zero. Someone who joins during results waits in the lobby.
- Someone who loses connection comes back in the same browser to the same place, color and score. During a game or results their place is kept. In the lobby it is freed after a minute, unless nobody else is connected.
- If the host leaves, or is disconnected for a minute, whoever has been there longest and is connected takes over.
- If everyone else leaves a game, the last player can keep playing.
- One browser is one player. The newest tab plays, and the older one offers to take over.
- A room closes ten minutes after it empties.

**Again.** The host starts it, and everyone goes back to the lobby. It keeps the same people and link. In the lobby the host can then change the mode, theme, grid and time, starting from the last game's; everyone sees each choice as it is made. Words the room has not had yet come first.

## Still undecided

- **Show or hide the word list.** Built with words showing. The suggestion is to keep that and add a switch in Setup that shows only word lengths.
- **How to play.** The menu has placeholders where the demos go.
- **More words.** Each theme has 18, exactly one Large game, so a second game repeats words: half of them on Medium, all of them on Large. The plan is to fill the pool from the Datamuse API. Check its current terms, limits and key requirement first, and review words before they go in.
- **The web address** and where it is hosted. What a host needs is in the README.
- **Teams mode.**
