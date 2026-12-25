# Festival Lead: bot assumptions

From the bootstrap Q&A (2026-12-09). The deck list is `src/opponents/decks/Festival Lead.txt`. The plan is
`src/ai/strategy/festivalLead.ts`. **Status**: ✅ in the plan, ⚠️ partly, ❌ needs new bot code.

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Dipplin (Do the Wave, 20 per Benched Pokémon) is the main attacker, aiming at a one-hit Knock Out. Seaking and Goldeen are secondary. | ✅ attackers |
| 2 | Go first. | ✅ goFirst |
| 3 | A Festival Lead Pokémon (Dipplin, Goldeen, Seaking) stays Active so Thwackey's Boom Boom Groove runs every turn. | ⚠️ promotion order only; nothing forces a Lead Active when only Thwackey/Grookey can be |
| 4 | Dipplin never retreats; it is replaced after a Knock Out. Goldeen, Seaking and Thwackey may retreat. | ✅ `noRetreat` (bot.ts `greedyAction`) |
| 5 | Goldeen starts Active when it can; it carries the Air Balloon and is promoted after Dipplin falls. | ✅ setupActive, attach |
| 6 | Going second, the Dragon Applin (TWM 126, Find a Friend) starts. | ✅ `{ attack: 'Find a Friend' }` selector |
| 7 | Board: 3 Thwackey, 2 Festival Lead lines, Shaymin (Slowking, Mega Excadrill, other decks) or Rabsca (Dragapult, or Shaymin Prized). Since 2026-12-24 Shaymin comes before all of it against decks whose attacks damage the Bench (`benchSnipers`: Slowking, Starmie Froslass). | ✅ board, benchOnly. Shaymin Prized (in the Prize cards) is read by elimination, as a player would: it is in no zone the bot can see (hand, play, deck, discard pile); the bot never looks at its Prize cards |
| 8 | Fill the Bench only when this turn's Do the Wave needs it for a Knock Out. | ✅ `benchForKnockOut` with `minPrizes: 1` (koPlan.ts), Dipplin Active. The board plan still benches what it wants first |

## Festival Grounds
When a second attack adds a Prize (two hits Knock Out the Active, or a Knock Out then a second on the promoted
Pokémon), to replace a harmful Stadium (Legendary Pyroduct), before Lillie's (so it isn't shuffled back), and as soon as
a Lead is Active. Never for its Special Condition cover. ✅
`secondAttackAdds` (conditions.ts), `uses`. (The `festivalGroundsEarly` switch was made the default.)

## Boom Boom Groove search order
Thwackey for every settled Grookey with none in hand, the first Dipplin line, Energy, Festival Grounds, what the
Knock Out needs (Brave Bangle, Boss's Orders, Kieran, Gladion's: `knocksOutWith`), then Poffin, Lillie's, Air Balloon. ✅

## Trainers
- Boss's Orders, Kieran and Gladion's Final Battle are Supporters: one a turn, only for a Knock Out. ✅ `forKnockOut`
- Brave Bangle goes on Dipplin or Seaking against an Active ex. ⚠️ approximates "needed for the Knock Out"
- Gladion's must be the last card in hand: the hand is played out, then Ultra Ball discards the last 2 and finds nothing,
  then Gladion's (Secret Box when the hand is 5: it discards 3). ✅ `lastCardTakesPrizes` (Gladion's alone would take a Prize the attack doesn't), `lastCard` (bot.ts: the
  search takes nothing, Ultra Ball skips the spare-cards and finds-nothing holds), Ultra Ball `uses` (exactly Gladion's,
  Ultra Ball and 2 more cards, Energy attached). ⚠️ Only that exact 4-card hand; a bigger hand of unplayable cards isn't emptied
- Secret Box also fetches Gladion's (a Supporter), the chain's start: with Gladion's still in the deck and exactly Secret Box
  plus 3 other cards in hand, it discards 3 and takes Gladion's alone, which is then the last card. Groove finds the Secret Box
  at 3 cards. ✅ `ROUTES` (`fetch`), `lastCardFindable`, search `from: ['Secret Box']`, tested. It takes more than Gladion's, one card per kind
  and only what will be played out before it: Brave Bangle (Dipplin Active vs an Active ex, no Bangle in play), Festival Grounds
  (when `groundsWanted`), Buddy-Buddy Poffin (room on the Bench), Poké Pad for a Dipplin to evolve into. What the Knock Out still lacks
  (Energy) comes from Groove after it. The route's Knock Out check counts a Brave Bangle (in hand, or fetched) on the Active;
  not Poffin's extra Bench or Grounds' second attack
