# Decisions so far

What was decided while designing Inkling, and why, so nobody has to explain it twice. Newest decisions win. Add to this file when something is settled.

## Settled

**Name.** Inkling: ink, and a small idea.

**Home.** Three directions were drawn. The freehand one won: the name in thin letters across the page, with a 3D red highlighter to pick up and drag. "How to play" opens on hover. "Join a game" gets a curved marker stroke that reverses when you leave.

**Setup.** A step list on the left, one question at a time on the right, a banner on top.

**Lobby.** A red radar with the host's picture in the middle. Friends appear only as live cursors with their picture and name, never as fixed profiles. A picture is not locked to one side of its cursor. Marker ink fades after 5 seconds. Cancel appears after 1 minute, Continue once one friend has joined.

**Game.** Your words on the left, grid in the middle, standings on the right with first place largest, and a floating timer below.

**Results.** The badge uses the winner's highlighter color. Confetti only if you won; otherwise "(name) has won". After 5 seconds it moves to the top three and a list. Co-op has no ranking: confetti, or a message that time ran out.

**Motion.** GSAP for nearly everything.

**Logo.** The octopus, INK-33. A red ink drop with curious eyes came close but looked like blood. The eyes stayed. The octopus also squirts ink, has eight arms for eight players, and stays clear at 16 pixels. Icons with black parts were dropped because the black vanishes on dark browser tabs. Check trademarks before launch, because other brands use octopuses too.

**Loading screen.** The octopus swims up from the bottom to the middle of a white page, looks left, then right. Home is built behind it, so its lettering and 3D pen are there when it fades. Every other screen starts only after it, so no game clock runs unseen. If loading fails, it says so and offers to try again.

## Still open

See "Still undecided" in [GAME.md](GAME.md).

## Suggested order from here

1. The live server described in `CLAUDE.md`, so friends are real and your own finds score.
2. The guest's join page.
3. The How to play demos, and more words per theme.
