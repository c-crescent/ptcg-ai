# Mega Sharpedo

The list is Justin Stites's (25th at Regional Las Vegas, December 2026, https://limitlesstcg.com/decks/list/30235), card for card.
Planned and built by Claude, reviewed by the owner (2026-12-24): "Tatsugiri is extremely important to the running of the deck. The
combo is to retreat to it to find a supporter for turn, then use Pecharunt to push Sharpedo up and activate poison", which "only
work[s] with a Sharpedo already evolved".

The plan is `src/ai/strategy/megaSharpedo.ts`; the loop's moves are in `src/ai/finderLoop.ts`, which runs only for a plan with a
`finderLoop`. The Knock Out search knows Toxtricity's Sinister Surge (`surged` in `koPlan.ts`) for those plans only.

## The idea

- **The loop:** Mega Sharpedo ex retreats for free into Tatsugiri, Attract Customers finds the Supporter, Sinister Surge charges the
  Benched Sharpedo and damages it, Subjugating Chains brings it up Poisoned, and Hungry Jaws hits for 270 (310 with Binding Mochi).
- **Without a way back up,** a Sharpedo that can attack stays in front. A Carvanha never pays to retreat for the loop.
- **Sinister Surge** is skipped when its 2 counters would bring the target into reach of the next hit or of Phantom Dive's counters,
  unless it takes a Knock Out this turn.
- **Munkidori** always leaves 1 counter on Sharpedo, or Hungry Jaws drops by 150.
- **Crustle** takes no damage from Pokemon ex: Toxtricity with 3 Energy is the main attacker (`toxtricityFirst`).
- **Festival Lead:** the same plan. Dipplin hits Sharpedo's Weakness, 1 Prize for 3, and Toxtricity trades 1 for 1. Team Rocket's
  Watchtower replaces Festival Grounds, without which Dipplin attacks only once.
- **Mega Froslass ex** (Resentful Refrain): the hand goes down before the turn ends (`playsHandDown`).

## Win rates

The current matchup win rates are in `tournament-standings.md`. With the misplay fixes the deck averaged 47.5% over
3600 games (seeds 80000 and 90000, 19 opponents): 53.4% going first, 41.6% going second. The two batches differ a lot over the same
17 decks, 49.7% and 44.9%; the merge of main between them (`idleEnergy.ts`) is not why: -0.2 ± 0.4 on the same deals. So one batch of
100 games per opponent says little about a small change here. The bot chooses to go first.

## What was tried

Two 12-run Plackett-Burman designs, 11 ideas at a time: 600 games per run, 100 each against Dragapult, Mega Excadrill, Mega Lucario,
Rocket's Honchkrow, Mega Lopunny and Alakazam Dudunsparce. Each effect is in points of win rate, about ±1.2.

First round (seed 20000; the plan as reviewed won 50.2%):

| Idea | Effect | Kept |
|---|---|---|
| No preference for Greedy Fang early | -0.3 | no |
| Second Sharpedo line before Toxtricity, Tatsugiri and Pecharunt ex | +1.2; +0.1 in the second round | no |
| Never bench Fezandipiti ex | -0.4 | no |
| No hiding of damaged Pokemon | +0.2 | no |
| Pecharunt ex benched only with a charged Sharpedo | -2.3 | no |
| Binding Mochi early only with a spare in hand | -2.4 | no |
| No Judge alongside a Knock Out | -0.8 | no |
| Munkidori's Energy last | -0.1 | no |
| `weighsReply` | +0.1 | no |
| Tatsugiri not promoted to dig when no Sharpedo has Energy | -2.2 | no |
| Unfair Stamp only with a Knock Out | -1.7 | no |

Second round (seed 30000; with nothing switched on, 53.5%):

| Idea | Effect | Kept |
|---|---|---|
| No Munkidori | -5.5 | no |
| A second Tatsugiri on the Bench | -4.1 | no |
| No Energy on Pecharunt ex | -0.6 | no |
| Pecharunt ex as the second choice for the Active at setup | -0.8 | no |
| Chains only once the hand is played | +0.9 | no: within the error |
| Sinister Surge even when the counters expose the target | -1.1 | no |
| Darkness Energy may be discarded freely; only the last one is kept | +0.1; -0.1 | no |
| Munkidori's Energy before Sharpedo's second against 320 to 340 HP | +0.9 | no: within the error |
| Watchtower down when 2 are in hand | +0.6 | no: within the error |

Misplays found by scanning the 1700 games of seed 70000 (paired against the first version, 1700 games, the same deals):

