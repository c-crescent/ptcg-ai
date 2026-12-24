# Settled switches in shared code

Results of experiment switches that applied to every deck, settled 2026-12-23. Paired self-play, look-ahead off, the switch on for the
deck's side only. Points of win rate, pooled over the matchups.

| Switch | What it did | Result | Kept |
|---|---|---|---|
| `refrainDump` | Plays the hand down before the turn ends, so Mega Froslass ex's Resentful Refrain can't Knock Out the Active (`refrain.ts`) | vs Mega Lopunny: +0.8 ± 0.3 (900 games, 8 won, 1 lost). Mega Lucario +1.3 ± 0.7, Mega Excadrill +1.3 ± 0.7, Dragapult -0.3 ± 0.3 | yes |
| `refrainHoldDraw` | Held back a draw card that would leave too many cards for Resentful Refrain | vs Mega Lopunny: -0.6 ± 0.4 (900 games, 5 won, 10 lost) | no |
| `routeTurns` with `routeTurnsAll` | Aims the attack, or a Boss's Orders, by the fewest attacks to win instead of the most Prizes now, in every deck (`koPlan.ts` `routeChoice`) | Mega Lucario and Mega Excadrill against both: +0.4 ± 0.1 (5200 games, 33 won, 14 lost). Other decks not measured | yes |
| `routeTurnsIdle` | The same with no Knock Out line | -0.1 ± 0.3 on top of the two above (1200 games, 4 won, 5 lost) | no |

`routeTurns` alone reached only Mega Garchomp Z, the one deck without its own plan: +0.2 ± 0.2 (600 games).

## Energy that does nothing where it goes (2026-12-24, a tester's report)

"The bot attaching 2 Fire Energies to a Dragapult." With no attacker short of the Energy in hand, `chooseAction`'s fallback
put any spare one on the Active, used or not. `idleEnergy.ts` now judges it: a Basic Energy is idle when no attack of the
Pokemon (or of what it evolves into in this deck) gets closer to being paid, no attack or Ability makes use of more, and it
doesn't go toward the Active's retreat. An idle one stays in hand, also ahead of a shuffle, and the look-ahead can't pick it.
A deck without a plan (Mega Garchomp Z) uses `plainAttachment` instead: the Pokemon that grows into the biggest attacker the
Energy helps.

Counted over the same 20 games a deck against Mega Lucario (seed 1000, no look-ahead), hand attachments that brought no
attack closer and had no other use: Mega Garchomp Z 41 -> 9 (all 9 pay a retreat), Dragapult 4 -> 1 (a second Darkness on an Active Munkidori,
so a retreat doesn't take the one Adrena-Brain needs). Kept on purpose: what a
plan's own `attach` and `manualAttach` rules ask for (Festival Lead, Basic Box, Mega Rayquaza), Crustle's wall (`wall.ts`) and
the Alakazam line's spare against a deck that discards Energy (`idleOnLine`). The win rate wasn't measured. The digest
counts these as `idleEnergy` (`misplays.ts`).
