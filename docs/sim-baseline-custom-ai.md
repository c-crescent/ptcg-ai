# Custom-AI decks: round-robin baseline

Recorded 2026-12-14 at commit `d0bcd37`, no experiment switches on. The 13 decks with their own AI plan, each pair
once: 200 games per matchup with `scripts/tune-par.mjs 200 1000 8` (seeds 1000-1199, seats and the first player
alternating), so a rerun gives the same games. The generic-plan decks (Ethan's Typhlosion, Mega Garchomp Z) are left
out. Each cell is the row deck's win % against the column deck; the average is over its 12 opponents (standard error
about 3.5 points per cell). Basic Box vs Dragapult was played after the fix for a rejected Meowth ex bench (seed 1102),
which changes no other matchup: the bot's move differs only where it used to be refused.

Games: 15600 in 78 matchups (3029s), no result: 2

| # | Deck | Avg win % |
|---|---|---|
| 1 | Mega Excadrill | 58.0 |
| 2 | Mega Lucario | 57.6 |
| 3 | Mega Lopunny | 56.7 |
| 4 | Dragapult | 55.9 |
| 5 | Mega Venusaur | 55.7 |
| 6 | Cynthia's Garchomp | 54.3 |
| 7 | Alakazam Dudunsparce | 52.8 |
| 8 | Rocket's Honchkrow | 50.3 |
| 9 | Mega Rayquaza | 45.0 |
| 10 | Festival Lead | 44.3 |
| 11 | Basic Box | 42.3 |
| 12 | Slowking | 40.2 |
| 13 | N Zoroark | 36.9 |

| vs → | EXC | LUC | LOP | DPL | VEN | GAR | ALA | HON | RAY | FES | BOX | SLO | NZO |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **EXC** | – | 30 | 76 | 46 | 35 | 44 | 47 | 56 | 72 | 68 | 75 | 68 | 82 |
| **LUC** | 71 | – | 67 | 52 | 58 | 49 | 40 | 52 | 62 | 60 | 44 | 55 | 84 |
| **LOP** | 25 | 33 | – | 49 | 67 | 29 | 76 | 55 | 74 | 58 | 76 | 72 | 69 |
| **DPL** | 55 | 48 | 52 | – | 51 | 50 | 50 | 68 | 64 | 70 | 57 | 54 | 55 |
| **VEN** | 65 | 42 | 34 | 50 | – | 88 | 39 | 39 | 62 | 60 | 59 | 61 | 74 |
| **GAR** | 56 | 51 | 71 | 50 | 13 | – | 60 | 66 | 49 | 42 | 63 | 55 | 79 |
| **ALA** | 53 | 60 | 25 | 51 | 62 | 41 | – | 34 | 67 | 56 | 66 | 58 | 63 |
| **HON** | 45 | 48 | 46 | 32 | 61 | 35 | 66 | – | 51 | 50 | 52 | 56 | 64 |
| **RAY** | 29 | 38 | 27 | 36 | 39 | 52 | 34 | 49 | – | 61 | 68 | 76 | 35 |
| **FES** | 32 | 41 | 42 | 30 | 41 | 58 | 44 | 51 | 40 | – | 46 | 38 | 71 |
| **BOX** | 25 | 56 | 24 | 44 | 42 | 38 | 34 | 48 | 32 | 54 | – | 63 | 50 |
| **SLO** | 32 | 46 | 28 | 47 | 40 | 45 | 42 | 45 | 24 | 63 | 37 | – | 36 |
| **NZO** | 18 | 17 | 31 | 46 | 27 | 22 | 38 | 36 | 66 | 30 | 51 | 65 | – |

ALA = Alakazam Dudunsparce, BOX = Basic Box, GAR = Cynthia's Garchomp, DPL = Dragapult, FES = Festival Lead, EXC = Mega Excadrill, LOP = Mega Lopunny, LUC = Mega Lucario, RAY = Mega Rayquaza, VEN = Mega Venusaur, NZO = N Zoroark, HON = Rocket's Honchkrow, SLO = Slowking