- Groove can find the outlet: with Gladion's in hand and the hand one card short of an outlet's size (3 for Ultra Ball, 4 for
  Secret Box), Groove searches it first, then it trims. ✅ `search` (`outletWanted`), Secret Box `uses`, tested
- Groove after Gladion's, for what the Knock Out still needs, except when it would find that outlet (Thwackey never while Gladion's alone would take a Prize). ✅ (The
  `festivalGrooveAfterGladion` switch was made the default.)
- Discards by matchup: the unused Rabsca/Rellor or Shaymin, the 4th Thwackey, Lillie's once set up. ✅
- Seaking's Rapid Draw whenever it can attack (was: only for a Knock Out or a short Bench; changed 2026-12-10). ✅

## Owner's pilot notes from a Mega Lucario loss (2026-12-09, seed 1005)
- Gladion's Final Battle is never an Ultra Ball discard; Seaking, then Boss's Orders, are. ✅ `keep`, `discard`
- Groove: a Thwackey for a waiting Grookey first, then Lillie's (empty hand); Festival Grounds (a Lead Active) before the
  next Dipplin; Energy only with none in hand; Gladion's once a Knock Out is covered (`canKnockOut`) and from Secret Box
  after a Supporter is played. ✅ `search`. (Fetching Gladion's unconditionally measured -2.7: it held Groove back.)
- Groove waits for Lillie's when it is in hand (it shuffles the finds away). ✅ Thwackey `never` rule
- A spare Energy goes to a Benched Applin before a second on the Active Dipplin (since 2026-12-10 only a spare one: the
  hand's only Energy is held, see "No dead turns" below); Brave Bangle goes to a Benched
  Dipplin/Seaking/Applin unless the Knock Out needs it on the Active (koPlan). ✅ `attach`
- Result: 24.3% -> 26.0% vs Mega Lucario (300 paired games, +1.7 ± 1.7). Still ~50 points under the owner's expected 75%.

## Knock Out line (2026-12-09 Gladion's tuning vs Mega Lucario)
Root cause of the few Gladion's plays (0 of 40 games): the Knock Out search never played out the rest of the hand, and
Poffin's Bench fill wasn't modelled. Fixed in `koPlan.ts` (`withEmptiedHand`: Poffin, Basics, Energy, Tools and a Stadium
before Gladion's; `fetchesLine` accepts the plan's bench Basics); Groove waits when the best line uses Gladion's.
- `festivalLines.ts` (`koLines`, `bestKoLine`, condition `koLineNeeds`) and `festival-lead-ko-table.md`: what each board plus
  modifiers reaches, used by Groove's search to fetch the one piece a line lacks.
- Kieran and Gladion's are both Supporters: never together. Lillie's with Gladion's in hand shuffles it away: once 2
  Thwackey and 2 Festival Leads are out (`setUpEnough`) it is never played and is a discard. With Gladion's in hand,
  Kieran and Lana's Aid are discards too.
- Results vs Mega Lucario (300 paired games each, all within noise): 25.3% to 26.0% for the hand-emptying line; the rest flat.
- Still open: Gladion's was in hand at 249 of the turn-starts recorded, 168 with another Supporter and only 46 with an outlet
  (Ultra Ball, Secret Box); Benches are usually 2 to 4. Read those turns next.

## Game-by-game fixes vs Mega Lucario (2026-12-10)
Baseline at c90cb6e: 21.0% (300 games, seeds 1000+). Over half of Festival Lead's turns ended without an attack, and
Gladion's Final Battle was played in 10 of 300 games (won 50% of those).
- Groove takes the first Dipplin line before Festival Grounds (the user's order; Grounds went first whenever a Lead was
  Active). Game 21 turn 4. Flat (-0.7 ± 0.7, 4 games).
- `liabilities: []`: Grookey and Shaymin were held in hand once either side had 3 Prizes left. Game 22 turn 11. +1.0 ± 0.7.
- An Active evolves into a form that keeps its Abilities and survives their Active's hit (Goldeen into Seaking,
  `survivesIfEvolved` in moves.ts). Game 16 turn 5. Flat (1 game).
- The Knock Out search empties the hand for Gladion's with evolutions, Poké Pad (a Basic to bench) and an outlet for the
  dead cards left: Ultra Ball (2, fetching a Basic to bench) or Secret Box (3), also early with a playable card as fodder
  (`withEmptiedHand` in koPlan.ts). Gladion's games 10 -> 28, +1.0 ± 0.9.
- Default after these: 22.0%.
- Three owner rules changed (measured as switches, then made the default by the user): Lillie's is played even with
  Gladion's in hand; Seaking's Rapid Draw whenever it can; the board wants Seaking, so Goldeen evolves at once. The
  Seaking pair alone: +3.0 ± 1.4. All three: 22.0% -> 30.7% (+8.7 ± 1.8), but Gladion's games 28 -> 21 (Lillie's
  shuffles it away). (A free Ultra Ball measured -1.0 ± 1.4 and was dropped.)
