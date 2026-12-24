# Basic Box: tuning notes

The plan is `src/ai/strategy/basicBox.ts`. The Mega Rayquaza matchup has its own notes: `basic-box-vs-mega-rayquaza.md`.

## Game-by-game fixes vs Mega Lucario and Mega Excadrill (2026-12-22)

From 40 games against each (seed 1000): 45% and 25%. In most of the flagged turns the bot had the Energy in reach for a
Knock Out or a big hit and spent it elsewhere. The puzzles are in `src/ai/puzzles/basic-box.json`.

| Change | What was wrong | Result |
|---|---|---|
| Teal Dance in the Knock Out search (`danced`, `koPlan.ts`, `energyForKnockOut` decks) | The search never counted Teal Dance's Energy: vs Excadrill game 28 turn 7 (the win) and game 35 turn 6 (3 Prizes) went by | kept, 2 puzzles; in the 300-game total below |
| Basics benched for Full Moon Rondo (`benchForKnockOut.fill`) | Vs Lucario game 28 turn 5 and game 13 turn 6: benching the Basics in hand made the Knock Out on Mega Lucario ex. `fill` tries one set of each size and gives them no Energy, for speed (self-play about 1.3 times slower) | kept, 2 puzzles; in the 300-game total below |
| Crispin takes the types an attacker misses, and Grass for Teal Dance (`crispinWant`); the other Energy is attached and the Grass kept in hand for Teal Dance | All types scored the same, so they came in deck order: vs Lucario game 10 turn 7 took Grass and Lightning for a Clefairy ex short of a Psychic. Shared code, without a `keyAttack` only: Mega Rayquaza and Mega Garchomp Z also play Crispin and were not measured | kept, 1 puzzle; in the 300-game total below |
| Big hit (`hitLine`): with no Knock Out in reach, Energy and a retreat go to a 150+ hit | Sob for 20 or Burst Roar with 200 or more in reach, about one turn in 6 games | kept. Priced alone on the 80 games (`audit.mjs`, 98 changed plays): +4.1 ± 2.5 vs Lucario, +2.0 ± 0.9 vs Excadrill |

All four together, 300 paired games per opponent on the same seeds, without the look-ahead:

| Opponent | Before | After | Paired difference |
|---|---|---|---|
| Mega Lucario | 51.7 | 55.3 | +3.7 ± 2.3, no clear change (18 won→lost, 29 lost→won) |
| Mega Excadrill | 26.0 | 30.0 | +4.0 ± 1.8, better (8 won→lost, 20 lost→won) |

Not confirmed with the look-ahead on, which live games use.

## Game-by-game fixes vs its five worst matchups (2026-12-24)

Mega Lopunny, Dhelmise, Mega Excadrill, Starmie Froslass and Hydrapple Meganium (18% to 30% in the standings of `2d9bf13`).
Read 40 games against each (seed 1000, commit `de4a4dc`). With a first real attack by its own second turn the deck won
about 45%, later than that about 12%. Against the two Mega Froslass ex decks, Resentful Refrain took 82 Knock Outs in 80
games, about 17 of them on an undamaged Mega Kangaskhan ex with 6 or more cards in hand.

"40 games" is the change in win rate over those five batches (points, averaged; ±7 on each batch, so only a hint).
"Priced" is `audit.mjs`, 16 playouts, for the ones finished.

| Change | What was wrong | Kept | 40 games | Priced |
|---|---|---|---|---|
| The hand is played down with any card that can go before an attack or a pass (`playsHandDown: 'anyCard'`, `dumpLine` in `refrain.ts`): Stadium, Tools, Items, Pokemon ex, then Judge or Unfair Stamp | Only plain Basics and Energy went, which this deck hardly has | yes, puzzle `hand-down-before-refrain` | +2.5 (the two Froslass decks) | +2.0 ± 1.0 vs Lopunny, +2.3 ± 2.4 vs Starmie |
| A doomed Active that can do 150 or more attacks instead of hiding (`hideDamaged`, every deck) | It hid in 25 of 200 games, some with 200 damage ready, some paying 3 Energy | yes, 2 puzzles | +2.5 | +0.9 ± 0.7 Dhelmise, +0.3 ± 0.3 Excadrill, +1.1 ± 0.6 Hydrapple |
| The same, only when the retreat costs Energy | (part of the row above) | no, the wider rule does more | +1.0 | +0.5 ± 0.5, 0, +1.1 ± 0.6, +0.2 ± 0.2, +0.5 ± 0.5 |
| Ultra Ball takes Meowth ex, for Crispin, while Kangaskhan lacks Energy (`catchCrispin`) | It took Wellspring Mask or another Pokemon with nothing to attack with | yes, puzzle | +1.5 | - |
| Energy Switch takes nothing off an Active that would hit for less (`weakensActive`, `energySwitch` decks) | It undid the Knock Out it had just set up (vs Hydrapple games 3 and 7) | yes, puzzle | +0.5 | - |
| Of equal big hits, the attacker that won't fall next turn (`hitLine`) | The Kangaskhan with 70 HP left attacked with a fresh one a single Energy short | yes, test | +0.5 | - |
| Teal Dance leaves the Grass the big hit needs | vs Hydrapple game 0 turn 5 | no | -0.5 | - |
| Wellspring Mask doesn't lead the Energy once a Kangaskhan has some | Energy split between the two (7 games) | no | -0.5 | - |
| Ciphermaniac's Codebreaking takes Crispin and Grass while Kangaskhan is short | It took two Kangaskhan | no | 0.0 | - |
| No hiding behind a 1-Prize Pokemon that also falls when they need 1 Prize | - | no | 0.0 | - |

The five kept together, 300 paired games per opponent (seed 1000), without the look-ahead:

| Opponent | Base | Before | After | Paired difference |
|---|---|---|---|---|
| Mega Lopunny | `0e51222` | 23.7 | 32.7 | +9.0 ± 2.0, better (5 won→lost, 32 lost→won) |
| Starmie Froslass | `a1743d0` | 32.7 | 39.3 | +6.7 ± 2.7, better (23 won→lost, 43 lost→won) |
| Mega Excadrill | `a1743d0` | 31.0 | 33.7 | +2.7 ± 1.2, better (3 won→lost, 11 lost→won) |
| Hydrapple Meganium | `a1743d0` | 32.0 | 32.3 | +0.3 ± 1.5, no clear change (9 won→lost, 10 lost→won) |
| Dhelmise | `0e51222` | 33.0 | 32.7 | -0.3 ± 1.3, no clear change (8 won→lost, 7 lost→won) |

Also played on `0e51222` first: Starmie Froslass +7.7 ± 2.5, Mega Excadrill +3.3 ± 1.3, Hydrapple Meganium +1.7 ± 1.6.
On `0e51222` the hand was played down by both decks, on `a1743d0` only by Basic Box. Not confirmed with the look-ahead on,
which live games use.

Not measured: the other decks these shared rules reach. `hideDamaged` is every deck's, `hitLine` also Hydrapple
Meganium's, Mega Rayquaza's, Mega Sharpedo's and N Zoroark alt's, `energySwitchMove` also Mega Rayquaza's.

Seen and left alone: Latias ex can't attack the turn after Eon Blade and its Energy sits idle (vs Lopunny game 32 turn 5,
vs Dhelmise game 32 turn 5); a ready Kangaskhan went back for Latias ex and passed (vs Dhelmise game 8 turn 11).
