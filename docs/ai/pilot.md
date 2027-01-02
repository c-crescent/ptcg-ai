# The self-taught pilot (Dragapult and Alakazam Dudunsparce)

The live bot of `Dragapult` and `Alakazam Dudunsparce` (owner, 2027-01-01; before that each was on trial as a deck of its own, `… (New)`,
which is what the tables below call it). The owner asked for a novel way to build a deck's behaviour that beats the old one's win rate by a real margin.

**Where it plays:** in live games and in the tournament's other matches. Self-play, tests and puzzles play the plan alone, for speed (a pilot
thinks 13 to 25 s a game), unless the `selfTaughtPilot` switch is on, or `pilot=1` in `pilot-train.mjs`. So a win rate measured for these decks, or
against them, is the plan's unless it says otherwise.

The Play menu labels these decks "Advanced AI" instead of "Custom AI".

**The old bot is kept:** it is the deck's plan, which the pilot needs anyway (the usual line). To go back, delete the deck's line in `TRAINED`
(`pilot/lead.ts`). Nothing else changes.

Gholdengo Lunatone (ASC format) has one too since 2027-01-02: [its notes](gholdengo-lunatone.md).

To give another deck one, follow [pilot-new-deck.md](pilot-new-deck.md).

## How it plays

Most of the bot is rules. The pilot has none about the deck: it knows the legal moves (`src/ai/pilot/expand.ts`), and a small net
(`board.ts` what it reads, `net.ts`) that says how good the end of a turn is.

1. **It invents lines.** `search.ts` plays the turn on in every way that looks best to the net (a beam), on a guess at the hidden
   cards, up to the first card nobody knew.