- Result: 21.0% -> 30.7% vs Mega Lucario (+9.7 ± 2.2, 300 paired games: 37 won, 8 lost).
- Still open: 115 attacks into Mega Lucario ex had Gladion's in hand and it would have Knocked Out; a dead card was left
  (a second Festival Grounds, Lillie's, Boss's Orders, Rabsca) and Groove took something else than the outlet.

## Gladion's every turn: tutor lookahead (2026-12-10)
Baseline 30.7% vs Mega Lucario (300 games, seeds 1000+). With Mega Lucario ex Active and Gladion's in hand, Gladion's was
played on 10 of 440 turns; 101 of those turns had Dipplin Active. Game 28 turn 9: Dipplin Active, two Grooves, Gladion's in
hand and no Knock Out line, while Groove for Goldeen + Ultra Ball wins the game. The Knock Out search only played the hand it had,
and Groove's picks were rules one card deep.
- `tutorLine.ts` (shared, any deck): a tutor Ability (a search of the deck for one card to the hand: Boom Boom Groove) tries the
  finds of up to two tutors, unordered, with picks that can't be played this turn left out, and keeps the one whose `bestLine`
  takes the most (`tutorStep` uses the tutor first, `tutorPick` answers its search). The plan's `never` rules for the tutor (but not one that `yieldsToLine`) still
  hold (Groove after Gladion's, Secret Box fetching it). 30.7% -> 34.0% (+3.3 ± 1.4, 300 paired games, 14 won, 4 lost).
  Gladion's plays 23 -> 46. Self-play time about 2x (21s -> 43s for 300 games).
- The Knock Out search's hand-emptying plays Bug Catching Set for nothing and Poké Pad with a full Bench (one card fewer), and a
  search for a last-card deck takes nothing when that keeps a line that ends with Gladion's (`chooseSearchAction`). Game 11
  turn 10: Groove Dipplin + Ultra Ball, retreat into it, Bug Catching Set for nothing, Gladion's: 360 on a full-HP Mega Lucario ex
  (it took 2 cards and hit for 200). 34.0% -> 34.7% (+0.7 ± 0.8). Gladion's plays 55.
- Tried and dropped: a search over every way to empty the hand (outlets with each set of discards, Secret Box fetching the
  Ultra Ball, Night Stretcher): -1.7 ± 1.6 and 4.5x slower.
- Result: 30.7% -> 34.7% vs Mega Lucario. Turns that Knock Out a Mega Lucario ex barely moved (158 -> 162): Gladion's now often
  replaces a two-turn Knock Out. Still open, and larger: 583 of 1328 turns from turn 3 had no attack, mostly with no Energy in
  hand and no Thwackey in play (Applin, Grookey, Goldeen or Thwackey Active). A Dipplin is rarely ready on the Bench at the start
  of a turn (26 of 717 turns with Mega Lucario ex Active), so each turn rebuilds one from an Applin.

## No dead turns: Energy kept, attackers in a stream (2026-12-10)
The user: "keeping energy alive and a continuous stream of attackers so there are no dead turns". Start: 34.7%, 43.9% of turns
from turn 3 with no attack. The Energy was mostly still in the deck (about 3 on the average dead turn): the loss is reaching it.
A turn that starts with a Dipplin in play attacks 9 times in 10; one without, under half. Each step is 300 paired games.
- Ultra Ball keeps a second Energy when the deck has 3 or fewer left (`discardScore`, shared; game 29 turn 2 gave one up).
  Together with the Energy hold below: +1.0 ± 1.8.
- The hand's only Energy isn't put on a Benched Pokémon it alone readies (`heldOffBench` in bot.ts, plan flag
  `holdBenchEnergy`, on for Festival Lead only: other decks ready a Benched attacker on purpose; no turn gained,
  and 55 of 264 put on a Benched Applin were lost to a Knock Out first). A spare one, with another in hand, still goes there,
  and so does Growing Grass (Basic Energy only: its +20 HP counts at once).
  Tried as the switch `holdBenchEnergy`: 38.0% off, 40.3% on (+2.3 ± 1.8); the owner made it the default (2026-12-10),
  replacing the 2026-12-09 pilot note for a single Energy. Held on the first turn's Active as well, it measured -1.3 ± 0.9
  and was dropped.
- Groove takes the Dipplin for a settled Benched Applin while a Dipplin attacks from the Active (`nextAttackerWanted`): +0.3.
- `readySoon` (moves.ts, shared): a free retreat (Air Balloon) into a Benched attacker that the turn's Energy readies, from the
  hand or from a tutor it switches on as the Active, and an Air Balloon on the Active for it. Games 31 turn 6 (Shaymin stayed
  Active with a Balloon in hand) and 59 turn 10 (Goldeen with one). +0.3 ± 0.9. (Free only: with a paid retreat N's Zoroark
  retreated instead of using Subjugating Chains.)
- Promotion: an Applin (a Dipplin still in the deck) before a Thwackey, Grookey or Shaymin; and `strandedIfEvolved`
  (moves.ts, shared): an Active that isn't an attacker isn't evolved into a non-attacker with a Retreat Cost it can't pay and
  an Ability it can't use as the Active (game 84 turn 3: Grookey into Thwackey, stuck two turns with two Dipplins benched;
  Dudunsparce ex, with no Ability, still evolves). +1.7 ± 0.9 (6 won, 1 lost).