| Idea | Effect | Kept |
|---|---|---|
| Adrena-Brain never takes the last counter off Sharpedo or Carvanha: when Sharpedo was the only damaged Pokemon its counter went, and Hungry Jaws did 120, not 270, after a Boss's Orders | +0.7 ± 0.3; Boss's Orders without a Prize 21 to 11 | yes |
| Unfair Stamp only into a hand of 4 or more, or when our own new hand is better | 0.0 ± 0.2; stamps into 3 or fewer 41 to 6 | yes |
| Both, on new deals (seed 80000) | +0.1 ± 0.3 | yes: correct plays, no loss |
| The turn's Energy pays the retreat of a stuck Active when a charged Sharpedo waits and Chains can't bring it up | -0.1 ± 0.2 | no |
| The same, also half of Toxtricity's 2, and no evolving an Active Toxel first | -0.2 ± 0.2 | no |

The other Boss's Orders without a Prize are meant: a first hit on a Mega that falls next turn, or a stall for a lone Active. Unfair
Stamp after Lillie's Determination is right too: Lillie's drew it, and their hand was usually 6 to 11 cards.

Tuning session of 2026-12-24, 40 games each against Mega Lucario and Mega Excadrill read turn by turn (seed 100000, look-ahead off).
Priced with `audit.mjs` on those 80 games. The five starred ideas were then run together, 300 paired games per opponent on seed 110000:
Mega Lucario 39.3 to 37.3 (-2.0 ± 2.2), Mega Excadrill 36.3 to 37.0 (+0.7 ± 2.3), no clear change. The last column counts, in those 600
games, the ones each idea was first to change. The two kept were not run on their own.

| Idea | Audit, 80 games | Games first changed (lost to won, won to lost) | Kept |
|---|---|---|---|
| * One Boss's Orders in hand counts as one gust, not one for every Benched target (`prizeMap.ts` `turnsToWin`, every deck): it attacked a 1-Prize Active with Boss's Orders in hand and a 2-Prize Knock Out on the Bench | +0.2 ± 0.3 (Mega Excadrill only) | 12 (2, 1) | yes: a counting mistake |
| * Judge to dig for the Energy an Active Mega Sharpedo ex is missing, with none in hand and no Knock Out | +0.8 ± 0.8 each opponent, 2 plays | 2 or fewer | yes: the correct play, too rare to measure |
| * A second Carvanha may be fetched while the first is unevolved (`upTo: 1` blocks it even when its `when` is over) | +7.0 ± 1.9 | 261 (39, 42) | no: the audit's gain did not hold |
| * Petrel takes no Supporter and no Unfair Stamp that can't be played this turn, and Poffin with no Carvanha | +1.0 ± 0.4 | 43 (1, 3) | no: nothing gained |
| * Judge into a hand of 6 or more when ours is 6 or fewer and holds no Boss's Orders | +0.6 ± 0.6, 3 plays | 2 or fewer | no: hardly ever fires |
| Attract Customers' 6 cards counted in the wait for the next Boss's Orders | no game changed | not run | no |

## Game-by-game fixes vs its five worst matchups (2026-12-24)

Hydrapple Meganium, Mega Venusaur, Festival Lead, Starmie Froslass and Mega Excadrill (Crustle left out). 40 games each (seed 1000), the
lost ones read. Each idea was a switch, priced with `audit.mjs` (points of win rate; 32 games an opponent, as the lead's fifth of the
batch was stopped early).

