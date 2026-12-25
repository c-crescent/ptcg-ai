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

## Misplay review (2026-12-25)

32 games (seed 210000, 8 each: Mega Lucario, Dragapult, Starmie Froslass, Hydrapple Meganium), all read, all replayed after the fixes
with the changed games read. Look-ahead off. Win rate not measured: these are clear mistakes. Puzzle names start with `exc-`; every one
fails on f43a3a4. The first five checks below flagged Mega Excadrill 31 times in the 32 games before the fixes, and never after.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Metang evolved into Metagross with its Metal Maker unused that turn, also inside a Knock Out line (13 times in 32 games) | `abilityLostByEvolving` and `abilityBefore` in `bot.ts`, every deck: a draw, search or Energy Ability goes before the evolution that ends it, unless the line wins | `metal-maker-before-metagross`, `-2`, check `abilityLost` | yes |
| Special Red Card into the 3 cards another one had just left, or into 2 or fewer (4) | `playableTrainers`, every deck; the engine notes `turnFlags.redCard` | `second-red-card`, check `redCardAgain` | yes |
| A second Genesect ex benched with nothing left for Metallic Signal to find (2) | the plan's `signalFinds`: own turn 3 or earlier, or an evolution in the deck for a Pokémon in play | `second-genesect-finds-nothing`, `-2`, check `emptySearcher` | yes |
| ... the same without the "turn 3 or earlier" | | dropped the second Genesect ex from an early Precious Trolley | no |
| Energy to the plan's lead on the Bench that would have let the Active main attacker attack (5) | `attackerEnergy` in `plan.ts`, every deck | `energy-lets-active-attack`, `-2`, check `attackUnpaid` | yes |
| Energy Recycler for fewer Energy than it could take, or with plenty left in the deck (7) | the handler takes up to 5; the plan waits for 3 or more in the discard pile, or 4 or fewer in the deck | unit test, check `fewReturned` | yes |
| A lone Active with Fezandipiti ex benched with Precious Trolley and Buddy-Buddy Poffin in hand to fill the Bench | `basicToBench` | `fezandipiti-before-trolley` | yes |
| Brock's Scouting for 2 Basics with a lone Active, although Petrel in hand finds Precious Trolley | `orderForNeed` in `sequence.ts` | `petrel-before-brock` | yes |
| Under Item lock, Petrel fetched a Precious Trolley that couldn't be played, with Brock's Scouting in hand | `openingNeed` in `sequence.ts` | `item-lock-brock` | yes |
| ... a first version, also with no Supporter of the opening in hand | | Petrel then took Brock's Scouting instead of the Trolley for later | no |
| Metallic Signal took Mega Excadrill ex with every Drilbur gone (Prized or discarded) | `excadrillGone` in the plan also counts the discard pile | `no-drilbur-left-signal`, `-2` | yes |
| A Beldum benched into Phantom Dive when its fall was the opponent's last Prize | `winsByCounters` in `needs.ts` adds the Prizes of an Active that falls to the attack, every deck | unit test | yes |
| Boss's Orders brought up a Drakloak or Dreepy that Cruel Arrow (100 to any of their Pokémon) then Knocked Out; it reaches the Bench by itself (2 turns before the first fixes, 2 after them) | `reachesBenched` in `koPlan.ts`, every deck: their one attacker line is no reason for a gust when the best line without one takes it there | `no-boss-for-cruel-arrow`, `-2`, check `gustUnneeded` | yes |
| ... the same whenever any position could reach it | | after a retreat to Fezandipiti ex a charged Dreepy counted as reached, and Mega Excadrill ex only took the Budew in front (Dragapult game 1, turn 8) | no |
| The turn's Energy toward the retreat for a ready Mega Excadrill ex behind a Metang | | built, then taken out: that Metang would have fallen next turn to Mega Lucario ex or Dragapult ex with the Energy on it | no |

Suspects dropped: an Active Metang kept as it is (the plan's Metal Maker engine); Poffin before Trolley (the same Bench); Transceiver,
Brock's Scouting, Metallic Signal or Metal Maker finding nothing (nothing lost); Call for Family with a full Bench; a Drilbur benched
against Dragapult (game 5, turn 10: 70 HP survives 60). Energy on an Active that falls next turn is an old idea, see
`shared-switches.md`.

Every-deck check (20 games each against Mega Lucario, seed 1000): 37 of 380 games changed, 12 of them of this deck; 21 changed turns better,
16 equal, none worse. Small and left open: game 17, turn 10, Energy Recycler puts 5 Energy back with Mega Excadrill ex already charged and
one Prize to find, which thins out the draws (-8 ± 8 in playouts).

Open, with the owner: which evolution Metallic Signal takes first when Mega Excadrill ex would attack this turn; extra cards taken into
the hand against Resentful Refrain; spreading Metal Maker's Energy so that a retreat can be paid.
