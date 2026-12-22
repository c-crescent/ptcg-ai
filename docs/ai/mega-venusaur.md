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

## Turning points against Alakazam Dudunsparce, 2026-12-18

Found with the digest's turning points (`src/ai/tune/turningPoints.ts`), on a 40-game run of the current build
(`ven-now-alak`, seed 1000: 35%). The biggest falls in win chance were mostly in games no misplay counter flagged, and
three of them were one pattern. Games 2, 10 and 34, turn 5: Mega Venusaur ex takes a Knock Out with all 6–9 Grass on
it, and the next turn Alakazam goes from a hand of 10–11 to 19 and Powerful Hand (20 a card) takes Venusaur's 380,
3 Prizes and the whole bank. Win chance about 75–80% → 5–15%.

`oneShotLooms` (solar.ts) reads Powerful Hand as 20 × (their hand + `HAND_GROWTH` 6), so 11 cards read as 340 and
Venusaur as safe. Alakazam's bot hoards to exactly the cards its Knock Out needs, so the measured growth is low
(median 2, 90% at 6 or less, over 704 Powerful Hands), but with Kadabra and Dunsparce to evolve it draws 8–9 when it
needs them (Psychic Draw 3 + 3 + 2, Run Away Draw 3, Flip the Script 3 after a Knock Out). Of 10 Powerful Hand
Knock Outs on a Mega Venusaur ex in the 40 games, those 4 came from a hand of 10–11; the other 6 were seen coming (17+
cards) and came from Boss's Orders on a Benched, unpowered Venusaur (games 19 and 33), which the deck can't avoid while
Venusaur is its engine.

Tried and reverted: a per-plan `handAttack.growth` of 9 for Alakazam. It solved puzzles of games 2 and 34, and
measured worse over 300 paired games (35.7 → 32.3, −3.3 ± 1.6; 16 won→lost, 6 lost→won; the lost ones end a Prize
short in long games). With 9, a hand of 10 reads as a Knock Out on Venusaur, so the Knock Out goes to an Ogerpon from
turn 4–5 on. But an Ogerpon is 210 HP, one-shot by 11 cards, so the bot hands over 2-Prize Ogerpons instead of a
380-HP Venusaur that needs 19 (game 13, turn 6: an Ogerpon took Fezandipiti ex while their Alakazam, with no
Alakazam card in hand to evolve the Active Kadabra, couldn't attack next turn).

Still open, as a switch for the owner if tried: a threat model that compares the attackers, not only Venusaur. Put
the Knock Out on whichever attacker leaves the fewest Prizes exposed for the cards it takes to Knock it Out (an Ogerpon
that falls to any hand isn't safer than a Venusaur that needs 19), and weigh the chance that an Alakazam can attack
next turn (an Alakazam in play with Energy or a retreat, or an Active Kadabra and the odds of an unseen Alakazam in
their hand) instead of "in play or a Stage away" anywhere.