| Idea | Changed plays | Audit | Kept |
|---|---|---|---|
| Watchtower replaces Festival Grounds. The general rule (only against Colorless Abilities) held next to the plan's own, so it was never played against Festival Lead | 39 | Festival Lead +4.3 ± 1.8 | yes: a bug |
| Toxtricity is the main attacker against Festival Lead, as against Crustle | 374 | Festival Lead +10.4 ± 6.3 | yes, but see below: most of it did not hold |
| `playsHandDown: 'anyCard'` under Resentful Refrain | 8 | Starmie Froslass +2.9 ± 1.8 | yes |
| No Greedy Fang when its 2 cards let Resentful Refrain Knock Out the Active: Hungry Jaws takes the same Knock Out | 5 | Starmie Froslass +0.6 ± 0.8 | yes: the correct play |
| `weighsReply` again (first tried without the Grass decks, where Cynthia's Garchomp gained 2.8) | 59 | -0.5 ± 0.5 | no: second rejection |
| No more Energy on an Active Sharpedo that falls next turn with it, unless it brings a Knock Out (Myriad Leaf Shower does 60 more for each) | 24 | -0.9 ± 0.5 | no |
| A Benched Sharpedo doesn't come up for 1 Prize or none when it falls next turn | 100 | -0.1 ± 1.1 (Mega Excadrill +5.1 ± 2.6, Starmie Froslass -2.1 ± 3.6, Festival Lead -2.3 ± 2.3, Mega Venusaur -1.4 ± 1.8) | no |
| The Ultra Ball for Pecharunt ex in a Knock Out line keeps the Binding Mochi | 2 | 0.0 ± 0.0 | no: hardly ever fires |

The four kept, together, 300 paired games each (seeds 1000-1299, no look-ahead). Festival Lead and Starmie Froslass were played with the
final code on `661e2c5`; the other three with the switches on `4e59030`, where no game changed.

| Opponent | Before | After | Difference |
|---|---|---|---|
| Festival Lead | 29.3 | 31.7 | +2.3 ± 2.7 (36 games won, 29 lost) |
| Starmie Froslass | 43.3 | 45.7 | +2.3 ± 1.7 (16 won, 9 lost) |
| Hydrapple Meganium | 19.7 | 19.7 | no game changed |
| Mega Venusaur | 11.7 | 11.7 | no game changed |
| Mega Excadrill | 37.0 | 37.0 | no game changed |

With switches Festival Lead measured +4.0 ± 2.9: its bot reads our plan, and a switch is off while the opponent decides. So a switch in a
plan's attackers has to be measured again as plain code.

Also changed but not measured: Watchtower over Crustle's Festival Grounds, and the hand against Mega Lopunny's Mega Froslass ex.

## Misplay review, 2026-12-25

8 games each against Mega Lucario, Hydrapple Meganium, Dragapult and Festival Lead (seed 130000, no look-ahead): 12 read whole on cb4016b,
8 more on the fixed code, the first changed turn of all 32, and every card's uses. **Win rate not measured.** The puzzles and tests fail on
cb4016b, except the last row's second puzzle, which guards a misplay the first version of that fix made.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Unfair Stamp before Attract Customers could look for the turn's Supporter | `handToGo` in `bot.ts` knows the Stamp and a shuffling Supporter still to come | `sharp-stamp-before-finder` | yes |
| A worn Sharpedo comes up for damage and falls for the opponent's last Prizes | `hitLine` leaves out an attacker that loses the game (every deck) | `sharp-no-worn-attacker-for-damage` | yes |
| An undamaged Sharpedo attacks for 120 with Tatsugiri and Chains ready: out and back Poisoned primes the 270 | `poisonStep` in `finderLoop.ts`, only when it stands the reply | `sharp-out-and-back-poisoned`, a test | yes |
| Petrel discarded to an Ultra Ball that was played first | The search Supporter goes before the Ultra Ball it would pay for (every deck) | `sharp-petrel-not-discarded`, check `supporterPaid` | yes |
| Chains, or a paid retreat, before Poké Pad and Sinister Surge had readied the attack (70 instead of 270) | `finderWaits`, `chargeFirst` | `sharp-pad-before-chains`, `sharp-surge-before-retreat` | yes |
| Boss's Orders on a bare Drakloak beside one with 2 Energy | Two alike are equally easy (`targetEase`), then the one with more Energy (`better`, `gustTarget`; every deck) | a test (a puzzle can't tell two of one name apart) | yes |
| A 3-Prize Sharpedo takes the Knock Out a 1-Prize Toxtricity also takes, and falls for the game; both Surges went to a Carvanha | `better` avoids it for equal Prizes (every deck); `surgeTarget` follows the line's cost | `sharp-toxtricity-takes-it`, `-2` | yes |
| Ultra Ball for a Munkidori the Poké Pad in hand finds; the Pad is then shuffled away | `freeBeforePaid` in `bot.ts` (every deck) | `sharp-pad-before-ball`, check `paidForFree` | yes |
| Poké Pad discarded to an Ultra Ball for Toxel, or taking a second Toxtricity with no Toxel | Poké Pad takes a Toxel when there is none | `sharp-pad-takes-toxel` | yes |
| Sinister Surge's 2 counters on the damaged Sharpedo about to come up, into Mega Brave's reach, or on a Carvanha they finish off | `paidByHand` and room for the Poison in `surgeTarget` | `sharp-surge-spares-the-hit-one`, `sharp-surge-not-on-spent-carvanha` | yes |
| Search Supporter first also with a draw Supporter in hand (94d9849): Dawn or Petrel took the turn from Lillie's Determination or Judge | -12 ± 3 and -14 ± 5 points in playouts (Mega Venusaur, check games 12 and 8), -12 ± 4 (Mega Sharpedo 1), -53 ± 10 (Dragapult 3) | `venu-lillies-not-dawn-before-ball` | no: only without one |
| Out and back Poisoned before Poké Pad and Toxtricity, with 1 Energy on Sharpedo (94d9849, check games 18 and 19) | Hungry Jaws' second Energy could no longer come from Sinister Surge; now it waits for them | a test | no |
| `freeBeforePaid` also when the free search is only among the Ultra Ball's cost | It discarded a Darkness Energy instead (Hydrapple Meganium 1 turn 6, Dragapult 2 turn 3) | none | no |
| The gust's target read with Boss's Orders back in the hand | It counts on a gust already spent: Applin instead of the evolved Dipplin (Festival Lead 1 turn 6) | none | no |

