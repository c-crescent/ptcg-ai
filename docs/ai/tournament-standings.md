# Bot deck standings

Played 2026-12-25 at commit `4a1dfd3`: every one of the 171 matchups between the 19 decks with their own bot plan (no
mirrors), 100 games each, 17,100 in all. Decks without their own plan are left out (`hasCustomPlan` in
`src/ai/strategy/decks.ts`; at this commit only Mega Garchomp Z). Seeds 90000–90099 in every matchup, each deck going
first in 50 of the 100. Bots played both sides, with no experiment switches and without the reply look-ahead that live
games use. Games that ended without a winner, left out of the win rates: 1 in Crustle – Mega
Lopunny and 1 in Mega Venusaur – Rocket's Honchkrow.

To replay a matchup at that commit: `WHY=0 PAR_DECK="<deck>" PAR_OPP="<opponent>" node scripts/tune-par.mjs 100 90000 4 <label>`.

To rerun it all: stay on one commit of `main`, take every pair of decks with a plan once (no mirrors), and play each with the
command above, without switches or look-ahead. On 2026-12-25 it took 10 cloud threads of 4 cores about 12 minutes.

**Win rates in the deck notes are older.** A before/after table there compares two builds on the same deals, which stays true, but
its win rates belong to the bots of that day. Take a deck's or matchup's current win rate from this file only.

## Overall ranking

Win rate: the average over the deck's 18 matchups, each counting the same. The margin is 95%, for games against exactly
these decks as the bot plays them. Neighbours whose difference is within about 3 points can swap. Good and bad matchups are
those won or lost at 60% or more.

| # | Deck | Won–lost | Win % | Margin | Good | Bad | Best matchup | Worst matchup |
|---|---|---|---|---|---|---|---|---|
| 1 | Crustle | 1135–664 | 63.1 | ±1.8 | 10 | 6 | Basic Box (98%) | Dhelmise (14%) |
| 2 | Dhelmise | 1128–672 | 62.7 | ±2.1 | 11 | 2 | Mega Lucario (95%) | Mega Sharpedo (39%) |
| 3 | Starmie Froslass | 1099–701 | 61.1 | ±2.2 | 10 | 0 | Ethan's Typhlosion (82%) | Mega Excadrill (43%) |
| 4 | Hydrapple Meganium | 949–851 | 52.7 | ±2.1 | 8 | 4 | Cynthia's Garchomp (81%) | Crustle (3%) |
| 5 | Festival Lead | 931–869 | 51.7 | ±2.2 | 7 | 4 | N Zoroark (68%) | Starmie Froslass (24%) |
| 6 | Alakazam Dudunsparce | 919–881 | 51.1 | ±2.2 | 7 | 4 | Basic Box (69%) | Crustle (10%) |
| 7 | Mega Excadrill | 907–893 | 50.4 | ±2.2 | 6 | 5 | N Zoroark (77%) | Crustle (12%) |
| 8 | Ethan's Typhlosion | 900–900 | 50.0 | ±2.1 | 6 | 7 | Mega Excadrill (84%) | Dhelmise (18%) |
| 9 | Dragapult | 888–912 | 49.3 | ±2.2 | 3 | 4 | Rocket's Honchkrow (70%) | Crustle (11%) |
| 10 | Mega Lopunny | 882–917 | 49.0 | ±2.2 | 2 | 5 | Basic Box (71%) | Mega Excadrill (27%) |
| 11 | Rocket's Honchkrow | 879–920 | 48.9 | ±2.3 | 3 | 5 | Crustle (65%) | Dhelmise (29%) |
| 12 | Mega Venusaur | 874–925 | 48.6 | ±2.1 | 5 | 6 | Cynthia's Garchomp (85%) | Crustle (5%) |
| 13 | Mega Lucario | 870–930 | 48.3 | ±2.2 | 4 | 4 | Mega Excadrill (72%) | Dhelmise (5%) |
| 14 | Mega Rayquaza | 848–952 | 47.1 | ±2.2 | 3 | 7 | Basic Box (64%) | Mega Sharpedo (27%) |
| 15 | Mega Sharpedo | 846–954 | 47.0 | ±2.2 | 7 | 7 | Mega Rayquaza (73%) | Mega Venusaur (16%) |
| 16 | Cynthia's Garchomp | 834–966 | 46.3 | ±2.2 | 7 | 6 | Rocket's Honchkrow (67%) | Mega Venusaur (15%) |
| 17 | N Zoroark | 786–1014 | 43.7 | ±2.2 | 4 | 8 | Mega Rayquaza (67%) | Crustle (13%) |
| 18 | Slowking | 758–1042 | 42.1 | ±2.2 | 0 | 8 | Dragapult (57%) | Dhelmise (24%) |
| 19 | Basic Box | 665–1135 | 36.9 | ±2.2 | 0 | 11 | Slowking (58%) | Crustle (2%) |

## Changes since 2026-12-24

The run before this one was played at `2d9bf13` with the same decks, seeds and number of games. These six decks moved by more
than chance explains (5% false discovery rate over the 19 decks). The margin is 95%.

| Deck | Before | Now | Change | Without Mega Venusaur |
|---|---|---|---|---|
| Mega Venusaur | 32.5 | 48.6 | +16.1 ±2.9 | – |
| Festival Lead | 45.5 | 51.7 | +6.2 ±3.1 | +6.0 |
| Alakazam Dudunsparce | 46.7 | 51.1 | +4.3 ±3.1 | +5.1 |
| Mega Excadrill | 55.1 | 50.4 | −4.7 ±3.0 | −2.9 |
| Mega Lopunny | 54.1 | 49.0 | −5.1 ±3.1 | −3.8 |
| Dhelmise | 68.0 | 62.7 | −5.3 ±2.9 | −4.8 |

