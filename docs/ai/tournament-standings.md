# Bot tournament standings

Recorded 2026-12-22 at commit `67d26a1`, no experiment switches on. 100 tournaments as the app plays them (`src/tournament/bracket.ts`):
8 decks, single elimination, one game per match, 700 matches. Bots played every deck, without the reply look-ahead. No game
stalled or was settled by the seed. Played with a one-off script that isn't in the repo; tournament `i` (0-99) used seed
`20261222 + i * 100003`, with the 14 decks in turn in the player's place and the other 7 drawn at random.

The 14 decks with their own AI plan; Mega Garchomp Z has none and is left out. The standard error of a win rate is about
5 points, so neighbouring ranks can swap, and ranks 3 to 12 are too close to order.

| # | Deck | Entered | Won–lost | Match win % | Out in the quarterfinal | Finals | Titles |
|---|---|---|---|---|---|---|---|
| 1 | Mega Lopunny | 54 | 74–42 | 63.8 | 31.5% | 25 | 12 |
| 2 | Mega Lucario | 47 | 57–37 | 60.6 | 34.0% | 16 | 10 |
| 3 | Alakazam Dudunsparce | 67 | 63–56 | 52.9 | 49.3% | 18 | 11 |
| 4 | Dragapult | 60 | 57–51 | 52.8 | 48.3% | 17 | 9 |
| 5 | Ethan's Typhlosion | 62 | 58–53 | 52.3 | 45.2% | 15 | 9 |
| 6 | Mega Excadrill | 53 | 46–46 | 50.0 | 49.1% | 12 | 7 |
| 7 | Cynthia's Garchomp | 51 | 44–45 | 49.4 | 49.0% | 12 | 6 |
| 8 | Slowking | 58 | 48–51 | 48.5 | 53.4% | 14 | 7 |
| 9 | Mega Venusaur | 55 | 47–51 | 48.0 | 41.8% | 11 | 4 |
| 10 | Rocket's Honchkrow | 58 | 45–51 | 46.9 | 56.9% | 13 | 7 |
| 11 | Mega Rayquaza | 64 | 50–58 | 46.3 | 51.6% | 13 | 6 |
| 12 | Festival Lead | 50 | 37–45 | 45.1 | 58.0% | 11 | 5 |
| 13 | Basic Box | 63 | 41–59 | 41.0 | 63.5% | 14 | 4 |
| 14 | N Zoroark | 58 | 33–55 | 37.5 | 63.8% | 9 | 3 |
