# Mega Venusaur tuning

## Game-by-game fixes, 2026-12-14

Survey, 40 games against each deck with a plan (seed 1000): weakest against Alakazam Dudunsparce (22.5%), Mega
Lopunny (27.5%) and Mega Lucario (40%); 45–90% against the rest. Read lost games against Lopunny and Alakazam.

1. **Solar Transfer's Knock Out counted only the Grass in play** (Lopunny game 2, turn 7). 8 Grass in play, Night
   Stretcher and Scoop Up Cyclone in hand: all 8 on one Ogerpon, Night Stretcher for a Grass, Teal Dance, scoop the
   damaged Venusaur, and Myriad Leaf Shower takes Mega Lopunny ex (330, 3 Prizes). The bot scooped first, evolved
   Venusaur again and hit for 240. Now `solarTargets` counts the Grass still to come this turn (`comingGrass`: the
   hand's and one from Night Stretcher, up to the turn's attachment and each unused Teal Dance), and `feedStep`
   brings it in before the retreat or the scoop. Puzzle `venusaur-stack-ogerpon-for-ko`.
2. **The bank sat on the Active Venusaur against Powerful Hand** (Alakazam game 9, turn 6). Alakazam's hand was 13;
   the bot moved all 10 Grass onto Venusaur and Jungle Dumped Alakazam, and the next Alakazam (hand 19) took Venusaur,
   3 Prizes and all 10 Grass. `oneShotLooms` now counts a hand attacker (the opponent plan's `handAttack`, in play or a
   Stage away) at its hand + 6 cards. When Venusaur could be one-shot, the Knock Out goes to an Ogerpon (or Tapu Bulu,
   Regigigas) before Venusaur, and Air Balloon goes on before the retreat. Puzzle `venusaur-no-bank-vs-powerful-hand`.

Verify, 300 paired games against the last commit (9e88ce5):

| opponent | before | after | diff | won→lost | lost→won |
|---|---|---|---|---|---|
| Alakazam Dudunsparce | 29.7 | 32.7 | +3.0 ± 2.4 | 22 | 31 |
| Mega Lopunny | 31.3 | 30.7 | −0.7 ± 1.4 | 10 | 8 |

Neither is a clear change. Lopunny's losses are mostly the second fix against Mega Froslass (game 104: Ogerpon took
the Knock Out on a Dunsparce, Venusaur paid 2 Grass to retreat, and the deck ran short of Grass later).

Still open: the 40-game Lopunny losses were mostly Gale Thrust (230) taking an Ogerpon a turn while Venusaur's 240
doesn't Knock Out a 330 Lopunny; Mega Lucario wasn't read.
