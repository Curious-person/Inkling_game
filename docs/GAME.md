# How Inkling works

## The flow

```
Home ── Create a game ── Setup ── Lobby ── 3, 2, 1 ── Game ── Results
  │                                 ▲                            │
  └─ Join a game (type a code) ─────┘◄──────── Play again ───────┘
```

## Rules

**Players.** 2 to 8 in a room, no accounts. A guest opens the link and picks a nickname of up to 16 characters and a picture. A second Sam becomes "Sam 2". The host is always ketchup red, and guests get a color in the order they arrive.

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

**Lobby.** Continue appears once a friend has joined. Cancel appears after a minute.

**Finding words.** Words run across, down or diagonally, and dragging from either end counts. The first finder gets the word, and the server decides who was first. The game ends when every word is found or time runs out.

**Coming and going.** Joining mid-game is fine and starts on zero. Someone who loses connection keeps their place and finds, and can come back in the same browser. If the host leaves, whoever has been there longest takes over. A room closes ten minutes after it empties.

**Again.** Play again keeps the same people and link. Words the room has not had yet come first.

## What is real today

| | Screens | Database |
|---|---|---|
| Create a room, settings | Works, not saved | Done |
| Friends joining, cursors | Simulated | Joining done; cursors are not stored |
| Your own finds | Score on this device, first finder wins | Scoring done |
| Timer, end of game | Works on this device | Done |
| Results | Works, from simulated finds | Done |
| Sharing the link | Placeholder address | Room codes done |
| Joining with a code | Window works; the lookup is simulated | Done |

## Still undecided

- **Show or hide the word list.** Built with words showing. The suggestion is to keep that and add a switch in Setup that shows only word lengths.
- **The guest's join page.** "Join a game" checks a code, but nothing asks for a nickname and picture yet, and it opens the host's sample lobby.
- **How to play.** The menu has placeholders where the demos go.
- **More words.** Each theme has 18, exactly one Large game, so a second game repeats words: half of them on Medium, all of them on Large. The plan is to fill the pool from the Datamuse API. Check its current terms, limits and key requirement first, and review words before they go in.
- **The web address** and where it is hosted.
- **Teams mode.**
