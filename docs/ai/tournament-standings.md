# Bot deck standings

**Due for a rerun: see "To do: rerun this baseline" below.**

Played 2026-12-24 at commit `2d9bf13`: every one of the 171 matchups between the 19 decks with their own bot plan (no
mirrors), 100 games each, 17,100 in all. Decks without their own plan are left out (`hasCustomPlan` in
`src/ai/strategy/decks.ts`; at this commit only Mega Garchomp Z). Seeds 90000–90099 in every matchup, each deck going
first in 50 of the 100. Bots played both sides, with no experiment switches and without the reply look-ahead that live
games use. Games that ended without a winner, left out of the win rates: 1 in Crustle – Mega Lopunny.

To replay a matchup at that commit: `WHY=0 PAR_DECK="<deck>" PAR_OPP="<opponent>" node scripts/tune-par.mjs 100 90000 4 <label>`.

**Not comparable with the old standings.** Until 2026-12-24 this file held 100 single-elimination tournaments between 14
decks (2026-12-22, commit `67d26a1`). Those win rates came from another field, with winners meeting winners, so a
difference from them doesn't show that a deck got better or worse.

## To do: rerun this baseline

Noted 2026-12-24. Play it again once that day's tuning of the other decks is finished, not before: until then the bots keep
changing. Use these numbers with care meanwhile:

- **Mega Venusaur's row is too low, and every other deck's result against it is too high.** It was played with a bug from
  `5d6dfa7` (the bot refused to evolve its last Bulbasaur into Ivysaur), fixed in `d2a3d58`. Over 300 paired games each, the
  fix and two smaller changes took it from 17.7% to 50.0% against Dragapult, and up 12 to 28 points against Starmie
  Froslass, Mega Lopunny, Mega Lucario and Ethan's Typhlosion (`mega-venusaur.md`).
- **The bots have changed since `2d9bf13`**, so other rows are out of date too.

How to rerun it:

1. Take the latest `main` with the tuning merged, and stay on that one commit for the whole run.
2. List the decks with their own bot plan (`hasCustomPlan` in `src/ai/strategy/decks.ts`). Decks without one stay out, on
   both sides.
3. Play every pair of those decks once, no mirrors, 100 games each, with no switches and no look-ahead (19 decks: 171
   matchups, roughly 80 minutes on 4 threads):
   `WHY=0 PAR_DECK="<deck>" PAR_OPP="<opponent>" node scripts/tune-par.mjs 100 90000 4 <label>`
4. Replace the date, the commit and both tables below, and delete this section.

**Win rates in the deck notes are older.** A before/after table there compares two builds on the same deals, which stays true, but
its win rates belong to the bots of that day. Take a deck's or matchup's current win rate from this file only.

## Overall ranking

Win rate: the average over the deck's 18 matchups, each counting the same. The margin is 95%, for games against exactly
these decks as the bot plays them. Neighbours whose difference is within about 3 points can swap. Good and bad matchups are
those won or lost at 60% or more.

| # | Deck | Won–lost | Win % | Margin | Good | Bad | Best matchup | Worst matchup |
|---|---|---|---|---|---|---|---|---|
| 1 | Dhelmise | 1224–576 | 68.0 | ±2.0 | 11 | 1 | Mega Lucario (95%) | Mega Sharpedo (38%) |
| 2 | Starmie Froslass | 1155–645 | 64.2 | ±2.1 | 12 | 1 | Mega Venusaur (88%) | Mega Excadrill (27%) |
| 3 | Crustle | 1145–654 | 63.6 | ±1.8 | 10 | 5 | Mega Venusaur (99%) | Dhelmise (14%) |
| 4 | Mega Excadrill | 991–809 | 55.1 | ±2.1 | 9 | 3 | Basic Box (77%) | Crustle (14%) |
| 5 | Mega Lopunny | 973–826 | 54.1 | ±2.2 | 8 | 4 | Mega Venusaur (85%) | Mega Excadrill (28%) |
| 6 | Hydrapple Meganium | 965–835 | 53.6 | ±2.1 | 8 | 5 | Cynthia's Garchomp (81%) | Crustle (3%) |
| 7 | Dragapult | 953–847 | 52.9 | ±2.2 | 5 | 2 | Mega Venusaur (88%) | Crustle (11%) |
| 8 | Rocket's Honchkrow | 938–862 | 52.1 | ±2.2 | 6 | 3 | Mega Venusaur (70%) | Dragapult (28%) |
| 9 | Mega Lucario | 907–893 | 50.4 | ±2.2 | 5 | 4 | Mega Venusaur (76%) | Dhelmise (5%) |
| 10 | Ethan's Typhlosion | 879–921 | 48.8 | ±2.1 | 5 | 8 | Mega Excadrill (85%) | Dhelmise (17%) |
| 11 | Mega Sharpedo | 871–929 | 48.4 | ±2.2 | 5 | 7 | Mega Rayquaza (74%) | Hydrapple Meganium (24%) |
| 12 | Cynthia's Garchomp | 843–957 | 46.8 | ±2.2 | 5 | 6 | N Zoroark (69%) | Crustle (15%) |
| 13 | Alakazam Dudunsparce | 841–959 | 46.7 | ±2.1 | 6 | 7 | Mega Venusaur (73%) | Crustle (6%) |
| 14 | Mega Rayquaza | 823–977 | 45.7 | ±2.2 | 3 | 7 | Mega Venusaur (76%) | Mega Sharpedo (26%) |
| 15 | Festival Lead | 819–981 | 45.5 | ±2.2 | 4 | 7 | N Zoroark (70%) | Starmie Froslass (21%) |
| 16 | Slowking | 792–1008 | 44.0 | ±2.2 | 1 | 6 | Festival Lead (67%) | Dhelmise (21%) |
| 17 | N Zoroark | 723–1077 | 40.2 | ±2.2 | 2 | 10 | Slowking (65%) | Crustle (18%) |
| 18 | Basic Box | 672–1128 | 37.3 | ±2.1 | 1 | 9 | Mega Venusaur (65%) | Crustle (3%) |
| 19 | Mega Venusaur | 585–1215 | 32.5 | ±2.0 | 2 | 13 | Mega Sharpedo (72%) | Crustle (1%) |

