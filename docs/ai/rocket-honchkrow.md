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

## Misplay review (2026-12-25)

32 games (seed 180000, 8 each: Mega Lucario, Dragapult, Starmie Froslass, Mega Excadrill), all read, all replayed after the fixes with the
turns that changed read. Look-ahead off. Win rate not measured: these are clear mistakes. "Points" are the win rate gained from that
one position, in 40 to 80 paired playouts on the same guesses at the hidden cards.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Miracle Headset took 2 Ariana and passed, where Giovanni alone won the game: Dragapult 6 T13, 100% against 0% | `headsetChoice` | `krow-headset-giovanni-only` | yes |
| Ultra Ball paid with the only Ariana before a Supporter was played: Starmie 3 T6, +23.3 ± 7.3 | `priorities.keep` | `krow-ball-keeps-ariana`, check `supporterPaid` | yes |
| Ultra Ball paid with Miracle Headset, with Roto-Stick or Poké Pad in hand: Starmie 2 T7 (+16.7 ± 7.6), Dragapult 2 T9 | `priorities.keep` | `krow-ball-keeps-headset`, check `aceSpecPaid` | yes |
| Giovanni brought up a bare Makuhita, Lunatone or Metang and left a charged Riolu or Drilbur, for the same Prize: Lucario 0 T9 (+10.0 ± 4.6), 1 T6 (+1.3 ± 5.2), 7 T4 (0.0 ± 7.1), Excadrill 5 T4 (+18.3 ± 8.7) | `dearest`: most Energy, +2 when it evolves into a big one | `krow-gust-charged-riolu`, check `lesserGust` | yes |
| `dearest` by Energy alone (Munkidori over Drakloak) | -40.0 ± 6.4 in Dragapult 6 T11, so the +2 was added | | no |
| The turn passed with a win in the deck: Giovanni first, then the Factory draws for the missing Energy: Dragapult 2 T13, +16.7 ± 4.9 (17% against 0%) | `winningDraw` | `krow-giovanni-winning-draw` | yes |
| Transceiver took Giovanni to free a Porygon2 that could attack: Lucario 6 T11, +12.3 ± 7.5 | the plan's search list | `krow-transceiver-porygon2-attacks` | yes |
| An empty hand, and Team Rocket's Energy went on the Bench instead of the Active Murkrow for Deceit: Starmie 3 T8, +31.7 ± 8.7. (Not the rejected Ignition Energy idea above: this Energy stays, and nothing in hand finds a Supporter) | `deceitEnergy` | `krow-deceit-empty-hand`, check `fetchMissed` | yes |

Suspected and dropped, each played out:

| Idea | Points | Kept |
|---|---|---|
| Ariana before Ultra Ball for Articuno (Dragapult 7 T6) | -6.7 ± 4.7 | no |
| Ariana before Miracle Headset in a Knock Out line (Dragapult 4 T7) | -8.3 ± 9.0 | no |
| Giovanni before Ultra Ball for the Factory's draw (Lucario 6 T7) | -3.3 ± 4.1 | no |
| Night Stretcher before Ultra Ball for the same Honchkrow (Lucario 3 T6) | -5.0 ± 8.0 | no |
| Transceiver for Ariana / Archer instead of a second Proton on turn 2 | -1.7 ± 6.5 / +1.7 ± 7.3 | no: "Proton to set up" is an owner rule |
| Transceiver for Petrel or Proton instead of Ariana (Excadrill 0 T7 / Lucario 5 T8) | -1.7 ± 5.0 / +6.7 ± 6.2 | no: unclear |
| Ariana ahead of Petrel (Lucario 3 T2 / Dragapult 1 T4) | -25.0 ± 7.7 / -3.3 ± 8.2 | no: Petrel's Factory is worth it |
| Ignition Energy, not Brave Bangle, as Ultra Ball's cost (Excadrill 0 T7) | -8.3 ± 6.4 | no |
| Porygon benched before Archer shuffles it away (Lucario 5 T8) | +3.3 ± 4.7 | no: held back late on purpose (`handsOverTheGame`) |
| Deceit for Ariana instead of Proton (Excadrill 0 T9) | -5.0 ± 6.0 | no: an owner rule |

Not misplays: Honchkrow kept in hand behind Articuno's Veil and shuffled away by Archer (owner rule); Hammer In "missed" with Ignition Energy (it
needs a Darkness Energy).

Still open, with the owner: Brave Bangle left in hand, or on the Bench, while the Active hits a Pokémon ex; a bare Honchkrow brought up to free Articuno; Basics benched into Risky Ruins; Petrel or Ariana under Item lock.

## Rocket Feathers keeps an Ariana (the owner, 2026-12-25)

The owner, on "spend every Supporter on a Rocket Feathers that takes no Knock Out?": "it should keep the ariana". Look-ahead off, win rate not
measured. 128 games replayed (seeds 180000 and 181000, 4 opponents): 11 attacks changed, all read.

| Rule | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Without a Knock Out one Ariana stays; the other Supporters still go, up to a Knock Out in two attacks. She goes when a Transceiver or Miracle Headset in hand gets her back, or the Supporters left Knock Out next turn without her. Starmie 5 T6 (180000): +39.4 ± 6.0 points in 80 playouts; Excadrill 5 T10: -7.5 ± 3.5; Excadrill 11 T4 (181000): +32.0 ± 6.8 | `featherPicks` in `engine/cards/handAttacks.ts` | `krow-feathers-keeps-ariana`, `handAttacks.test.ts` | yes |
| Giovanni goes in her place even with 3 Prizes or fewer left | -11.0 ± 3.5 (Dragapult 1 T12) and -18.0 ± 5.6 (181000, Dragapult 6 T13) against keeping both | | no: near our last Prizes one Giovanni stays too |
| Giovanni stays too when only the opponent is at 3 Prizes or fewer | -16.0 ± 3.9 (181000, Lucario 9 T8), -3.0 ± 5.0 (Lucario 22 T7) | | no |
| With Ariana as the only Supporter, the turn's Energy still goes on Honchkrow before she draws (the attack does nothing until then, so no other rule attached it) | `feathersEnergy` in `rocket.ts` | `krow-energy-before-ariana` | yes |

A turn with Ariana as the only Supporter in hand, already past the turn's Supporter, now passes instead of hitting for 60 (Excadrill 3 T10: no difference, 0.0 ± 1.8).
