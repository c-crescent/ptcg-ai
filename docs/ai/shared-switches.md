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