- Groove (and Night Stretcher) take an Applin while fewer than 2 Applin/Dipplin lines are in play, not only with none:
  +1.0 ± 0.9 and +1.3 ± 0.8.
- `tutorLine.ts` values an attack this turn (1, below any Prize): a rough look for evolutions, the turn's Energy and a retreat
  (paid, or freed by a Tool). Game 21 turn 4: Groove took Seaking (Rapid Draw) instead of a second Thwackey. 0.0 ± 1.2,
  dead turns 39.7% -> 39.3%.
- Result: 34.7% -> 41.3% (+6.7 ± 2.2, 32 won, 12 lost; 300 paired games), 37.7% without the Energy hold. Dead turns
  43.9% -> 39.3%. What is left is mostly
  a board with no Applin or Dipplin line at all, or an Applin Active with no Thwackey and no Energy: short of cards, not
  misplays. A Bug Catching Set held because the bot reads the top 7 (`searchForLater`) is a peek, not a misplay.

## Setup and bench-outs, toward 50% (2026-12-10)
The user: "continue tuning, target 50%". Start: 41.3%. Of 176 losses, 81 took no Prize at all and 46 ended in a bench-out.
Each step is 300 paired games against the step before.
- Poké Pad's hold (`never` unless a Dipplin or Thwackey needs it) also lets it find the Basic for an evolution in hand, or
  for a line with nothing in play (`grookeyLacking`, `applinLacking`): an Applin for a Dipplin first, then a Grookey for a
  Thwackey, then an Applin, then a Grookey. Games 60 turn 1 (Poké Pad held, a Thwackey in hand, no Grookey) and 57 turn 4 (two
  held beside a lone Benched Goldeen). +4.7 ± 1.9 (23 won, 9 lost); the Applin-first order -0.3 (1 game).
- `wantedSwap` (moves.ts, shared): a free retreat (Air Balloon) into a Benched Pokémon that switches on a tutor the Active
  leaves off, when the Active can't attack (`tutorSwap`). Game 30 turn 7: a Thwackey Active with a Balloon played Lillie's
  instead of retreating into Goldeen for two Grooves. -0.3 ± 0.6 (3 games).
- A search into the hand or onto the Bench takes a Basic first when the Active is alone and no Basic is in hand, for a
  `benchWhenAlone` plan too (`chooseSearchAction`). (2026-12-11: `stranded` now holds for every deck with a plan and
  `benchWhenAlone` is gone; Festival Lead keeps `buildMainFirst: false`, which the new default would otherwise turn on.) Game 55 turn 2: a lone Applin that couldn't evolve yet saved Poké Pad for the Dipplin, attacked,
  and lost to a bench-out. 0.0 ± 0.5.
- `holdBenchEnergy` also holds the hand's only Basic Energy off an Active that isn't an attacker or on the way to one
  (Shaymin, Grookey, Thwackey) when it can't attack with it. Game 37 turn 2 put it on a lone Shaymin, Knocked Out next turn.
  0.0 (2 games).
- An evolution from the hand that adds a tutor (a Benched Grookey into Thwackey) goes before the tutor lookahead
  (`tutorEvolution` in bot.ts), so it sees every Groove. +0.3 (1 game).
