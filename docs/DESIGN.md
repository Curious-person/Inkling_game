# Inkling design readme

One idea runs through everything: **a red highlighter on white paper.** The page stays plain and almost empty, and the marker brings the color. If a new screen needs decoration, it should be something a marker could have drawn.

## Logo

A ketchup red octopus with curious eyes. It squirts ink, it is looking for something, and its eight arms match the eight players in a full room (four are drawn, to stay clear when small).

- The one drawing is `public/favicon.svg`. `src/lib/Brand.jsx` shows it, with the name beside it everywhere except Home, where the name already fills the page.
- Keep the white and off-black in the eyes. For one color, use solid black or white with the eyes cut out.
- Give it clear space of a quarter of its width. Never tilt it, outline it or give it another player's color.

## Color

| Name | Value | Used for |
|---|---|---|
| Paper | `#ffffff` | Every background |
| Off-black | `#151515` | Text, main buttons, the timer |
| Ketchup red | `#d92818` | The highlighter, the host, the winner, focus rings |
| Quiet text | `#636363` | Secondary text, the lightest gray allowed for words |
| Lines | `#e6e6e6`, `#d4d4d4`, `#cfcfcf` | Dividers, outlines, outlines of controls |

**Player colors,** in the order people join. They are bright so that black letters stay readable underneath.

| Host | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Red `#d92818` | Yellow `#ffe600` | Green `#3df06a` | Blue `#46c2ff` | Pink `#ff7ad1` | Orange `#ffa02e` | Purple `#bd93ff` | Turquoise `#35e3cf` |

Text on red is white. Text on every other player color is off-black. Never use a player color for text on white.

## Type

- **Grandstander, weight 100,** for the game's name and one large title per screen. It is thin, so keep it big: 40px and up. Never bold it, and never use it for small text.
- **Manrope** for everything else: 15 to 17px for text, 14px for notes, and 12 to 13px only for name tags. Numbers that matter, such as scores and time, are bold.

## Shape and space

- Buttons are pills, at least 56px high for the main action. Nothing you can press is under 44px.
- One filled black button per view. Everything else is outlined or plain.
- Cards and choices have rounded corners and a thin outline. The selected one gets a dark outline and a red marker swipe over its name.
- Highlights are slightly slanted bars with chiseled ends, not rounded rectangles.

## Motion

Made with GSAP. Things move like a hand with a marker: quick to start, soft to land.

- Marker strokes draw from one end to the other. The "Join a game" highlight does this in CSS in 0.2 seconds, and leaving sweeps it back from wherever it got to.
- Things arriving use `power2.out` or `power3.out`, 0.4 to 0.7 seconds.
- Buttons and badges that appear get a small spring, `back.out`.
- When scores change, rows slide to their new places so the eye can follow.
- With reduced motion switched on, everything appears in its final place: no sweep or confetti. Friends’ cursors still show where they are, without gliding.

## Loading screen

White page, octopus in the middle, nothing else. It swims up from below the page in three strokes: the arms open, snap shut, and push the body up. It settles exactly into the logo, looks left, then right, and the first screen fades in. About 3.5 seconds, on a full page load only.

- If the app needs longer, the octopus floats in place until it is ready.
- Home is built behind it and shows only once its lettering and 3D pen are drawn. Nothing may pop in after the fade.
- If loading fails, the octopus rests and the page says "Inkling couldn’t load" with a Try again button.
- With reduced motion on, the logo is simply there until the screen is ready.
- It lives in `public/loading.js` and not in GSAP, because it has to start before the app has downloaded. The timings are at the top of the file.

## Sound

Marker, paper, bubbles and wooden keys, plus a small cartoon crowd. Effects are short and soft; the only tune is the background music.

| Sound | When |
|---|---|
| `count-3`, `count-2`, `count-1`, `go` | The countdown in the lobby, each a step higher |
| `found` | You found a word: a marker swipe, then four rising notes |
| `friend` | A friend found one: one quiet bubble |
| `confetti` | With the confetti: one pop, then two from the corners, and falling paper |
| `win` | You won, shared first place, or your team cleared the grid: "yay" and applause |
| `loss` | Someone else won, or time ran out in co-op: three sinking horn notes and bubbles |

**Music.** One tune, twice. `menu` is in C major at 104 beats a minute, a little swung, on wooden keys and plucked strings. `game` plays the same notes at 132 over the matching minor chords, with a running bass and a tick-tock.

| Moment | Music |
|---|---|
| Home, Setup, Lobby | `menu`, without a break between them |
| 3, 2, 1 | Fades out, so the countdown stands alone |
| Game | `game`, from "go" until time is up or the last word |
| Results | Silence for the cheer or horn, then `menu` again |

