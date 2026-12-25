# Bot deck standings

Played 2026-12-26 at commit `a087cc9`, after the misplay reviews of all 19 decks: every one of the 171 matchups between the
19 decks with their own bot plan (no mirrors), 100 games each, 17,100 in all. Decks without their own plan are left out
(`hasCustomPlan` in `src/ai/strategy/decks.ts`; at this commit only Mega Garchomp Z). Seeds 90000–90099 in every matchup,
each deck going first in 50 of the 100. Bots played both sides, with no experiment switches and without the reply look-ahead
that live games use. Games that ended without a winner, left out of the win rates: 2 in Festival Lead – Mega Lucario, 1 in
Mega Lucario – Starmie Froslass and 1 in Mega Venusaur – Rocket's Honchkrow.

To replay a matchup at that commit: `WHY=0 PAR_DECK="<deck>" PAR_OPP="<opponent>" node scripts/tune-par.mjs 100 90000 4 <label>`.

To rerun it all: stay on one commit of `main`, take every pair of decks with a plan once (no mirrors), and play each with the
command above, without switches or look-ahead. On 2026-12-26 it took 10 cloud threads of 4 cores about 13 minutes.

**Win rates in the deck notes are older.** A before/after table there compares two builds on the same deals, which stays true, but
its win rates belong to the bots of that day. Take a deck's or matchup's current win rate from this file only.

## Overall ranking

Win rate: the average over the deck's 18 matchups, each counting the same. The margin is 95%, for games against exactly
these decks as the bot plays them. Neighbours whose difference is within about 3 points can swap. Good and bad matchups are
those won or lost at 60% or more.

| # | Deck | Won–lost | Win % | Margin | Good | Bad | Best matchup | Worst matchup |
|---|---|---|---|---|---|---|---|---|
| 1 | Crustle | 1123–677 | 62.4 | ±1.8 | 10 | 7 | Hydrapple Meganium (96%) | Ethan's Typhlosion (15%) |
| 2 | Starmie Froslass | 1096–703 | 60.9 | ±2.2 | 13 | 0 | Crustle (75%) | Mega Excadrill (41%) |
| 3 | Dhelmise | 1088–712 | 60.4 | ±2.1 | 10 | 3 | Mega Lucario (95%) | Mega Sharpedo (32%) |
| 4 | Mega Lopunny | 1019–781 | 56.6 | ±2.2 | 9 | 3 | Basic Box (79%) | Mega Excadrill (29%) |
| 5 | Hydrapple Meganium | 951–849 | 52.8 | ±2.1 | 8 | 5 | Mega Sharpedo (78%) | Crustle (4%) |
| 6 | Festival Lead | 936–862 | 52.1 | ±2.2 | 7 | 4 | N Zoroark (72%) | Dhelmise (33%) |
| 7 | Mega Excadrill | 913–887 | 50.7 | ±2.2 | 6 | 5 | Basic Box (77%) | Ethan's Typhlosion (10%) |
| 8 | Ethan's Typhlosion | 902–898 | 50.1 | ±2.1 | 5 | 6 | Mega Excadrill (90%) | Mega Lucario (25%) |
| 9 | Cynthia's Garchomp | 893–907 | 49.6 | ±2.2 | 6 | 6 | N Zoroark (78%) | Crustle (7%) |
| 10 | Mega Venusaur | 880–919 | 48.9 | ±2.1 | 5 | 6 | Mega Sharpedo (87%) | Crustle (6%) |
| 11 | Mega Rayquaza | 876–924 | 48.7 | ±2.3 | 4 | 5 | Slowking (75%) | Mega Lopunny (29%) |
| 12 | Mega Sharpedo | 875–925 | 48.6 | ±2.2 | 6 | 6 | Alakazam Dudunsparce (68%) | Mega Venusaur (13%) |
| 13 | Mega Lucario | 865–932 | 48.1 | ±2.2 | 3 | 5 | Ethan's Typhlosion (75%) | Dhelmise (5%) |
| 14 | Dragapult | 841–959 | 46.7 | ±2.2 | 1 | 3 | Rocket's Honchkrow (70%) | Crustle (8%) |
| 15 | Alakazam Dudunsparce | 826–974 | 45.9 | ±2.2 | 3 | 5 | Basic Box (66%) | Crustle (6%) |
| 16 | Rocket's Honchkrow | 812–987 | 45.1 | ±2.2 | 2 | 6 | Crustle (64%) | Dhelmise (27%) |
| 17 | Slowking | 791–1009 | 43.9 | ±2.3 | 0 | 6 | Alakazam Dudunsparce (56%) | Mega Rayquaza (25%) |
| 18 | N Zoroark | 706–1094 | 39.2 | ±2.2 | 1 | 10 | Mega Rayquaza (66%) | Crustle (15%) |
| 19 | Basic Box | 703–1097 | 39.1 | ±2.2 | 1 | 9 | Mega Lucario (62%) | Crustle (8%) |

## Changes since 2026-12-25

The run before this one was played at `4a1dfd3`, before most of the misplay reviews, with the same decks, seeds and number of
games. The two are compared game by game (3,849 of the 17,100 have another winner). These five decks moved by more than chance
explains (5% false discovery rate over the 19 decks). The margin is 95%.

