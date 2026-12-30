# Decisions so far

What was decided while designing Inkling, and why, so nobody has to explain it twice. Newest decisions win. Add to this file when something is settled.

## Settled

**Name.** Inkling: ink, and a small idea.

**Home.** Three directions were drawn. The freehand one won: the name in thin letters across the page, with a 3D red highlighter to pick up and drag. "How to play" opens on hover. "Join a game" gets a slanted red highlight that sweeps in behind the words and back out when you leave. It replaced a curved marker stroke.

**Highlighter on a phone.** On Home and in the lobby a finger has to press and hold for a moment before the highlighter moves; a swipe always scrolls the page. On Home the hold has to be on the highlighter itself. The game grid is the exception: there a swipe marks letters at once, and the page scrolls from anywhere outside the grid. A mouse works as before.

**Setup.** A step list on the left, one question at a time on the right, a banner on top.

**Lobby.** A red radar with the host's picture in the middle. Friends appear only as live cursors with their picture and name, never as fixed profiles. A picture is not locked to one side of its cursor. Marker ink fades after 5 seconds. Cancel appears after 1 minute, Continue once one friend has joined.

**Rematch.** After Play again, the lobby lets the host change mode, theme, grid and time, in the same room with the same link. It is not there before the first game, because the host has just chosen in Setup. Every choice is live at once, with no save button, and guests watch it change. Only the host picks, as with starting.

**Game.** Your words on the left, grid in the middle, standings on the right with first place largest, and a floating timer below.

**Results.** The badge uses the winner's highlighter color. Confetti only if you won; otherwise "(name) has won". After 5 seconds it moves to the top three and a list. Co-op has no ranking: confetti, or a message that time ran out.

**Motion.** GSAP for nearly everything.

**Logo.** The octopus, INK-33. A red ink drop with curious eyes came close but looked like blood. The eyes stayed. The octopus also squirts ink, has eight arms for eight players, and stays clear at 16 pixels. Icons with black parts were dropped because the black vanishes on dark browser tabs. Check trademarks before launch, because other brands use octopuses too.

**Loading screen.** The octopus swims up from the bottom to the middle of a white page, looks left, then right. Home is built behind it, so its lettering and 3D pen are there when it fades. Every other screen starts only after it, so no game clock runs unseen. If loading fails, it says so and offers to try again.

**Sound.** 3, 2, 1 and go; a found word; confetti; a cheering crowd when you win; a sad horn when you lose. A friend's find is a much quieter version of yours. Lobby, Game and Results have a button that turns effects off, and it is remembered.

**Music.** Two loops of one tune: a light one for Home, Setup, Lobby and Results, and a faster, slightly competitive one for the game. It has its own button on every screen, so people can keep the effects and lose the music.

**Join a game.** A window on Home, not a page. The octopus marks words in blue ink above one field for the 6-character code. The button stays off until the code is complete. The octopus shakes its head at a wrong code and hops at a right one.

**Live server.** One Node server with the `ws` package, and no outside realtime service. It is the only judge and the only one that talks to the database. Open rooms live in its memory, so it runs as one copy.

**Share link.** `/k7tqmz`, on whatever address the site runs. The host's address bar shows the same link. Opening it never joins anyone, because chat apps open links to make previews.

**Guest screen.** A page, not a window: nickname, picture, Join game. It is skipped by anyone who already has a place in the room.

**Who is who.** Each browser keeps one random secret, and the server works out the player from it. No accounts. One browser is one player, and the newest tab plays.

**Being away.** A minute's grace. Then a place in the lobby is freed and an absent host is replaced, but never while nobody else is connected: the host may be in another app sending the link. During a game or results places are kept.

**Cancel** closes the room for everyone. **Leave** in a game asks first and is for good.

**Words you may see early.** Letters and the word list reach browsers with the countdown, so the grid opens at the same moment for everyone. Where a word is stays on the server until it is found.

**Practice friends.** `npm run friends` replaces the old sample addresses such as `#/lobby?guests=7`. They play through the real server, so what they show is real.

**How to play demos.** Short silent loops drawn in code from the same pieces as the real screens, not GIF files: they stay sharp, weigh almost nothing and can change with the game. Race and Co-op have their own hunt and win. Teams shows one still picture, "Coming later", until it exists.

## Still open

See "Still undecided" in [GAME.md](GAME.md).

## Suggested order from here

1. Put it online: choose a host and an address.
2. More words per theme.