- Music plays well below the effects, stops while the tab is hidden, and cannot start before the first click on the page.
- `design/sounds/make-music.py` writes both loops. If a loop's length changes, copy the length it prints into `LOOP` in `src/engines/sound.js`.
- Color and sound are both extras. Everything a sound says is also written on screen.
- With reduced motion on there is no confetti, so no confetti sound. The rest stay.
- `src/engines/sound.js` plays them and sets how loud each is. `design/sounds/make-sounds.py` makes them. To swap one, replace its file in `src/assets/sounds/`.
- Everything was made for Inkling except the clapping: "Applause in a large hall or church" from [OpenGameArt](https://opengameart.org/content/applause-in-a-large-hall-or-church), taken from the npm package `game-sound-effects` 0.2.6, which lists it as CC0.

## Screens

**Home.** The name fills the page, with a 3D highlighter lying across it that you can pick up and drag to mark the letters. "How to play" opens on hover or tap. "Join a game" gets a slanted red highlight that sweeps in behind the words, which turn white, on hover or keyboard focus.

**How to play demos.** One loop of 6 to 8 seconds per step, on white, drawn 320 × 176 and scaled as one. You are always red and called "You"; Mia, Jun and Leo are the friends. Only show what the game really does; the one addition is the "You were first" caption, which explains why TIGER is yours. They have no sound. With reduced motion on, each is one still picture without confetti.

**Join a game.** A window over Home. The octopus is at the top, the title and code field below it, one black button at the bottom.
- The octopus stays red. Its highlighter ink is blue `#46c2ff`, so red can mean "something is wrong" in this window. The same blue marks the code as it is typed. The color is set once, as `INK` in `src/engines/join-octopus.js`.
- It writes in a loop, writes faster while a code is being checked, shakes its head at a problem, and hops with its arms up when the game is found. With reduced motion on, each of these is one still picture.
- The button is off until all 6 characters are in. After "no such game" or "closed" it stays off until the code changes.
- The code field has an off-black focus ring, the one exception to red focus rings, because a red outline here means the code did not work. The reason is always written underneath, with an icon.

**Setup.** Steps on the left, one question at a time on the right, and a banner above that shows the choice so far: the theme's words get picked out in marker.

**Guest.** What someone sees after opening a link. It is the "Who is hosting?" step of Setup on a page of its own: the title says whose game it is, then the settings, how many are in, a nickname, a picture and one black button.
- A picture somebody has is gray and labelled "Taken". If yours is taken while you choose, you get a free one and a line saying so.
- The chosen picture has an off-black outline, not red, because red belongs to the host.

**Something went wrong.** The octopus, one large title that says what happened, one line of help, and what to do next.

**Lobby.** The host's picture sits in the middle of a red radar, for everyone. Friends are live cursors around it, each with a picture and name in their color. Until they move they rest on a ring, each on their own side. You see your own cursor in your own color. Pictures stay on the side away from the center. Anyone can draw, and ink fades five seconds after they lift the pen. Before a rematch the host also gets the four choices from Setup as small cards under the title, and guests see the picks as a list, where a changed one is swiped with red marker for a moment.

**Game.** Your words on the left, the grid in the middle, standings on the right, and a black timer pill floating below. First place is the largest row and each one after is smaller. Friends' cursors step back from the letters you are reading, and their marker shows lightly while they drag. Your ink stays while the server decides, then turns solid or fades. On a phone the grid comes first and the lists follow.

**Results.**
- *You won:* a badge in your color, confetti, "You won".
- *Someone else won:* the same badge in their color, "Mia has won", no confetti.
- After five seconds the picture moves from the badge to first place, with second and third beside it and everyone else in a list below.
- *Co-op:* one screen, no ranking. Confetti for a win, or a plain message that time ran out.

**Short messages.** An off-black pill at the top: "Mia is the host now", "Leo already found TIGER". It goes away by itself. "Reconnecting" has a pulsing red marker and stays until the connection is back. In a game it lies over the header, never over the letters.

**People who are away** are faded, and the list says "Away" or "Left".

## Avatars

Eight 3D characters: green cap, curly hair, hair in a bun, glasses and beard, headphones, teal headscarf, yellow beanie, long red hair. No two people in a room share one.

## Words on screen

Short, plain and friendly. Say what happened or what to do next: "Waiting for friends", "4 friends are here", "You found 3 words". Sentence case everywhere. Exclamation marks are rare: "So close!" when a team just misses is the only one.

## Has to stay true

- Text contrast is at least 4.5 to 1.
- Color is never the only signal. Every highlight also has a name, a place or a line through the word.
- Every control works by keyboard with a visible red focus ring. **Known gap:** marking letters on the grid needs a mouse or finger. A keyboard way has to be designed along with real scoring.
- Nothing scrolls sideways at 390px wide, and the timer is visible without scrolling.

## Where it lives in the code

Colors and sizes are written directly in each screen, not in a shared theme file. Player colors come from the `player_colors` table; `src/lib/colors.js` repeats them for things that belong to nobody, such as confetti. Fonts are in `src/global.css`, and pictures in `src/assets/`. The original canvas is in `design/canvas/`.
