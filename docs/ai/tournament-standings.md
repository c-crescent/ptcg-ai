# Bot deck standings

Played 2026-12-24 at commit `2d9bf13`: every one of the 190 matchups between the 20 decks in
`src/opponents/decks/` (no mirrors), 100 games each, 19,000 in all. Seeds 90000–90099 in every matchup, each deck going
first in 50 of the 100. Bots played both sides, with no experiment switches and without the reply look-ahead that live
games use. Games that ended without a winner, left out of the win rates: 1 in Crustle – Mega Lopunny.

To replay a matchup at that commit: `WHY=0 PAR_DECK="<deck>" PAR_OPP="<opponent>" node scripts/tune-par.mjs 100 90000 4 <label>`.

**Not comparable with the old standings.** Until 2026-12-24 this file held 100 single-elimination tournaments between 14
decks (2026-12-22, commit `67d26a1`). Those win rates came from another field, with winners meeting winners, so a
difference from them doesn't show that a deck got better or worse.

\* Mega Garchomp Z has no bot plan of its own and plays on the generic one, so its results say little about the deck.

## Overall ranking

Win rate: the average over the deck's 19 matchups, each counting the same. The margin is 95%, for games against exactly
these decks as the bot plays them. Neighbours whose difference is within about 3 points can swap. Good and bad matchups are
those won or lost at 60% or more. The best matchup leaves out Mega Garchomp Z, which nearly every deck beats most easily.

| # | Deck | Won–lost | Win % | Margin | Good | Bad | Best matchup | Worst matchup |
|---|---|---|---|---|---|---|---|---|
| 1 | Dhelmise | 1323–577 | 69.6 | ±1.9 | 12 | 1 | Mega Lucario (95%) | Mega Sharpedo (38%) |
| 2 | Starmie Froslass | 1249–651 | 65.7 | ±2.0 | 13 | 1 | Mega Venusaur (88%) | Mega Excadrill (27%) |
| 3 | Crustle | 1232–667 | 64.9 | ±1.8 | 11 | 5 | Mega Venusaur (99%) | Dhelmise (14%) |
| 4 | Mega Excadrill | 1073–827 | 56.5 | ±2.0 | 10 | 3 | Basic Box (77%) | Crustle (14%) |
| 5 | Mega Lopunny | 1057–842 | 55.7 | ±2.1 | 9 | 4 | Mega Venusaur (85%) | Mega Excadrill (28%) |
| 6 | Hydrapple Meganium | 1054–846 | 55.5 | ±2.0 | 9 | 5 | Cynthia's Garchomp (81%) | Crustle (3%) |
| 7 | Dragapult | 1045–855 | 55.0 | ±2.1 | 6 | 2 | Mega Venusaur (88%) | Crustle (11%) |
| 8 | Rocket's Honchkrow | 1025–875 | 53.9 | ±2.1 | 7 | 3 | Mega Venusaur (70%) | Dragapult (28%) |
| 9 | Mega Lucario | 996–904 | 52.4 | ±2.1 | 6 | 4 | Mega Venusaur (76%) | Dhelmise (5%) |
| 10 | Ethan's Typhlosion | 974–926 | 51.3 | ±2.0 | 6 | 8 | Mega Excadrill (85%) | Dhelmise (17%) |
| 11 | Mega Sharpedo | 955–945 | 50.3 | ±2.1 | 6 | 7 | Mega Rayquaza (74%) | Hydrapple Meganium (24%) |
| 12 | Cynthia's Garchomp | 940–960 | 49.5 | ±2.1 | 6 | 6 | N Zoroark (69%) | Crustle (15%) |
| 13 | Alakazam Dudunsparce | 938–962 | 49.4 | ±2.0 | 7 | 7 | Mega Venusaur (73%) | Crustle (6%) |
| 14 | Festival Lead | 911–989 | 47.9 | ±2.1 | 5 | 7 | N Zoroark (70%) | Starmie Froslass (21%) |
| 15 | Mega Rayquaza | 910–990 | 47.9 | ±2.1 | 4 | 7 | Mega Venusaur (76%) | Mega Sharpedo (26%) |
| 16 | Slowking | 882–1018 | 46.4 | ±2.1 | 2 | 6 | Festival Lead (67%) | Dhelmise (21%) |
| 17 | N Zoroark | 803–1097 | 42.3 | ±2.1 | 3 | 10 | Slowking (65%) | Crustle (18%) |
| 18 | Basic Box | 763–1137 | 40.2 | ±2.0 | 2 | 9 | Mega Venusaur (65%) | Crustle (3%) |
| 19 | Mega Venusaur | 664–1236 | 34.9 | ±1.9 | 3 | 13 | Mega Sharpedo (72%) | Crustle (1%) |
| 20 | Mega Garchomp Z \* | 205–1695 | 10.8 | ±1.4 | 0 | 19 | Mega Venusaur (21%) | Dhelmise (1%) |

## Matchups

