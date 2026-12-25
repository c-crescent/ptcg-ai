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

## The five worst matchups, 2026-12-24

Read 40 games against each of Dragapult, Starmie Froslass, Mega Lopunny, Mega Lucario and Ethan's Typhlosion (seed 1000).
The main cause was a bug, not the plan: **the bot refused to evolve its last Bulbasaur into Ivysaur**. `spendsAttacker`
(`strike.ts`, added in 5d6dfa7 so that Starmie Froslass keeps its last Snorunt for a Mega) counted any Stage 1 that isn't
an attacker as a waste of the Basic, and Ivysaur is one. The deck's row in the standings of 2026-12-24 (19th, 32.5%) was
played with that bug; on 2026-12-25 it was 12th with 48.6%.

Verify, 300 paired games each, no look-ahead, de4a4dc against the build with the kept rows below:

| Opponent | Before | After | Diff | won→lost | lost→won |
|---|---|---|---|---|---|
| Dragapult | 17.7% | 50.0% | +32.3 ± 2.7 | 1 | 98 |
| Starmie Froslass | 22.0% | 49.7% | +27.7 ± 3.0 | 11 | 94 |
| Mega Lopunny | 13.0% | 33.3% | +20.3 ± 2.6 | 6 | 67 |
| Mega Lucario | 24.0% | 44.0% | +20.0 ± 2.5 | 5 | 65 |
| Ethan's Typhlosion | 18.0% | 30.3% | +12.3 ± 2.3 | 7 | 44 |

Every idea, priced on the same 40 games per opponent (columns in the order above; "audit" is `scripts/audit.mjs` with 12
playouts, 24 for Meowth ex, in points of win rate over the 200 games):

| Change | Kept | 40-game win rates | Audit | Read from |
|---|---|---|---|---|
| Start | | 17.5 / 17.5 / 17.5 / 22.5 / 15 | | |
| A Stage 1 on the main attacker's own line is never "spent" (`spendsAttacker`) | yes | 52.5 / 45 / 35 / 40 / 25 | | Dragapult games 2, 8 and 10; puzzle `venusaur-evolve-lone-bulbasaur` |
| Celebi stays put when Venusaur can come down this turn from the hand (`finishesLine`) | yes | 52.5 / 45 / 37.5 / 40 / 25 | | Lopunny game 6 |
| Celebi stays put when the Active already hits for 100 (`celebiStep`). Narrows the owner's rule of 2026-12-08 (no Knock Out: Celebi goes up) | yes | 52.5 / 50 / 42.5 / 40 / 25 | +0.8 ± 0.6 | Starmie Froslass game 0; puzzle `venusaur-celebi-stays-when-active-hits` |
| Grass about to go to the Bench goes on the Active Ogerpon when that gives it its attack (`feedActive`), unless a Knock Out line wants it | yes | 50 / 50 / 42.5 / 45 / 22.5 (before the Knock Out exception) | +0.6 ± 0.4 | Lucario game 36; puzzle `venusaur-feed-the-active-ogerpon` |
| The same, but ahead of Trainers and evolutions | no | 50 / 50 / 40 / 45 / 22.5 | +0.5 ± 0.5 | loses 5.6 points a play when it goes before a Trainer |
| A Benched Ogerpon one or two Grass short is fed and brought up to attack | no | 52.5 / 47.5 / 32.5 / 40 / 25 | −0.3 ± 0.3 | goes ahead of Venusaur's evolution |
| Ultra Ball waits while its cost would take the turn's draw or search Supporter | no | 50 / 45 / 37.5 / 42.5 / 25 | | the Ultra Ball then went unplayed in 3 games |
| That Supporter is played before the Ultra Ball instead (Typhlosion game 1, turn 2: Dawn discarded for a Bulbasaur) | no | 50 / 45 / 35 / 40 / 25 | +0.5 ± 0.5 | 21 plays, no gain in games won; shared code |
| Ultra Ball takes Meowth ex for Lillie's Determination with 3 cards or fewer in hand | no | 52.5 / 45 / 37.5 / 42.5 / 25 | 0.0 ± 0.1 | 9 searches changed |

The Celebi and Ogerpon rules are for this deck only (`forVenusaur`): Hydrapple Meganium also plays Celebi, and it and Basic
Box play Ogerpon, but neither was measured.

Still open: Boss's Orders takes a fresh Ethan's Cyndaquil rather than a Quilava with Fire Energy about to evolve
(Typhlosion games 10 and 32); Night Stretcher played for a Grass took an Ogerpon (Lopunny game 20, turn 7); Items stay in
hand under Resentful Refrain (Lopunny game 21); about a quarter of the turns start with no Supporter in hand.

## Misplay review (2026-12-25)

