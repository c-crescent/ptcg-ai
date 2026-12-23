# N's Zoroark, the alternative plan

An experiment the owner asked for (2026-12-23): a second plan for the same list, worked out from scratch by Claude. The plan is
`src/ai/strategy/nZoroarkAlt.ts`, played only with the `zoroAltPlan` switch on (`strategy/decks.ts`). Live games play the current
plan (`nZoroark.ts`, `n-zoroark.md`). The current plan's code was not read; its tuning notes were, so the 5-card floor on Trade
comes from there. Batches of 100 games at most. Look-ahead off throughout.

## Result: not clearly better

Both plans on the same 100 deals per opponent (seeds 7000 to 7099, not used for tuning), on `1f2726b`, played once after the plan
was frozen:

| Opponent | Current | Alternative | Paired diff |
|---|---|---|---|
| Alakazam Dudunsparce | 25 | 39 | +14.0 ± 5.7 |
| Basic Box | 41 | 51 | +10.0 ± 6.2 |
| Ethan's Typhlosion | 33 | 41 | +8.0 ± 5.6 |
| Hydrapple Meganium | 28 | 36 | +8.0 ± 5.2 |
| Festival Lead | 22 | 26 | +4.0 ± 4.0 |
| Mega Rayquaza | 60 | 64 | +4.0 ± 5.6 |
| Mega Garchomp Z | 88 | 91 | +3.0 ± 3.9 |
| Mega Lucario | 20 | 20 | 0.0 ± 4.2 |
| Mega Excadrill | 27 | 25 | -2.0 ± 5.3 |
| Cynthia's Garchomp | 26 | 23 | -3.0 ± 5.2 |
| Mega Venusaur | 29 | 26 | -3.0 ± 4.8 |
| Slowking | 50 | 47 | -3.0 ± 6.1 |
| Mega Lopunny | 33 | 29 | -4.0 ± 5.6 |
| Rocket's Honchkrow | 33 | 26 | -7.0 ± 5.1 |
| Dragapult | 45 | 37 | -8.0 ± 5.0 |
| **All 1500 games** | **37.3** | **38.7** | **+1.4 ± 1.4** |

Only Alakazam is past 2 errors, and one such matchup in 15 can come up by chance. The last reported figures (the 2026-12-23 matrix,
40 games each, seeds 1000 to 1039) averaged 40.6% over the 14 opponents other than Hydrapple Meganium. On these new deals the
alternative averages 38.9% over the same 14 and the current plan 38.0%, so the two sets of deals can't be compared directly.

## The idea

Two N's Zoroark ex take turns with a copied Rampaging Thunder, one N's Zekrom on the Bench. Every other piece waits for the first
Zoroark ex. Energy is spread over the line; with no Knock Out to take, the turn goes to the most damage. On seeds 2000 to 2039 an
earlier version used Night Joker by turn 3 in 67% of games against 59%, but took about the same Knock Outs a game (1.97 and 1.98):
the earlier start doesn't turn into more Prizes. That is where both plans are stuck.

## What was tried

Rounds 1 to 3 each played 11 ideas together (a 12-run Plackett-Burman design: every game counts for every idea). Effects are in
points of win rate, in the company of the round's other ideas. The errors ignore interactions between ideas.

| Idea | Effect | Kept |
|---|---|---|
| **Round 1** (seeds 1000 to 1039, 9 opponents) | | |
| The most damage when there is no Knock Out (`hitLine`) | +1.9 ± 0.7 | yes |
| Energy spread over the line (`spreadEnergy`) | +1.3 ± 0.5 | yes |
| Pecharunt ex not an attacker | +1.1 ± 0.7 | yes |
| Energy to Munkidori before a Zoroark ex is ready | +1.0 ± 0.6 | yes |
| Fezandipiti ex benched with a hand of any size | +0.5 ± 0.7 | no, tried again in round 3 |
| Boss's Orders to stall | +0.4 ± 0.6 | no, tried again in round 3 |
| Zoroark ex swapped out when damaged | -0.3 ± 0.6 | no |
| Night Joker only with a Zekrom out | -0.4 ± 0.8 | no |
| Zorua ahead of the ex Basics as the starting Active | -2.9 ± 1.0 | no |
| A third Zoroark ex on the board | -3.0 ± 1.9 | no |
| **Round 2** (seeds 2000 to 2039, 9 opponents) | | |
| The Knock Out search benches Zekrom (also in round 1: +0.6 ± 1.1) | +1.9 ± 1.0 | yes |
| Boost cards and Boss's Orders kept through discards | +1.9 ± 0.9 | yes |
| Ultra Ball only for a piece that is missing | +1.5 ± 0.7 | yes |
| Zekrom benched once a Zorua can evolve | +0.7 ± 0.8 | no |
| Munkidori after the first Zoroark ex | +0.1 ± 0.9 | no |
| Pecharunt ex second on the board | -0.3 ± 0.9 | no |
| Janine's Secret Art without waiting for Zekrom / for a Zorua | -0.3 ± 0.5 / -0.5 ± 0.9 | no |
| Trade down to 9 cards in the deck, not 5 | -0.9 ± 0.6 | no |
| Budew only on a free retreat | -2.2 ± 1.1 | no |
| Watchtower only with a Zoroark ex out and no Meowth ex in hand | -3.4 ± 1.2 | no |
| **Round 3** (seeds 3000 to 3029, 14 opponents) | | |
| Secret Box first during setup | +0.8 ± 1.0 | round 4 |
| Turn 1 and 2 Energy to a Benched Zorua | +0.5 ± 0.4 | round 4 |
| Judge preferred once they have 3 Prizes left | +0.4 ± 0.3 | round 4 |
| Fezandipiti ex with any hand / no Budew lead | +0.3 ± 0.9 / +0.3 ± 1.1 | no |
| Special Red Card into 4+ cards / N's Castle held for a stuck Zoroark ex | +0.1 ± 0.5 / +0.1 ± 0.9 | no |
| Boss's Orders to stall / Pecharunt ex attacking late | -0.1 ± 0.5 / -0.3 ± 0.4 | no |
| Cyrano preferred / a second Munkidori | -0.4 ± 0.5 / -0.5 ± 0.6 | no |
| **Round 4** (seeds 4000 to 4049, 14 opponents) | | |
| The three from round 3 marked above, together | +0.9 ± 0.9 | yes |
| Pecharunt ex searched for when a Zoroark ex waits behind another Active | +0.4 ± 0.4 | yes |
| Watchtower first against decks with Colorless Abilities | -0.6 ± 0.5 | no |

The ideas kept in round 4 are within their error: kept as sensible plays, not as measured gains.