## Matchups

The row deck's win % against the column deck. Columns are numbered by rank, as in the first column. A single matchup is good
to about ±10 points (95%), less when it is lopsided: 40 to 60 is too close to call. With 171 matchups, a few even ones will
land outside that by chance, so replay a surprising one near 60 on fresh seeds before acting on it.

| # | Deck | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Dhelmise | – | 44 | 86 | 56 | 53 | 48 | 77 | 71 | 95 | 83 | 38 | 66 | 84 | 58 | 77 | 79 | 56 | 78 | 75 |
| 2 | Starmie Froslass | 56 | – | 65 | 27 | 70 | 52 | 54 | 59 | 65 | 83 | 66 | 62 | 60 | 73 | 79 | 59 | 61 | 76 | 88 |
| 3 | Crustle | 14 | 35 | – | 86 | 37 | 97 | 89 | 35 | 65 | 22 | 71 | 85 | 94 | 42 | 46 | 49 | 82 | 97 | 99 |
| 4 | Mega Excadrill | 44 | 73 | 14 | – | 72 | 41 | 46 | 50 | 28 | 15 | 64 | 58 | 56 | 62 | 73 | 68 | 77 | 77 | 73 |
| 5 | Mega Lopunny | 47 | 30 | 63 | 28 | – | 63 | 53 | 45 | 34 | 63 | 44 | 39 | 70 | 65 | 48 | 60 | 55 | 82 | 85 |
| 6 | Hydrapple Meganium | 52 | 48 | 3 | 59 | 37 | – | 39 | 47 | 51 | 34 | 76 | 81 | 35 | 69 | 60 | 69 | 66 | 70 | 69 |
| 7 | Dragapult | 23 | 46 | 11 | 54 | 47 | 61 | – | 72 | 54 | 64 | 57 | 57 | 49 | 53 | 67 | 43 | 48 | 59 | 88 |
| 8 | Rocket's Honchkrow | 29 | 41 | 65 | 50 | 55 | 53 | 28 | – | 59 | 41 | 60 | 35 | 66 | 57 | 44 | 60 | 70 | 55 | 70 |
| 9 | Mega Lucario | 5 | 35 | 35 | 72 | 66 | 49 | 46 | 41 | – | 68 | 47 | 53 | 35 | 59 | 58 | 42 | 71 | 49 | 76 |
| 10 | Ethan's Typhlosion | 17 | 17 | 78 | 85 | 37 | 66 | 36 | 59 | 32 | – | 46 | 39 | 39 | 60 | 36 | 49 | 53 | 54 | 76 |
| 11 | Mega Sharpedo | 62 | 34 | 29 | 36 | 56 | 24 | 43 | 40 | 53 | 54 | – | 45 | 71 | 74 | 31 | 59 | 66 | 66 | 28 |
| 12 | Cynthia's Garchomp | 34 | 38 | 15 | 42 | 61 | 19 | 43 | 65 | 47 | 61 | 55 | – | 67 | 42 | 37 | 58 | 69 | 57 | 33 |
| 13 | Alakazam Dudunsparce | 16 | 40 | 6 | 44 | 30 | 65 | 51 | 34 | 65 | 61 | 29 | 33 | – | 57 | 56 | 52 | 62 | 67 | 73 |
| 14 | Mega Rayquaza | 42 | 27 | 58 | 38 | 35 | 31 | 47 | 43 | 41 | 40 | 26 | 58 | 43 | – | 61 | 58 | 37 | 62 | 76 |
| 15 | Festival Lead | 23 | 21 | 54 | 27 | 52 | 40 | 33 | 56 | 42 | 64 | 69 | 63 | 44 | 39 | – | 33 | 70 | 43 | 46 |
| 16 | Slowking | 21 | 41 | 51 | 32 | 40 | 31 | 57 | 40 | 58 | 51 | 41 | 42 | 48 | 42 | 67 | – | 35 | 46 | 49 |
| 17 | N Zoroark | 44 | 39 | 18 | 23 | 45 | 34 | 52 | 30 | 29 | 47 | 34 | 31 | 38 | 63 | 30 | 65 | – | 55 | 46 |
| 18 | Basic Box | 22 | 24 | 3 | 23 | 18 | 30 | 41 | 45 | 51 | 46 | 34 | 43 | 33 | 38 | 57 | 54 | 45 | – | 65 |
| 19 | Mega Venusaur | 25 | 12 | 1 | 27 | 15 | 31 | 12 | 30 | 24 | 24 | 72 | 67 | 27 | 24 | 54 | 51 | 54 | 35 | – |