32 games (seed 170000, 8 each: Mega Lucario, Dragapult, Alakazam Dudunsparce, Starmie Froslass), most of them read whole, all
replayed after the fixes with the turns that changed read. Look-ahead off. Win rate not measured: these are clear mistakes.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| After a Knock Out, Bulbasaur or Celebi went up with a Benched Ogerpon that Knocks Out next turn (`ogerponPromotion` read the board with the opponent's turn flags, "already attacked", so it never fired) | `solar.ts`: fresh turn flags | `venusaur-ogerpon-up-for-ko`, `venusaur-ogerpon-up-not-celebi`, check `slowPromotion` | yes |
| The Active Ivysaur took a Knock Out and stayed Ivysaur, though Solar Transfer keeps the Knock Out for Mega Venusaur ex | `solarKnocksOut` | `venusaur-evolves-with-solar-transfer` | yes |
| Ultra Ball discarded Bug Catching Set, or went before it (shared) | `orderForNeed`: Bug Catching Set before a search that discards | `venusaur-bug-set-before-ball` | yes |
| Teal Dances left unused, with Bug Catching Set or Night Stretcher in hand (shared) | `dance.ts`; `isDeadCard`, `searchScore` and `recoverPick` count the dances left | `venusaur-bug-set-for-dances`, `venusaur-bug-set-takes-grass`, `venusaur-stretcher-takes-grass`, check `danceLeft` | yes |
| Night Stretcher took a Grass over the Bulbasaur whose Ivysaur was in hand | the next Stage in hand goes first (it lost a won turn, Starmie Froslass game 4, turn 9) | | no |
| Scoop Up Cyclone on an undamaged Benched Mega Venusaur ex, evolved again the same turn | `endangered` leaves it alone | `venusaur-no-scoop-on-fresh-bench` | yes |
| Ultra Ball paid with the Forest of Vitality that Dawn's line would have used this turn | `dawnUnderForest`; Forest stays in hand with an Ivysaur (`evolvesUnderForest`) | `venusaur-dawn-under-forest` | yes |
| Boss's Orders for 1 Prize before the Teal Dances that reach a 2-Prize Knock Out | the dances first in a Knock Out line with a gust | `venusaur-dance-before-gust` | yes |
| The turn's Grass on an Active Bulbasaur about to fall | `grassOffBulbasaur` | `venusaur-no-grass-on-falling-bulbasaur` | yes |
| A lone Ivysaur fell for the last Prize with Mega Venusaur ex in reach (shared) | `savesTheGame` in `searchScore` | `venusaur-evolution-saves-the-game` | yes |
| The only Air Balloon on an Active that retreats for 1 | `balloonFor` | `venusaur-balloon-for-venusaur` | yes |
| Dawn took an Ogerpon, and Ivysaur and Mega Venusaur ex had no Bulbasaur | the plan's search list | `venusaur-dawn-takes-bulbasaur` | yes |

Suspected and dropped: Fezandipiti ex retreating into Regigigas (it hides 2 Prizes); a Tera Orb shuffled away (no Ogerpon left in the deck);
Lillie's Determination before evolving Ivysaur (evolving first left the Knock Out one Grass short).

Still open, small: a turn passes without an attachment when both the Active and Fezandipiti ex are about to fall (Lucario game 0, turn 5);
Traverse Time finds nothing where Solar Cutter would do 30 (Starmie Froslass game 7, turn 4); Ultra Ball discards Judge, the only Supporter, and
keeps Mega Venusaur ex (check seed 1000, game 13, turn 4: paying Mega Venusaur ex +15.0 ± 7.1 points in 120 playouts). Judgement calls are with the owner,
among them Boss's Orders on a bare Riolu for the Prize the Active Solrock gives too (`denies` in `koPlan.ts`, an owner rule; check game 9,
turn 6: Lillie's Determination instead +25.4 ± 6.5 points in 120 playouts).

Every-deck check (97281cf against c23d368, 380 games): 23 games changed, 14 of them this deck's. 2 were worse: that gust, and Hydrapple
Meganium game 7 (open in its notes). Of the 9 `danceLeft` flags 8 were false alarms, and the check is narrower now; the ninth is small and
open in `basic-box.md`.

Open, from the every-deck check after the Hydrapple Meganium review (2026-12-25, Mega Lucario, check seed 1000): Ultra Ball paid with Dawn and
the Tera Orb that finds the same Ogerpon ex (game 8, turn 3, check `paidForFree`). Playing the Orb first lost 15.2 ± 4.0 points in 240 playouts,
because Dawn was then played over Lillie's Determination. Which of the two is the turn's Supporter needs a look first. Also Scoop Up Cyclone paid
with a Tapu Bulu in hand (game 3, turn 6; +1.7 ± 1.2 for Tapu Bulu in 120).
