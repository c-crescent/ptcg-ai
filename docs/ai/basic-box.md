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
