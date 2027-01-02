# Froslass Munkidori (ASC format)

Tuned against the other nine ASC decks only, like its benchmark [Gholdengo Lunatone](gholdengo-lunatone.md). The owner has given no game plan
for this deck: everything here is our own reading of the list and of its games. Results are without the look-ahead.

## How the bot plays it

`src/ai/strategy/asc/froslassMunkidori.ts` is the plan: Budew locks Items first, Froslass's Freezing Shroud puts counters on every Pokémon with
an Ability, and Munkidori moves ours across and attacks. Mega Froslass ex comes second.

## Misplays fixed (read from games)

- On turn 1, when it can't attack, it discarded an Energy to retreat Snorunt into Budew, with Air Balloon in hand. The deck has only 8 Energy.
- It attached an Energy to the Active Munkidori and discarded it in the same turn for the same retreat.

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 35.5 % | |
| Air Balloon on the Active for the retreat into Budew | -0.5 ± 0.6 | yes: only together with the next row |
| ... and Budew only on a free retreat (a loss in Dragapult and N Zoroark Alt; here 8 Energy have to switch on up to 4 Munkidori) | 37.4 %, +1.9 ± 1.5 against the first plan | yes |
| Searches take Mega Froslass ex first against a hand of 5 or more | 0.0 (never came up: only Ultra Ball and Hilda find it) | no |
