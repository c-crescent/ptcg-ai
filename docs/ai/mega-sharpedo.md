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

## Win rates, fresh seeds (seed 70000, 100 games each, look-ahead off)

About ±4 to ±5 points each. Average 49.5%: 53.8% going first, 45.2% going second (850 games each, about ±2.4 on the difference).
The bot chooses to go first.

| Opponent | Win rate | First | Second |
|---|---|---|---|
| Mega Garchomp Z | 90 | 96 | 84 |
| N Zoroark | 74 | 74 | 74 |
| Mega Rayquaza | 72 | 70 | 74 |
| Alakazam Dudunsparce | 67 | 64 | 70 |
| Basic Box | 61 | 68 | 54 |
| Mega Lopunny | 60 | 72 | 48 |
| Slowking | 58 | 66 | 50 |
| Ethan's Typhlosion | 52 | 58 | 46 |
| Rocket's Honchkrow | 51 | 60 | 42 |
| Dragapult | 44 | 46 | 42 |
| Festival Lead | 36 | 52 | 20 |
| Crustle | 36 | 44 | 28 |
| Mega Lucario | 35 | 36 | 34 |
| Mega Excadrill | 34 | 38 | 30 |
| Cynthia's Garchomp | 34 | 36 | 32 |
| Hydrapple Meganium | 22 | 26 | 18 |
| Mega Venusaur | 15 | 8 | 22 |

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

## Known weak spots

- Mega Venusaur and Hydrapple Meganium: Grass attackers hit Mega Sharpedo ex's Weakness for a one-hit Knock Out, 3 Prizes at a time.
- Mega Excadrill and Mega Lucario have 340 HP, which takes Hungry Jaws, Binding Mochi and Munkidori together. Mega Excadrill also
  takes the benched Pecharunt ex and Fezandipiti ex with Boss's Orders.
- Festival Lead: 52% going first, 20% going second.
- Seen in lost games, not fixed: Boss's Orders spent with no Prize, and Unfair Stamp played after Lillie's Determination drew 8.
- Only Crustle has rules of its own; the other matchups use the shared targeting.
- Not measured with the reply look-ahead that live games use.