- Result: 41.3% -> 45.7% (+4.3 ± 2.0, 24 won, 11 lost). Bench-out losses 46 -> 32, losses with no Prize taken 81 -> 70.
- What is left: most of the 70 losses with no Prize never drew a Supporter that draws (Lillie's is played on every turn it is
  in hand) or an Energy, with no Thwackey for Groove. Ultra Ball for setup was measured before (-1.0 ± 1.4).
  Seen and not fixed: game 42 turn 11 had a win (Poké Pad for Dipplin, evolve the Benched Applin, retreat into it, three
  Grooves for Energy, Boss's Orders and Grounds) that needs a lookahead through an evolution and a retreat before the tutors;
  game 7 turn 10 put Brave Bangle on a Benched Applin where Seaking + Energy + Bangle Knocked Out a Mega Lucario ex.

- Second pass (the final turns of losses one or two Prizes from winning):
  - The tutor lookahead (`tutorLine.ts`) counted a Supporter beside Gladion's in hand as unplayable, so Groove never took
    the Boss's Orders that won (game 217 turn 12). +0.7 ± 0.7 (3 won, 1 lost).
  - Night Stretcher: `recoverCard` (box.ts) wanted Bench room for an evolution card, and the Knock Out search
    (`stretchedEvolutions` in koPlan.ts) now takes an evolution back and evolves it. Game 221 turn 12: the Dipplin for
    the settled Applin Knocked Out the Mega Lucario ex for the game. +2.3 ± 0.9 (7 won, 0 lost).
  - Tried and dropped: a lookahead that plays an Item, an evolution and a retreat to switch the tutors on (-0.7).
  - Result: 45.7% -> 48.7% (+3.0 ± 1.1, 10 won, 1 lost); 41.3% -> 48.7% over both passes. Most other close losses had
    no line (the Dipplins, Seaking or Energy all gone, or too many Supporters in hand for Gladion's).

## Game-by-game fixes vs Mega Lucario and Mega Excadrill (2026-12-22)
40 games each (seeds 1000+), read from the digest and from every turn that ended with no Do the Wave or Rapid Draw while a
search card was in hand. Start: 44.0% vs Mega Lucario, 33.7% vs Mega Excadrill (300 games). The first numbers are
`audit.mjs` on those 40 games (points of win rate, Lucario / Excadrill, 8 or 12 playouts): rough.

| What it does | Audit | Kept |
|---|---|---|
| Poké Pad with a Lead Active and a settled Grookey takes the Thwackey before the Dipplin (its Groove finds the Dipplin), and Groove leaves the next Dipplin to a Poké Pad still in hand. Lucario game 36 turn 3 | +0.6 ±1.4 / -0.9 ±0.7 | yes: a card more on the board, flat in numbers |
| Tried with it: Groove leaves the Thwackey to a Poké Pad in hand | -25, -17, -17, -17 on the plays read | no: the second Groove comes too late in the turn |
| Goldeen is benched whenever there is room (`keepBenching`); the board kept places for 3 Thwackey. Excadrill games 0 turn 3, 15 turn 4 | +3.1 ±2.5 / 0.0 ±1.8 | yes |
| Tried for it: Seaking ahead of the third Thwackey on the board | -0.9 ±1.1 / -0.9 ±2.0 | no: Poffin and Poké Pad then took Goldeen over a Grookey |
| Ultra Ball for a first Lead waits until Poké Pad, Poffin and Bug Catching Set are played. Game 29 turn 2 discarded two of them (-33 to -58 in each audit) | not run alone | yes |
| Ultra Ball for the Dipplin when the Active Applin has its Energy and 2 or more are Benched. Game 34 turn 3 attacked for 10 instead of 100 | +1.7 ±1.7 (1 play, +67 ±14) / 1 play, not audited | yes |
| Secret Box takes the Air Balloon when the Active is no Lead and one is Benched. Lucario game 12 turn 3 | 0.0 (1 play) / no play | yes: correct on the board |
| The hand's only Energy does go to the Bench when the Active survives, can't attack and can't pay its retreat (next turn's Energy pays that): an exception to `holdBenchEnergy` | 0.0 (2 plays) / +0.6 ±1.0 | yes |
| Groove takes Lillie's with 4 or fewer cards in hand, no Energy and nothing to attack with | -0.3 ±0.3 / +0.9 ±1.0 | no: flat |
| Lillie's played with the Knock Out covered, unless Gladion's is in hand (against the owner's rule) | +0.6 ±0.6 / +0.3 ±1.2 | no: within the error, the owner's rule stays (switch `festivalLilliesOnKo`, removed 2026-12-23) |

- Result, all kept fixes together (300 paired games each): Mega Lucario 44.0% -> 47.0% (+3.0 ±1.8, 19 won, 10 lost), Mega
  Excadrill 33.7% -> 35.7% (+2.0 ±1.9, 19 won, 13 lost). Neither is clear on its own. The look-ahead was off.
- Not a misplay: Shaymin kept Active with an Air Balloon on (Excadrill game 10 turn 7): Jamming Tower was in play.
- What is left: mostly a Thwackey, Grookey or Goldeen Active with no Energy in hand (71 of the 175 dead turns
  from turn 3 in the 80 games), short of cards; and a Thwackey Active that can't pay its Retreat Cost of 2.

### More losses read (2026-12-22, second pass)
8 more lost games of the 300-game runs (Lucario 54, 98, 114; Excadrill 140, 160, 241, 296; and 254 in part), then a count of each
misplay over all 600. Audits on the 40-game batches (Lucario / Excadrill, 8 to 32 playouts): rough.

| What it does | Audit | Kept |
|---|---|---|
| Groove's wait for Gladion's gives way to a better Knock Out (`yieldsToLine`), and ends when nothing else is left to play (`releasedTutor`). Dead cards kept Gladion's from being the last card and the Grooves went unused: Excadrill game 140 turn 5 (three), Lucario game 140 turn 7 (three, 2 Prizes there), and game 98 turn 11 waited until Lillie's was the turn's Supporter. The Secret Box chain still holds it | 0.0 (1 play) / +0.6 ±0.4 (4 plays) | yes |
| Night Stretcher takes the last Dipplin for a Benched Applin, not a Grass Energy, when none is left in the deck and the Energy is covered. Excadrill games 140 turn 13 and 160 turn 11: an Applin with Energy and no Dipplin to evolve into, with a Knock Out that wins in reach | no play / +0.9 ±0.9 (1 play) | yes |
| A drawing attack that takes the deck's last card gives way to a Benched attacker that doesn't draw (`drawsOut`, every deck). Lucario games 114 turn 13 and 254 turn 11: Rapid Draw decked itself with charged Dipplin Benched. 5 deck-outs in 600 games, 2 of them this | no play | yes: correct on the board |
| Rellor is benched with 2 or fewer on the Bench (against the owner's rule). Excadrill game 296 held it from turn 3 to 13 | +0.2 ±0.2 (1 play) / +0.3 ±0.2 (3 plays) | no: 4 plays in 80 games, the owner's rule stays (switch `festivalRellorShortBench`, removed 2026-12-23) |
| Tried: the Knock Out search feeds Ultra Ball a Basic that could be benched | puzzle not changed | no: did nothing |

- Not verified at 300 games. The three kept fixes together flipped none of the 80 games of the small batches
  (50.0% and 32.5% before and after): they are rare plays.
- Seen, not built: Excadrill game 160 turn 5 (Genesect ex alone, a win with Festival Grounds, Bug Catching Set's 2 cards fed to
  Ultra Ball, then Gladion's) and game 140 turn 13 (13 cards emptied through Secret Box and both Ultra Balls, for a 340 HP
  Knock Out). Both need the wide search for emptying the hand, which measured -1.7 ±1.6 and 4.5x slower.

## The five worst matchups, 2026-12-24
Start: the deck standings of 2026-12-24 (`tournament-standings.md`). Lost games of 300-game runs were read turn by turn
against Slowking, Starmie Froslass, Dragapult, Mega Excadrill and Dhelmise. The main cause: Shaymin sat at the bottom of the
search order while Slowking's and Starmie Froslass's attacks took 667 and 419 Benched Pokémon in 300 games each.

Verify, 300 paired games each (seeds 1000+), no look-ahead, main at 0e51222 against the same with every kept row below:

| Opponent | Before | After | Diff | won→lost | lost→won |
|---|---|---|---|---|---|
| Slowking | 28.7% | 66.0% | +37.3 ±3.2 | 11 | 123 |
| Starmie Froslass | 23.0% | 33.3% | +10.3 ±2.8 | 22 | 53 |
| Dragapult | 27.3% | 34.0% | +6.7 ±2.4 | 17 | 37 |
| Dhelmise | 28.7% | 34.3% | +5.7 ±2.6 | 22 | 39 |
| Mega Excadrill | 38.3% | 36.7% | -1.7 ±2.5 | 31 | 26 |

The Slowking bot's play has no answer to Shaymin (gusting it up first), so expect less against a person.

Every idea. Audit: `audit.mjs` on 40 games per opponent, points of win rate (Starmie Froslass / Mega Excadrill / Dragapult /
Slowking), 4 playouts: rough.

| What it does | Measured | Kept |
|---|---|---|
| Shaymin first (board, Poké Pad, Groove, Ultra Ball, Night Stretcher) where the opponent's attacks hit the Bench (`shayminFirst`). Narrows the owner's rule that Poké Pad isn't spent on a Shaymin | 100 paired: Slowking +35.0 ±5.6, Starmie Froslass +7.0 ±4.3 | yes |
| The same for Rellor and Rabsca against Dragapult | 100 paired: -1.0 ±4.8 | no: flat |
| A working Spherical Shield counts (`benchCounterDamage`), and a Basic isn't held back when the Active or a Benched one gives the Prize anyway (`winsByCounters`): shared. Dragapult game 0 turns 17 and 19 | 0.0 / 0.0 / +7.2 ±2.8 / 0.0 (24 plays) | yes |
| Lana's Aid takes as many useful cards as it may, not one (`recoverPicks`, shared: Ethan's Typhlosion). Starmie Froslass game 9 turn 6 | Starmie Froslass 0.0, Dhelmise +0.3 ±0.3 | yes |
| Groove held for Gladion's no longer holds the evolution into Thwackey (`abilityOnly`). Starmie Froslass game 2 turn 3 | see below | yes |
| Groove takes no Festival Grounds while it is in play. Dhelmise game 7 turn 12 | see below | yes |
| Secret Box waits for a playable Poffin, Poké Pad or Bug Catching Set, which it discarded. Starmie Froslass game 190 turn 1 | see below | yes |
| Air Balloon on a stuck Active also for a swap that switches Groove on (`freeingTool`, shared). Starmie Froslass game 1 turn 8 | see below | yes |
| Poffin takes one Grookey for a Thwackey in hand. Mega Excadrill game 4 turn 3 | see below | yes |
| Ultra Ball for a Lead not with a Dipplin in hand for an Applin in play, nor when it costs the Lillie's of a small hand. Starmie Froslass game 7 turn 2, Mega Excadrill game 7 turn 10 | see below | yes |
| Poké Pad finds a second Applin, or a Lead when none is Benched or in hand. Mega Excadrill game 1 turn 12 held three | +2.2 ±1.4 / +1.3 ±1.3 / -1.9 ±1.1 / +0.3 ±2.2 | yes: about flat |
| Groove takes a Goldeen in that last case | 0.0 / +0.6 ±0.6 / 0.0 / 0.0 | yes |
| Groove takes Festival Grounds before the next Dipplin when Dipplin has its Energy. Mega Excadrill game 4 turn 9 | 0.0 / +0.6 ±0.6 / 0.0 / 0.0 | yes |
| A settled Goldeen Active with an Energy: Poké Pad, Groove or Ultra Ball fetch the Seaking (Rapid Draw this turn), after the Dipplin of a settled Applin (ahead of it, it lost 12 to 19 points a play). Dragapult game 5 turn 6 | +1.3 ±1.5 / 0.0 ±0.9 / -0.9 ±1.0 / 0.0 | yes: flat |
| Basic Energy pays the retreat of a stuck non-attacker when the hand covers it and a Benched attacker is ready (`stuckActiveEnergy`, shared). Dragapult game 114 turn 7 | 0.0 / 0.0 / +0.6 ±0.6 / +0.6 ±0.6 (2 plays) | yes |
| Ultra Ball before Lillie's when nothing can be Knocked Out | -1.9 ±2.4 / -3.8 ±3.8 / -1.9 ±1.4 / +0.3 ±0.7 | no: loses |
| Rellor benched behind a lone Active | not measured | no: the owner's rule stays, and it was flat on 2026-12-22 |

- "See below": seven rows (Lana's Aid included) ran as one group against Starmie Froslass, 300 paired games: +1.7 ±2.0.
- Puzzles: the `fl-` puzzles added 2026-12-24 hold seven of these positions.
- Other decks and the shared changes: 100 paired games each, no difference in win rate (Alakazam Dudunsparce, N Zoroark and
  Slowking against Dragapult, Basic Box against Mega Lucario, Ethan's Typhlosion and Mega Lucario against Mega Excadrill).

## The second attack after a Knock Out, and Secret Box for Gladion's (2026-12-25)

From the misplay checks, both against Mega Lucario, seed 1000. Each turn was played on from its position before anything was built.

| Turn | Played on | Fix | Kept |
|---|---|---|---|
| Game 9, turn 12: Secret Box kept Lillie's Determination, so Gladion's was not the last card | Paying with Lillie's and both Bug Catching Set, for Gladion's and Brave Bangle: 4 Prizes against 3, every time (85 games; none won either way, the opponent had 1 Prize left) | `outcome.ts` counts the Prize the second attack takes from whichever Pokémon comes up, when the first one Knocks Out. `koPlan.ts` `deadPay` pays with what the turn can't play out, and takes Gladion's, a Tool, and only what can still be played out before it. Poffin goes before Poké Pad fills the Bench. Puzzle `festival-box-pays-for-gladion` | yes |
| The same with fewer than 3 Pokémon on the Bench | A lone Applin on turn 2 gave up its hand for 1 Prize and lost, twice | `paysForLastCard`. Puzzle `festival-no-box-all-in-turn-2` | no |
| Game 7, turn 12: Secret Box paid with the only Grass Energy, not Lillie's | 3 Prizes either way, every time (115 games) | none | no: nothing gained |

Smoke check, 20 paired games each: Mega Lucario 50% to 60%, Mega Excadrill 20% both, Dragapult 30% to 35% (4 lost games won, 1 won game lost). The
win rate wasn't measured further.

## Misplay review (2026-12-25)

32 games on 9ec5610, 8 each against Mega Lucario, Dragapult, Starmie Froslass and Mega Excadrill (seeds 230000 to 230007), all read.
The same games were played again after the fixes, and the first changed turn of each was read. Win rate not measured (10 of 32 before,
13 of 32 after, which says nothing at this size). "Seen" counts what the checks or the changed turns show.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Poké Pad or Ultra Ball ahead of Gladion's took nothing, although a Basic or an evolution could have gone straight into play (7 games) | `playedOutFind` (bot.ts): the find that goes down at once, when the last card is still alone and the line takes as much | `fl-pad-benches-before-gladion`, `fl-pad-evolves-before-gladion` | yes |
| Boom Boom Groove and Night Stretcher took cards that Lillie's Determination, already in hand, shuffled away (11 times) | `findShuffledAway` (bot.ts), every deck for tutor Abilities, plans with `recover` for Night Stretcher: Groove waits for the Supporter. Not for a card with no copy left in the deck, which goes back in on purpose | `fl-stretcher-before-shuffle`, `fl-groove-after-lillies-2`, check `findShuffled` | yes |
| A Basic benched under Risky Ruins with Festival Grounds in hand (7 times) | `ruinsFirst` in the plan; inside a Knock Out line `stadiumBeforeBench` (bot.ts), every deck | `fl-grounds-before-poffin`, `fl-grounds-first-in-line`, check `ruinedBench` | yes |
| Groove took a Buddy-Buddy Poffin with a full Bench | the fallback needs a Bench place | `fl-groove-no-poffin-full-bench`, check `uselessFind` | yes |
| Secret Box paid with a Night Stretcher or a Basic that could be played first | `stretcherFirst`, `basicFirst` in `poorStart`; the Basic only with 6 cards in hand, or the Energy pays for it | `fl-box-pays-stretcher`, `fl-box-pays-grookey` | yes |
| Secret Box paid with the only Energy, and the Active did not attack (caused by the fix above, found on replaying) | Gladion's pays instead when the Box finds it again (`foundAgain`, moves.ts) | `fl-box-keeps-energy` | yes |
| Secret Box took an Ultra Ball with 3 Bench places free, which was paid with the Festival Grounds and Kieran of the same Box for one Goldeen (every-deck check, Mega Lucario seed 1000, game 11, turn 2; -18.5 ±4.9 in playouts, with a Poffin +12.6 ±6.7) | Buddy-Buddy Poffin first from the Box with 3 places free | none | yes |
| Air Balloon on a Thwackey with a Goldeen in hand and room for it | the plan's Tool rule | `fl-balloon-waits-for-goldeen` | yes |
| Groove took a second Gladion's with no Pokémon behind the attacker that could lead | Goldeen first, or the Night Stretcher that brings one back | `fl-groove-lead-behind` | yes |
| Night Stretcher took a third Thwackey with no Festival Lead Pokémon in play | Goldeen first in `recover` | `fl-stretcher-lead` | yes |
| Lana's Aid took 3 Pokémon with no Energy left in hand or deck | `withLastEnergy` (moves.ts), every deck | `fl-lana-energy` | yes |
| Poké Pad took a Seaking to attack, then the Growing Grass Energy went to the Applin (every-deck check, Mega Lucario seed 1000, game 14, turn 7) | `seakingAttacks` counts only a Grass Energy | none | yes |
| Secret Box takes no second Gladion's, and no Festival Grounds already in play or in hand | tried and taken out: they are free picks and pay for the next Ultra Ball. Without them a turn lost its Thwackey (Mega Lucario game 4, turn 3) | none | no |

Suspects dropped: Poké Pad held while nothing it finds can go down (the owner's hold); Bug Catching Set held; a single Energy held off
the Bench (the owner's default); Lillie's not played with the Knock Out covered (the owner's rule).

Open:

- Mega Lucario game 3, turn 20: a win needed Lana's Aid as the source of the Energy, which the tutor look-ahead doesn't see.
- Mega Lucario game 4, turn 11: a win needed both Ultra Balls to empty the hand. The wide search that finds it was rejected before
  (-1.7 ±1.6, 4.5 times slower).
- Mega Lucario check seed 1000, game 3, turn 14: three Grooves for cards that did nothing (`releasedTutor`) left 1 card in the deck ahead
  of Rapid Draw. No cost there. A guard on the deck size could miss a find that Knocks Out.
