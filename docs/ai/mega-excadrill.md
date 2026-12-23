# Mega Excadrill: tuning notes

The plan is `src/ai/strategy/megaExcadrill.ts` (tests in `src/ai/megaExcadrill.test.ts`).

## Owner's game 2243095236 vs Cynthia's Garchomp (2026-12-22)

Both Drilbur and a Mega Excadrill ex were Prized, and Precious Trolley showed it on turn 1. The bot kept the Excadrill plan:
Metallic Signal took the other Mega Excadrill ex on turn 3, the Energy went one each on three Metang, and Genesect ex
stood Active with none. Win rates are 100 playouts from the start of turn 1 with the bot's Prizes kept and the other
hidden cards dealt again, plain bot on both sides (no look-ahead), before the plan waited for the first search.

| Change (from the first search on, while every Drilbur or every Mega Excadrill ex is Prized) | Win rate from there | Difference | Kept |
|---|---|---|---|
| The plan as it was | 8% | | |
| Excadrill left out of the searches and the board, Metagross and Fezandipiti ex main | 8% | 0.0 ±3.2 | no, does nothing alone |
| ... and Fezandipiti ex benched | 2% | −6.0 ±3.1 | no |
| ... and Genesect ex a secondary attacker | 7% | −1.0 ±3.0 | no, the Energy still goes elsewhere |
| ... and Genesect ex the first main attacker | 48% | +40.0 ±5.7 | |
| ... and both: Genesect ex first, Fezandipiti ex benched | 52% | +44.0 ±5.4 | yes (`withoutExcadrill`) |

The final code (it also waits for the first search of the deck, `searchedDeck`), 200 playouts with the same Prizes, against
100 of the old plan on the first of the same seeds:

| Opponent | Old plan | `withoutExcadrill` | With at most one Fezandipiti ex in play (dropped) |
|---|---|---|---|
| Cynthia's Garchomp | 8% | 50% | 47.5% |
| Mega Lucario | 32% | 62% | 53% |
| Mega Excadrill | 8% | 65.5% | 66% |

Both Drilbur are Prized in about 1 game of 120, so a 300-game batch would not show it.

Open: the look-ahead deals the bot's own Prizes again (`determinize`), so inside its rollouts the Drilbur can be back in the
deck even after the bot has searched it.

## Genesect ex attacking in normal games (owner, 2026-12-22)

Priced with `scripts/audit.mjs` on 20 games per opponent, 16 playouts a change, no look-ahead; no 300-game batch.

| Change | vs Mega Lucario | vs Mega Excadrill | Kept |
|---|---|---|---|
| Protect Charge against any deck, not only those that attack twice | no play changed | no play changed | yes, owner: Genesect ex rarely has the Energy, but uses it when it does (a Drilbur back from the Prizes) |
| ... and Genesect ex a secondary attacker, so it is sent Energy | −1.4 ±1.7 | −2.3 ±3.4 | no: the Energy came off the Metang line (−2.5 ±1.1 and −2.0 ±1.5 a time) |

## Who is promoted with Mega Excadrill ex in hand (tester's report, 2026-12-23)

The bot promoted Beldum or Metang next to a Drilbur that evolved into Mega Excadrill ex on its next turn, then paid the
retreat with Metal Maker's Energy. The promotion score saw the Drilbur as it stood, not what it became. In 20 games vs Mega
Lucario (seeds 1000 on, no look-ahead) 6 promotions were followed by such a retreat (5 of Beldum or Metang, 1 of
Fezandipiti ex). Priced with `scripts/audit.mjs`, 48
playouts a change; no 300-game batch.

| Change | Changed plays | Per game | Kept |
|---|---|---|---|
| A Drilbur the hand evolves counts as Mega Excadrill ex when it should be able to attack (`promoteEvolving`) | 5, +4.2 ±1.7 each | +1.0 ±0.6 | yes |
| ... and a Beldum with a Metang in hand counts as a charger | 1 more, -10.4 ±8 | +0.5 ±0.8 | no, too little to tell |

Two of the 6 stay: in one the Excadrill was drawn after the promotion, the other needs the second row. The rule is behind the
switch `promoteEvolving` for the other decks, not measured there.
