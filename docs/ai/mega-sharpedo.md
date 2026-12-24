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
- **Crustle** takes no damage from Pokemon ex: Toxtricity with 3 Energy is the main attacker (`versusCrustle`).

## Win rates, fresh seeds (look-ahead off)

3600 games with the misplay fixes: seeds 80000 and 90000, 100 games each per opponent (Dhelmise and Starmie Froslass only 90000).
About ±3.5 points for 200 games, ±5 for 100. Average 47.5%: 53.4% going first, 41.6% going second. The two batches
differ a lot over the same 17 decks, 49.7% and 44.9%; the merge of main between them (`idleEnergy.ts`) is not why: -0.2 ± 0.4 on the
same deals. The first version won 49.5% on seed 70000. The bot chooses to go first.

| Opponent | Games | Win rate | First | Second |
|---|---|---|---|---|
| Mega Garchomp Z | 200 | 87 | 89 | 85 |
| Mega Rayquaza | 200 | 72 | 76 | 67 |
| N Zoroark | 200 | 65 | 70 | 60 |
| Alakazam Dudunsparce | 200 | 65 | 68 | 61 |
| Basic Box | 200 | 64 | 71 | 56 |
| Slowking | 200 | 59 | 69 | 49 |
| Dhelmise | 100 | 56 | 64 | 48 |
| Mega Lopunny | 200 | 53 | 62 | 44 |
| Ethan's Typhlosion | 200 | 53 | 67 | 38 |
| Starmie Froslass | 100 | 45 | 46 | 44 |
| Rocket's Honchkrow | 200 | 43 | 52 | 34 |
| Mega Lucario | 200 | 42 | 49 | 35 |
| Dragapult | 200 | 40 | 50 | 29 |
| Cynthia's Garchomp | 200 | 36 | 38 | 34 |
| Mega Excadrill | 200 | 33 | 36 | 29 |
| Crustle | 200 | 32 | 35 | 28 |
| Festival Lead | 200 | 30 | 37 | 22 |
| Hydrapple Meganium | 200 | 21 | 24 | 18 |
| Mega Venusaur | 200 | 14 | 13 | 14 |

A placeholder plan (the shared rules with only a board and attackers, 40 games each) won 22.5% against Dragapult, 32.5 Mega Excadrill,
20 Mega Lucario, 7.5 Crustle, 5 Hydrapple Meganium and 30 Rocket's Honchkrow.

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

## Known weak spots

- Mega Venusaur and Hydrapple Meganium: Grass attackers hit Mega Sharpedo ex's Weakness for a one-hit Knock Out, 3 Prizes at a time.
- Mega Excadrill and Mega Lucario have 340 HP, which takes Hungry Jaws, Binding Mochi and Munkidori together. Mega Excadrill also
  takes the benched Pecharunt ex and Fezandipiti ex with Boss's Orders.
- Only Crustle has rules of its own; the other matchups use the shared targeting.
- Not measured with the reply look-ahead that live games use.
