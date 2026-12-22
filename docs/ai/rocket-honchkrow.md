# Rocket's Honchkrow bot

Plan: `src/ai/strategy/rocketHonchkrow.ts`. Deck code: `src/ai/rocket.ts`. Tests: `src/ai/rocketHonchkrow.test.ts`.
Puzzles: `src/ai/puzzles/rocket-s-honchkrow.json`.

## Game-by-game fixes vs Mega Lucario and Mega Excadrill (2026-12-22)

40 games per opponent (seeds 1000+), the lost ones read turn by turn, each idea priced on those same games with
`scripts/audit.mjs`. Points of win rate, Mega Lucario / Mega Excadrill. Self-play without the reply look-ahead.

| Idea                                                                                                                                                                                                                     | Lucario   | Excadrill | Kept                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | --------- | --------------------------------------------------------------------------------- |
| Active Murkrow, Energy, no Honchkrow in hand: Transceiver or Petrel for the Poké Pad that finds one, to attack this turn (`krowFinish`, `krowPick`). Only for a better Knock Out, or 120 damage on a turn with no attack | +1.8 ±1.3 | +2.4 ±2.1 | yes                                                                               |
| The same, but Ariana goes before Petrel on a hand of 6 or fewer                                                                                                                                                          | +1.0 ±1.1 | +2.0 ±2.1 | no: no better, and the Knock Out then depends on what she draws                   |
| Ariana before a Giovanni that only brings up a Honchkrow with no Energy (`drawsFirst`)                                                                                                                                   | +1.6 ±1.4 | no change | yes                                                                               |
| Nothing else to play and no attack: Giovanni for the Factory's 2 cards (`idleGiovanni`)                                                                                                                                  | +1.6 ±1.3 | +1.4 ±1.0 | yes                                                                               |
| Transceiver doesn't take Giovanni as the gust for the current attacker: he switches it out too (`sequence.ts`)                                                                                                           | +1.3 ±1.0 | -0.5 ±0.5 | yes: a misplay on the board                                                       |
| Proton that would find nothing stays in hand for Rocket Feathers, unless the Factory draws for him (`emptyProton`)                                                                                                       | +0.5 ±0.5 | 0.0       | yes                                                                               |
| Ultra Ball isn't played when its discard loses this turn's Knock Out (`costsKnockOut`, every deck)                                                                                                                       | 0.0 ±0.6  | -0.2 ±0.2 | yes: a misplay on the board, flat in numbers                                      |
| Petrel takes Poké Pad whenever no Honchkrow is in play or in hand                                                                                                                                                        | -0.5 ±1.0 | -0.2 ±0.9 | no: nothing left to gain beside `krowFinish` (alone it was +1.8 ±1.2 / -0.2 ±0.9) |
| Proton (also by Transceiver) ahead of Ariana on a thin early board with any Basic left, not only Murkrow                                                                                                                 | -0.2 ±0.6 | no change | no: no gain                                                                       |
| Poké Pad takes a Murkrow, not a Honchkrow, on the first turn                                                                                                                                                             | -0.4 ±0.4 | -0.6 ±0.5 | no: the Honchkrow in hand for turn 2 is worth more                                |
| Ignition Energy on the Active Murkrow for Deceit when no Supporter is held for next turn                                                                                                                                 | +0.2 ±0.2 | -0.2 ±0.6 | no: no gain                                                                       |

**All kept fixes together, 300 paired games (seeds 1000+):**

| Opponent       | Before | After | Difference                                                |
| -------------- | ------ | ----- | --------------------------------------------------------- |
| Mega Lucario   | 41.7   | 47.3  | **+5.7 ±2.4** (17 won → lost, 34 lost → won)              |
| Mega Excadrill | 50.7   | 52.3  | +1.7 ±2.1 (18 won → lost, 23 lost → won), no clear change |

Not measured with the reply look-ahead on, which live games use.

**Seen, not fixed:** retreating a powered Honchkrow discards its Team Rocket's Energy (`rh-luc0` game 13, turn 6). With no
attack, a Honchkrow goes to the Bench while Transceivers are held for Rocket Feathers (`rh-exc0` game 38, turn 9).