2. **It judges them** (`judge.ts`). The best four lines and the usual one (the plan's) are each finished by the plan on up to 12
   guesses at the hidden cards, the same for all, and the net says what the turn's end is worth. Lines that fall behind are dropped.
3. **The usual line stands** unless another is worth 1 point of win chance more and 1.5 standard errors.

About 5 lines a game are changed (of about 43 decisions). It never sees hidden cards. So it is *not* a bot from the ground up:
setup, the opponent's questions and most moves are still the plan's. The pure pilot (`net=` without `worth=`) wins 23 %.

Each net is a file of its own: the bot's worker loads the ones it needs before its first answer (`loadPilot`), and without it the deck plays
by its plan. Node (tests, self-play) loads them all at the start.

In a live game a decision has 2 seconds at most (`LIVE_MS`), after which the plan's move stands. The reply look-ahead
(`lookahead.md`) is off for a deck its pilot plays (owner, 2027-01-01: it added nothing to Alakazam's, see "What was tried"; not measured for
Dragapult). It comes back where the net could not be loaded.

## How it learned

1. The plan's games teach a first net what winning positions look like (results: one bit a game).
2. **Comparisons**: for each turn, the end it was played to against about 12 it could have been played to. About a hundred times more to
   learn from per game than results.
3. **Grades**: for each turn, 6 other ends, each played on through the opponent's reply on 2 guesses, and scored by the net of step 1.
   The net learns the grade, so in play nothing of the opponent's turn needs to be played out. This is what made it better than its teacher:
   on held-out turns its choice of end gives up 2.6 points against the best one, the plan's 4.3.

```
node scripts/pilot-train.mjs c1 486 611000 quick=1 random=0.015                        # the plan's games (c1..c6)
python3 scripts/pilot-fit.py .tune/pilot/w1.json c1 … --rank 0 --h1 32 --l2 0.3 --epochs 6      # the net that grades
node scripts/pilot-train.mjs d1 486 621000 net=<finder> worth=.tune/pilot/w1.json watch=1 lessons=6 grade=2 worlds=1 nodes=300 width=6 quick=1
python3 scripts/pilot-fit.py .tune/pilot/n4.json c1 … d1 … --result 0.3 --grade 1 --h1 64 --l2 0.3
python3 scripts/pilot-pack.py .tune/pilot/n4.json src/ai/pilot/dragapult.json
python3 scripts/pilot-compare.py <old labels> <new labels>                             # paired, same seeds
```

Batches are 486 games (at most 500 each), against the 18 other decks with a plan. `quick=1` leaves out the opponent's slowest checks:
for training only. Another deck needs its own batches and net, and its name in `TRAINED` (`pilot/lead.ts`).

## What was measured

The bot as shipped (then behind a switch) against the old one, on seeds used neither for training nor for choosing the settings, with
full-strength opponents. Without the reply look-ahead on either side, so the gain in live games is not known.

| Seeds | Games | Old | New | Paired difference |
|---|---|---|---|---|
| 670000 | 486 | 46.3 % | 58.0 % | +11.7 ± 2.4 |
| 680000 | 486 | 46.7 % | 57.0 % | +10.3 ± 2.6 |
| **Both** | **972** | **46.5 %** | **57.5 %** | **+11.0 ± 1.8** |

By opponent, both batches (48 to 56 games each, so any one row is rough):

| Opponent | Old | New | Paired difference |
|---|---|---|---|
| Alakazam Dudunsparce | 53.6 % | 64.3 % | +10.7 ± 8.3 |
| Basic Box | 50.0 % | 69.6 % | +19.6 ± 7.8 |
| Crustle | 10.7 % | 14.3 % | +3.6 ± 4.4 |
| Cynthia's Garchomp | 39.3 % | 46.4 % | +7.1 ± 7.1 |
| Dhelmise | 17.9 % | 33.9 % | +16.1 ± 6.6 |
| Ethan's Typhlosion | 67.9 % | 76.8 % | +8.9 ± 7.8 |
| Festival Lead | 62.5 % | 73.2 % | +10.7 ± 7.5 |
| Hydrapple Meganium | 46.4 % | 62.5 % | +16.1 ± 7.5 |
| Mega Excadrill | 39.3 % | 48.2 % | +8.9 ± 7.3 |
| Mega Lopunny | 44.6 % | 62.5 % | +17.9 ± 7.3 |
| Mega Lucario | 50.0 % | 67.9 % | +17.9 ± 7.7 |
| Mega Rayquaza | 46.4 % | 64.3 % | +17.9 ± 7.3 |
| Mega Sharpedo | 62.5 % | 42.9 % | -19.6 ± 7.8 |
| Mega Venusaur | 38.5 % | 55.8 % | +17.3 ± 8.6 |
| N Zoroark | 43.8 % | 66.7 % | +22.9 ± 7.4 |
| Rocket's Honchkrow | 79.2 % | 83.3 % | +4.2 ± 6.6 |
| Slowking | 45.8 % | 52.1 % | +6.2 ± 8.6 |
| Starmie Froslass | 41.7 % | 54.2 % | +12.5 ± 7.7 |

Mega Sharpedo is the one matchup that got worse, and the first to look into.

It thinks for about 25 s a game (4 games at a time on 4 cores), the old bot for under 1 s.

## The second deck: Alakazam Dudunsparce (2027-01-01)

`Alakazam Dudunsparce (New)`, trained with `pilot-new-deck.md` as written, without the two batches of copying the old bot. About 40 minutes of
training, one try, no setting changed. On fresh seeds (670000), full-strength opponents, without the reply look-ahead:
**43.2 → 60.7 %, +17.5 ± 2.6 over 486 paired games**, level or better in every matchup. (Quick test, 144 games on the tuning seeds: +18.1 ± 5.0.)
On held-out turns its choice of end gives up 3.9 points against the best one, the plan's 6.4.

By opponent (24 to 28 games each, so any one row is very rough):

| Opponent | Old | New | Paired difference |
|---|---|---|---|
| Basic Box | 64.3 % | 67.9 % | +3.6 ± 9.6 |
| Crustle | 7.1 % | 10.7 % | +3.6 ± 3.6 |
| Cynthia's Garchomp | 50.0 % | 57.1 % | +7.1 ± 12.5 |
| Dhelmise | 28.6 % | 57.1 % | +28.6 ± 10.1 |
| Dragapult | 46.4 % | 71.4 % | +25.0 ± 11.1 |
| Ethan's Typhlosion | 53.6 % | 67.9 % | +14.3 ± 9.9 |
| Festival Lead | 28.6 % | 46.4 % | +17.9 ± 10.4 |
| Hydrapple Meganium | 60.7 % | 67.9 % | +7.1 ± 11.4 |
| Mega Excadrill | 42.9 % | 71.4 % | +28.6 ± 8.7 |
| Mega Lopunny | 35.7 % | 42.9 % | +7.1 ± 12.5 |
| Mega Lucario | 64.3 % | 89.3 % | +25.0 ± 11.1 |
| Mega Rayquaza | 46.4 % | 78.6 % | +32.1 ± 11.6 |
| Mega Sharpedo | 25.0 % | 53.6 % | +28.6 ± 11.3 |
| Mega Venusaur | 53.8 % | 69.2 % | +15.4 ± 12.0 |
| N Zoroark | 50.0 % | 79.2 % | +29.2 ± 14.1 |
| Rocket's Honchkrow | 33.3 % | 50.0 % | +16.7 ± 14.3 |
| Slowking | 25.0 % | 41.7 % | +16.7 ± 11.5 |
| Starmie Froslass | 62.5 % | 70.8 % | +8.3 ± 5.8 |

## What was tried

| Idea | Result (Dragapult against the 18 others) | Kept |
|---|---|---|
| Pure pilot, net taught by results alone (1458 games) | 2 to 5 % | no: one bit a game is far too little for 1000 inputs |
| Pure pilot, taught by comparisons with the plan's turns | 11 %, 22 to 26 % once the search went deeper | no |
| ... and by the plan's answer in the pilot's own positions (2 more batches) | 24 % | no: more copying doesn't help |
| Pure pilot with graded ends | 22.9 ± 4.2 % | no: the best of thousands of ends is too often one the net is wrong about |
| Judging lines by playing out the opponent's reply in the game | about 50 s a game, over 200 s against Basic Box, about 3 changed lines | no: too slow; the same reply is used in training instead |
| **Lines judged by the net with graded ends** (first net, 1 graded batch) | 45.9 → 56.0 %: +10.1 ± 2.5 | yes |
| ... second net, 4 graded batches, one from the pilot's own games | +8.8 ± 2.5; against the first net -1.2 ± 2.3 | yes (more data, level) |
| ... a line needs 1 point and 1.5 errors, not 2 points and 2 errors | +10.1 ± 2.5; against the row above +1.2 ± 2.2 | yes (level, changes more) |

Dropped for the pilots: the pilot with the reply look-ahead against the pilot without it (`Alakazam Dudunsparce (New)` on both sides, 400 games, seeds 690000 to 690399,
2027-01-01, asked for by the owner): **50.0 ± 2.5 %**. Where the pilot had nothing better the look-ahead was still asked, but it changed a move in only 67 of the 400
games (72 moves), so it has little left to gain there. One deck against itself; the plain bots still gain from it (`lookahead.md`).

The last three rows of ideas are on the same seeds (660000), with `quick=1` opponents, on which the setting was chosen: the fresh-seed table above is the one to quote.