| Deck | Before | Now | Change |
|---|---|---|---|
| Mega Lopunny | 49.0 | 56.6 | +7.6 ±2.7 |
| Cynthia's Garchomp | 46.3 | 49.6 | +3.3 ±2.2 |
| Rocket's Honchkrow | 48.9 | 45.1 | −3.7 ±2.2 |
| N Zoroark | 43.7 | 39.2 | −4.4 ±2.0 |
| Alakazam Dudunsparce | 51.1 | 45.9 | −5.2 ±2.2 |

- A win rate here depends on both sides, and every deck changed. A drop can come from better opponents or from a deck's own
  changes. This run can't tell which.
- No single matchup moved by more than chance explains once all 171 are counted, so read the changes by deck, not by matchup.

## Matchups

The row deck's win % against the column deck. Columns are numbered by rank, as in the first column. A single matchup is good
to about ±10 points (95%), less when it is lopsided: 40 to 60 is too close to call. With 171 matchups, a few even ones will
land outside that by chance, so replay a surprising one near 60 on fresh seeds before acting on it.

| # | Deck | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Crustle | – | 25 | 26 | 31 | 96 | 40 | 78 | 15 | 93 | 94 | 40 | 71 | 66 | 92 | 94 | 36 | 49 | 85 | 92 |
| 2 | Starmie Froslass | 75 | – | 61 | 60 | 62 | 67 | 41 | 73 | 63 | 61 | 61 | 54 | 66 | 55 | 55 | 62 | 46 | 62 | 73 |
| 3 | Dhelmise | 74 | 39 | – | 39 | 42 | 67 | 58 | 69 | 62 | 57 | 47 | 32 | 95 | 76 | 70 | 73 | 73 | 43 | 72 |
| 4 | Mega Lopunny | 69 | 40 | 61 | – | 66 | 51 | 29 | 71 | 36 | 72 | 71 | 41 | 43 | 57 | 69 | 53 | 50 | 61 | 79 |
| 5 | Hydrapple Meganium | 4 | 38 | 58 | 34 | – | 50 | 63 | 29 | 75 | 67 | 63 | 78 | 49 | 43 | 40 | 49 | 69 | 74 | 68 |
| 6 | Festival Lead | 60 | 33 | 33 | 49 | 50 | – | 35 | 60 | 65 | 56 | 38 | 63 | 48 | 43 | 61 | 70 | 55 | 72 | 46 |
| 7 | Mega Excadrill | 22 | 59 | 42 | 71 | 37 | 65 | – | 10 | 46 | 37 | 55 | 64 | 30 | 60 | 52 | 50 | 59 | 77 | 77 |
| 8 | Ethan's Typhlosion | 85 | 27 | 31 | 29 | 71 | 40 | 90 | – | 33 | 73 | 47 | 45 | 25 | 42 | 45 | 66 | 47 | 58 | 48 |
| 9 | Cynthia's Garchomp | 7 | 37 | 38 | 64 | 25 | 35 | 54 | 67 | – | 21 | 54 | 60 | 53 | 52 | 58 | 72 | 60 | 78 | 58 |
| 10 | Mega Venusaur | 6 | 39 | 43 | 28 | 33 | 44 | 63 | 27 | 79 | – | 57 | 87 | 50 | 50 | 41 | 37 | 64 | 77 | 55 |
| 11 | Mega Rayquaza | 60 | 39 | 53 | 29 | 37 | 62 | 45 | 53 | 46 | 43 | – | 37 | 49 | 55 | 45 | 54 | 75 | 34 | 60 |
| 12 | Mega Sharpedo | 29 | 46 | 68 | 59 | 22 | 37 | 36 | 55 | 40 | 13 | 63 | – | 45 | 52 | 68 | 56 | 61 | 63 | 62 |
| 13 | Mega Lucario | 34 | 34 | 5 | 57 | 51 | 52 | 70 | 75 | 47 | 50 | 51 | 55 | – | 45 | 38 | 47 | 44 | 73 | 38 |
| 14 | Dragapult | 8 | 45 | 24 | 43 | 57 | 57 | 40 | 58 | 48 | 50 | 45 | 48 | 55 | – | 46 | 70 | 49 | 47 | 51 |
| 15 | Alakazam Dudunsparce | 6 | 45 | 30 | 31 | 60 | 39 | 48 | 55 | 42 | 59 | 55 | 32 | 62 | 54 | – | 48 | 44 | 50 | 66 |
| 16 | Rocket's Honchkrow | 64 | 38 | 27 | 47 | 51 | 30 | 50 | 34 | 28 | 63 | 46 | 44 | 53 | 30 | 52 | – | 55 | 50 | 51 |
| 17 | Slowking | 51 | 54 | 27 | 50 | 31 | 45 | 41 | 53 | 40 | 36 | 25 | 39 | 56 | 51 | 56 | 45 | – | 45 | 46 |
| 18 | N Zoroark | 15 | 38 | 57 | 39 | 26 | 28 | 23 | 42 | 22 | 23 | 66 | 37 | 27 | 53 | 50 | 50 | 55 | – | 55 |
| 19 | Basic Box | 8 | 27 | 28 | 21 | 32 | 54 | 23 | 52 | 42 | 45 | 40 | 38 | 62 | 49 | 34 | 49 | 54 | 45 | – |
