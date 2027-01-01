# The reply look-ahead (2026-12-22)

`src/ai/lookahead.ts`: on in live games (owner, 2026-12-22; not for the decks a pilot plays, `pilot.md`, 2027-01-01), and behind the `replyLookahead` switch in self-play. The owner's goal: generic improvements through look-ahead,
judged on few games; a little slower in play is fine, too slow for testing is not.

The first version asked good questions but cost about 40 s a game (a plain game takes 0.7 s), so it could only be read,
never measured. This one was rebuilt from measurements of what a look-ahead can and can't tell.

## How it was measured

Counting wins needs hundreds of games. Instead, each changed play is priced: both moves are played on to the end of the
game by the plain bot, on the same guesses at the hidden cards, and the difference in win rate is what the change is
worth. Alternatives were collected from self-play games between 8 to 14 decks, 10 playouts for each side of a pair.
`scripts/audit.mjs` does the same for any switch, over the plays it changed in a run.

## What the measurements said

**The learned eval can't be trusted on its own.** 223 alternatives that the eval liked at least as much as the usual play:

| The alternative | Plays | Win rate gained by it |
|---|---|---|
| any | 223 | +1.7 ± 1.2 |
| eval gain over 5 points, no Prize changes hands | 37 | +2.2 ± 2.7 |
| eval gain over 5 points, and the Prizes over the reply improve | 55 | +11.1 ± 2.9 |
| ... and it does worse on some guess | 22 | +3.2 ± 4.5 |
| ... and it is never worse on any guess | 33 | **+16.4 ± 3.6** |

The eval was fitted on whole games, so it knows what winning boards look like, not what a move is worth: a Bench
Pokemon is worth 6 points of win chance to it whatever it is. That is why a change needs a Prize in it.

**Where the turn's Energy goes is not worth asking.** Eval gain over 5 points: −0.5 ± 3.0 (19 plays); with a Prize in it,
−5.0 ± 7.5 (4). An Energy pays off over later turns, which one reply doesn't show. Before the turn's Energy goes on, the
look-ahead still asks whether another *move* should come first (a Trainer, an evolution, a retreat), and that did pay.

**Benching a Basic isn't either:** −15 (2 plays). Both were questions of the first version and are gone.

**When their reply takes no Prize, there is nothing to fix.** Leaving there after 2 guesses skipped 72 of 223 questions and
kept 27 of the 31 good changes.

**My own next turn adds nothing.** Stopping when their reply ends predicted the playouts as well as playing one more
turn (123 decisions, small), for two thirds of the time.

## What it does now

Asked before a promotion, the turn's Energy, an attack and the end of the turn. It plays the usual move and the other
moves the plan allows to the end of their reply, and changes the play only when another move is never worse on any of 6
guesses, gains at least 5 points of win chance, and wins Prizes by it. An attack is given up only for a Trainer first.

## What makes it fast

| | First version | Now |
|---|---|---|
| Turns played per guess | 3 | the rest of mine, and their reply |
| My own turn | played again on every guess | once per option, up to the first hidden card |
| Guesses | 4 for every option, then 12 more for two | stops at the first guess an option does worse on, 6 at most |
| Options that get a guess | all | the best 2 that are no worse before the reply |
| Their reply takes no Prize | played on all the same | stops after 2 guesses |
| The bot's own look-aheads inside a rollout | on | off (`inRollout`): tutors tried two deep, a saved search, what a Trade discard costs |

A game takes about 1.5 to 6 s of computing with one side using it (a plain game 0.6 to 3 s), against about 40 s with both
sides before. 60 games on 4 threads: 88 s, 24 s plain. What is left is mostly the Knock Out search (`bestLine`).

In 30 games between all 15 decks, 52 of about 3,400 moves took over a second and the slowest 8 s (three games at a time on
the machine). A live game therefore has a limit of 3 s (`asLiveGame` in `bot.worker.ts`): when it is up, the usual play
stands. Self-play has no limit, so its games stay the same on every machine.

## What it is worth

**300 paired games per matchup** (fresh seeds 20000-20299, the switch on for the first deck only, asked for by the owner):

| Matchup | Without | With | Difference | won→lost / lost→won |
|---|---|---|---|---|
| Mega Lucario vs Mega Excadrill | 67.3 | 70.7 | +3.3 ± 1.6 | 7 / 17 |
| Mega Excadrill vs Mega Lucario | 30.7 | 34.7 | +4.0 ± 1.2 | 1 / 13 |
| Alakazam Dudunsparce vs Mega Excadrill | 55.0 | 60.0 | +5.0 ± 1.7 | 6 / 21 |
| Alakazam Dudunsparce vs Mega Lucario | 59.7 | 66.7 | +7.0 ± 1.7 | 3 / 24 |
| **Average** | | | **+4.8 ± 0.8** | 17 / 75 |