Suspects dropped: Poffin taking one Basic and Petrel taking a card it can't play (both tried, above); Fezandipiti ex held with a big hand
(`flipWithAnyHand` was rejected); dead Poké Pads played for nothing (harmless); Darkness Energy on Pecharunt ex (it pays a retreat);
Watchtower after Chains under Festival Grounds (no harm seen); Adrena-Brain's 30 on an Active Mega Lucario ex before the attack takes
another Prize (Mega Lucario 4 turn 9: leaves Sharpedo at 120 with a Hariyama to promote); a third Energy from Sinister Surge on a paid,
undamaged Sharpedo (it primes Hungry Jaws). Judgement, not changed: the early Sharpedo exposed to Festival Lead (0 turn 3), Judge over
Petrel (Mega Lucario 0 turn 3), Judge left with a poor hand (Hydrapple Meganium 5 turn 6), 1 Prize from a charged Riolu while Mega Lucario ex stays.

Checked on every deck with a plan (380 games against Mega Lucario, 6af4e71 to 94d9849): 52 games changed, 6 of them worse, 5 unsure; five
of the six came from the two rules in the table above. After the correction all games were played again: 9 changed, all read, none worse. One worse turn is left (game 3,
turn 4): Petrel, first in the Trainer order, takes a Lillie's Determination it can't play, and the Judge pays for Ultra Ball (-30 ± 6). See
the open question for the owner; the wider rule was rejected (above).

## Munkidori's Energy (owner, 2026-12-25)

The owner, on Mega Lucario seed 130005, turn 8: "munkidori exists so it can be attached with dark energy, why is this not already a play".
The Knock Out line put the hand's Energy on Sharpedo without asking whether Sinister Surge could pay instead, and the attach order had every
Sharpedo short of 2 before Munkidori. **Win rate not measured.**

| Change | Where | Puzzle or check | Kept |
|---|---|---|---|
| The hand's Energy was going on a Benched Sharpedo that Sinister Surge can pay for: the Surge pays, the hand's goes on Munkidori, for the same Knock Out | `surgeForMover` in `finderLoop.ts` | `sharp-surge-charges-munkidori-too` | yes, owner |
| With one Sharpedo paid for and a Toxtricity in play, Munkidori comes before the next Sharpedo | attach rule in the plan | the games below | yes, owner |
| Tatsugiri no longer gets the Energy to retreat when Chains brings Sharpedo up anyway | `stuckActiveEnergy`'s call in `bot.ts` | the games below | yes |

The rule tried before, "Munkidori's Energy before Sharpedo's second" (+0.9, not kept), was another one: only against 320 to 340 HP, and it left
Sharpedo short, because it didn't look at Sinister Surge. Not where Toxtricity attacks first (Festival Lead, Crustle). Read: the first changed
turn of every changed game of 92 (seeds 130000, 1000 and, against Dragapult, 260000). In one, Adrena-Brain now takes a second Prize (Dragapult seed 260007,
turn 6).

## Known weak spots

- Mega Venusaur and Hydrapple Meganium: Grass attackers hit Mega Sharpedo ex's Weakness for a one-hit Knock Out, 3 Prizes at a time.
- Mega Excadrill and Mega Lucario have 340 HP, which takes Hungry Jaws, Binding Mochi and Munkidori together. Mega Excadrill also
  takes the benched Pecharunt ex and Fezandipiti ex with Boss's Orders.
- Only Crustle has rules of its own; the other matchups use the shared targeting.
- Not measured with the reply look-ahead that live games use.
