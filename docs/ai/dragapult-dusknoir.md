# Dragapult Dusknoir (ASC format)

Not the Delta Reign `Dragapult`, which has [its own notes](dragapult-tuning.md). All results are against the other nine ASC decks, without
the look-ahead. The owner has given no game plan for this deck: everything here is our own reading of the list and the games.

## How the bot plays it

`src/ai/strategy/asc/dragapultDusknoir.ts` is the plan: Budew locks Items early, Drakloak draws, Phantom Dive spreads 6 counters a turn, and
Cursed Blast and Counter Catcher are played when they add a Prize (`tries`).

## Misplays fixed (read from games, 2027-01-02)

Read: 24 games' card uses, and 4 games mostly or wholly move by move, against Raging Bolt Ogerpon, Gholdengo Lunatone and Grimmsnarl Froslass.

- Luminous Energy or Neo Upper Energy (the ACE SPEC) was attached and discarded to retreat into Budew. The deck has 7 Energy in all, and in one
  game that Luminous Energy was the Phantom Dive of the next turn.
- The last Drakloak waited to evolve until Dragapult ex could attack, and Lillie's Determination shuffled the Dragapult ex away.

Left open: Counter Catcher, then Boss's Orders in the same turn for a target Counter Catcher could have brought up itself (4 of 12 games have both
in one turn; only one was looked at). That is in the shared code (`tryPlays.ts` and the Knock Out search).
Not a misplay: Phantom Dive's spare counters on a Budew already at 0 HP. Against Munkidori that is the owner's rule (`overloadPick`).

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 63.7 % | |
| Budew only on a free retreat (`maxRetreat: 0`) | +1.1 ± 1.1 | yes: stops the misplay above |
| Dragapult ex evolved as soon as it can (no `evolveOnlyToAttack`) | +1.3 ± 0.8 | yes |
| Both | 65.8 %, +2.1 ± 1.3 | yes |
| Iono preferred into a hand of 8 or more | −0.4 ± 1.6 | no: level |
| Fezandipiti ex benched only when its draw is needed | 0.0 ± 0.7 | no: level |
| An Energy searched before the second Dragapult line (`energyAfterBoard: 0`) | +0.2 ± 0.2 | no: level |
| The third Drakloak before Dusclops | −1.5 ± 1.3 | no |