The four runs with the switch on took 102 to 224 s on 4 threads, against 24 to 32 s without.

The audit that came before it, with few games, got the direction right and the sizes only roughly:

Audited on 60 fresh games (seeds 4000-4009, 10 for each matchup, the switch on for the first deck only):
**+8.1 ± 3.7 points of win rate per game**, 19 plays changed. An earlier build with the Energy and Bench questions still in
it had +4.4 ± 2.0 on 60 other games.

| Matchup | Gain |
|---|---|
| Alakazam Dudunsparce vs Mega Excadrill | +34.2 ± 19.7 |
| Dragapult vs Alakazam Dudunsparce | +9.2 ± 6.0 |
| Mega Rayquaza vs Slowking | +3.3 ± 2.2 |
| Mega Lucario vs Dragapult | +2.5 ± 2.5 |
| Mega Venusaur vs Mega Lucario | +0.8 ± 1.9 |
| Cynthia's Garchomp vs N Zoroark | −1.7 ± 1.7 |

| Kind of change | Plays | Gain for each |
|---|---|---|
| another promotion | 6 | +31.9 ± 15.4 |
| a Trainer before attacking | 3 | +36.1 ± 15.5 |
| a Trainer before the turn's Energy | 3 | +13.9 ± 7.3 |
| a Trainer before ending the turn | 2 | +41.7 ± 25.0 |
| a retreat instead of attacking at once | 2 | −4.2 ± 12.5 |
| others | 3 | +58.3, +16.7, −8.3 |

Read this with care: it is one small sample, and most of the average comes from Alakazam Dudunsparce, the deck whose plain
rules leave the most to fix. For the decks with the most tuning the gain is small, as is their number of changed plays (an
earlier build gained +0.8 ± 0.7 on 40 games between Mega Lucario and Mega Excadrill). The gain is also measured with the plain
bot playing the games out, so the 300 paired games above are the real check.

## Leads for plain rules

A change that keeps coming back is a missing rule, which costs nothing at play time. But price the rule on every position it
would touch, not on the changes the look-ahead made: those are the positions picked because the usual play was bad there.
The first lead, "Alakazam Dudunsparce promotes Kadabra where Dunsparce or Dudunsparce is far better" (+75 and +83 points in
two plays), was wrong as a rule. Over 156 Kadabra promotions Dunsparce was no better, and Abra much worse. What the good
changes had in common made three narrower rules, worth +1.5 ± 0.6 points (`alakazam-dudunsparce.md`, "Who is promoted").

Still open: Alakazam Dudunsparce leaves Rare Candy and Special Red Card unplayed.

## Tried and dropped

- **The first of all** (2026-12-03, N Zoroark only: benching a Basic against a damage spreader, and the turn's Energy): 38.4% → 44%
  against Dragapult (+6.0 ± 1.3, 1000 games), but 8 times slower. Removed by the owner for the cost (`c071758`). Both questions
  were asked again later and gained nothing (above).
- **Trusting the eval gain alone:** −1.7 ± 6.5 over 20 games of Mega Lucario against Mega Excadrill, while the count of wins
  went from 65% to 85%. Twenty games of counting wins say nothing.
- **Asking at the start of the turn** about the first move: 35 questions, negative.
- **Remembering the usual play** between questions of one turn: no faster, the position has changed by then.

## Live games and self-play

The live bot always looks ahead. Self-play doesn't unless the switch is on: with one side using it a batch takes about 6
times as long (4 to 9 by matchup). Left out are also the puzzles, the tournament's other matches (only their result shows)
and the fallback on the main thread, which it would freeze.

So self-play measures a slightly weaker bot than the one the owner plays. Comparing two versions should mostly hold: the
look-ahead changed who won in 92 of the 1,200 games above. A rule for the plays it corrects (promotions, Trainers before an
attack, the Energy or the end of the turn) can gain in self-play and add little live. Hence the confirmation run, when the owner asks for it: a winner is
played once more with `replyLookahead` on for both sides, in the baseline and the variant (CLAUDE.md, "Experiment
switches").

## Working with it

```bash
EXP=replyLookahead PAR_SIDE=subject PAR_DECK="Mega Lucario" PAR_OPP="Dragapult" node scripts/tune-par.mjs 20 1000 4 la
```

```bash
node scripts/audit.mjs la
```

That measures the look-ahead itself, so `PAR_SIDE=subject` matters: with the look-ahead on for both sides, the win rate only shows which deck gains more by it.
It works for the tune GUI too (`PAR_SIDE=subject npm run tune-gui`). The confirmation run is the other way round: both sides.