- Mega Venusaur was played with a bug before (`mega-venusaur.md`), so every deck's old result against it was too high. The last
  column leaves its matchups out. Without them the drops of Mega Excadrill and Mega Lopunny are too small to be sure of.
- A deck can also fall because its opponents were tuned, so a drop doesn't show that its own bot got worse.
- Of the 171 matchups, 10 moved by more than chance explains. Eight are Mega Venusaur's: against Dragapult, Mega Rayquaza, Mega
  Excadrill, Starmie Froslass, Mega Lopunny, Mega Lucario, Basic Box and Cynthia's Garchomp. The other two are Festival Lead
  against Slowking (33% to 64%) and Alakazam Dudunsparce against Dhelmise (16% to 40%).

## Matchups

The row deck's win % against the column deck. Columns are numbered by rank, as in the first column. A single matchup is good
to about ±10 points (95%), less when it is lopsided: 40 to 60 is too close to call. With 171 matchups, a few even ones will
land outside that by chance, so replay a surprising one near 60 on fresh seeds before acting on it.

| # | Deck | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Crustle | – | 14 | 35 | 97 | 36 | 90 | 88 | 20 | 89 | 34 | 35 | 95 | 61 | 42 | 76 | 84 | 87 | 54 | 98 |
| 2 | Dhelmise | 86 | – | 39 | 45 | 66 | 60 | 57 | 82 | 70 | 55 | 71 | 60 | 95 | 48 | 39 | 63 | 42 | 76 | 74 |
| 3 | Starmie Froslass | 65 | 61 | – | 58 | 76 | 56 | 43 | 82 | 53 | 62 | 53 | 59 | 67 | 70 | 60 | 61 | 54 | 51 | 68 |
| 4 | Hydrapple Meganium | 3 | 55 | 42 | – | 57 | 37 | 63 | 28 | 37 | 41 | 46 | 62 | 51 | 61 | 77 | 81 | 66 | 75 | 67 |
| 5 | Festival Lead | 64 | 34 | 24 | 43 | – | 56 | 38 | 60 | 41 | 53 | 60 | 56 | 51 | 36 | 66 | 67 | 68 | 64 | 50 |
| 6 | Alakazam Dudunsparce | 10 | 40 | 44 | 63 | 44 | – | 56 | 69 | 62 | 42 | 48 | 65 | 65 | 62 | 32 | 40 | 55 | 53 | 69 |
| 7 | Mega Excadrill | 12 | 43 | 57 | 37 | 62 | 44 | – | 16 | 56 | 73 | 50 | 38 | 28 | 55 | 64 | 59 | 77 | 64 | 72 |
| 8 | Ethan's Typhlosion | 80 | 18 | 18 | 72 | 40 | 31 | 84 | – | 36 | 44 | 67 | 73 | 31 | 63 | 50 | 38 | 56 | 44 | 55 |
| 9 | Dragapult | 11 | 30 | 47 | 63 | 59 | 38 | 44 | 64 | – | 55 | 70 | 53 | 52 | 45 | 57 | 59 | 40 | 43 | 58 |
| 10 | Mega Lopunny | 66 | 45 | 38 | 59 | 47 | 58 | 27 | 56 | 45 | – | 45 | 59 | 37 | 58 | 35 | 37 | 46 | 54 | 71 |
| 11 | Rocket's Honchkrow | 65 | 29 | 47 | 54 | 40 | 52 | 50 | 33 | 30 | 55 | – | 61 | 56 | 46 | 57 | 33 | 52 | 63 | 57 |
| 12 | Mega Venusaur | 5 | 40 | 41 | 38 | 44 | 35 | 62 | 27 | 47 | 41 | 39 | – | 50 | 60 | 84 | 85 | 62 | 57 | 57 |
| 13 | Mega Lucario | 39 | 5 | 33 | 49 | 49 | 35 | 72 | 69 | 48 | 63 | 44 | 50 | – | 49 | 49 | 49 | 72 | 46 | 49 |
| 14 | Mega Rayquaza | 58 | 52 | 30 | 39 | 64 | 38 | 45 | 37 | 55 | 42 | 54 | 40 | 51 | – | 27 | 57 | 33 | 62 | 64 |
| 15 | Mega Sharpedo | 24 | 61 | 40 | 23 | 34 | 68 | 36 | 50 | 43 | 65 | 43 | 16 | 51 | 73 | – | 37 | 61 | 60 | 61 |
| 16 | Cynthia's Garchomp | 16 | 37 | 39 | 19 | 33 | 60 | 41 | 62 | 41 | 63 | 67 | 15 | 51 | 43 | 63 | – | 63 | 58 | 63 |
| 17 | N Zoroark | 13 | 58 | 46 | 34 | 32 | 45 | 23 | 44 | 60 | 54 | 48 | 38 | 28 | 67 | 39 | 37 | – | 60 | 60 |
| 18 | Slowking | 46 | 24 | 49 | 25 | 36 | 47 | 36 | 56 | 57 | 46 | 37 | 43 | 54 | 38 | 40 | 42 | 40 | – | 42 |
| 19 | Basic Box | 2 | 26 | 32 | 33 | 50 | 31 | 28 | 45 | 42 | 29 | 43 | 43 | 51 | 36 | 39 | 37 | 40 | 58 | – |