The row deck's win % against the column deck. Columns are numbered by rank, as in the first column. A single matchup is good
to about ±10 points (95%), less when it is lopsided: 40 to 60 is too close to call. With 190 matchups, a few even ones will
land outside that by chance, so replay a surprising one near 60 on fresh seeds before acting on it.

| # | Deck | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Dhelmise | – | 44 | 86 | 56 | 53 | 48 | 77 | 71 | 95 | 83 | 38 | 66 | 84 | 77 | 58 | 79 | 56 | 78 | 75 | 99 |
| 2 | Starmie Froslass | 56 | – | 65 | 27 | 70 | 52 | 54 | 59 | 65 | 83 | 66 | 62 | 60 | 79 | 73 | 59 | 61 | 76 | 88 | 94 |
| 3 | Crustle | 14 | 35 | – | 86 | 37 | 97 | 89 | 35 | 65 | 22 | 71 | 85 | 94 | 46 | 42 | 49 | 82 | 97 | 99 | 87 |
| 4 | Mega Excadrill | 44 | 73 | 14 | – | 72 | 41 | 46 | 50 | 28 | 15 | 64 | 58 | 56 | 73 | 62 | 68 | 77 | 77 | 73 | 82 |
| 5 | Mega Lopunny | 47 | 30 | 63 | 28 | – | 63 | 53 | 45 | 34 | 63 | 44 | 39 | 70 | 48 | 65 | 60 | 55 | 82 | 85 | 84 |
| 6 | Hydrapple Meganium | 52 | 48 | 3 | 59 | 37 | – | 39 | 47 | 51 | 34 | 76 | 81 | 35 | 60 | 69 | 69 | 66 | 70 | 69 | 89 |
| 7 | Dragapult | 23 | 46 | 11 | 54 | 47 | 61 | – | 72 | 54 | 64 | 57 | 57 | 49 | 67 | 53 | 43 | 48 | 59 | 88 | 92 |
| 8 | Rocket's Honchkrow | 29 | 41 | 65 | 50 | 55 | 53 | 28 | – | 59 | 41 | 60 | 35 | 66 | 44 | 57 | 60 | 70 | 55 | 70 | 87 |
| 9 | Mega Lucario | 5 | 35 | 35 | 72 | 66 | 49 | 46 | 41 | – | 68 | 47 | 53 | 35 | 58 | 59 | 42 | 71 | 49 | 76 | 89 |
| 10 | Ethan's Typhlosion | 17 | 17 | 78 | 85 | 37 | 66 | 36 | 59 | 32 | – | 46 | 39 | 39 | 36 | 60 | 49 | 53 | 54 | 76 | 95 |
| 11 | Mega Sharpedo | 62 | 34 | 29 | 36 | 56 | 24 | 43 | 40 | 53 | 54 | – | 45 | 71 | 31 | 74 | 59 | 66 | 66 | 28 | 84 |
| 12 | Cynthia's Garchomp | 34 | 38 | 15 | 42 | 61 | 19 | 43 | 65 | 47 | 61 | 55 | – | 67 | 37 | 42 | 58 | 69 | 57 | 33 | 97 |
| 13 | Alakazam Dudunsparce | 16 | 40 | 6 | 44 | 30 | 65 | 51 | 34 | 65 | 61 | 29 | 33 | – | 56 | 57 | 52 | 62 | 67 | 73 | 97 |
| 14 | Festival Lead | 23 | 21 | 54 | 27 | 52 | 40 | 33 | 56 | 42 | 64 | 69 | 63 | 44 | – | 39 | 33 | 70 | 43 | 46 | 92 |
| 15 | Mega Rayquaza | 42 | 27 | 58 | 38 | 35 | 31 | 47 | 43 | 41 | 40 | 26 | 58 | 43 | 61 | – | 58 | 37 | 62 | 76 | 87 |
| 16 | Slowking | 21 | 41 | 51 | 32 | 40 | 31 | 57 | 40 | 58 | 51 | 41 | 42 | 48 | 67 | 42 | – | 35 | 46 | 49 | 90 |
| 17 | N Zoroark | 44 | 39 | 18 | 23 | 45 | 34 | 52 | 30 | 29 | 47 | 34 | 31 | 38 | 30 | 63 | 65 | – | 55 | 46 | 80 |
| 18 | Basic Box | 22 | 24 | 3 | 23 | 18 | 30 | 41 | 45 | 51 | 46 | 34 | 43 | 33 | 57 | 38 | 54 | 45 | – | 65 | 91 |
| 19 | Mega Venusaur | 25 | 12 | 1 | 27 | 15 | 31 | 12 | 30 | 24 | 24 | 72 | 67 | 27 | 54 | 24 | 51 | 54 | 35 | – | 79 |
| 20 | Mega Garchomp Z \* | 1 | 6 | 13 | 18 | 16 | 11 | 8 | 13 | 11 | 5 | 16 | 3 | 3 | 8 | 13 | 10 | 20 | 9 | 21 | – |
