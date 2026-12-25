# Cynthia's Garchomp AI tuning

## Game-by-game fixes vs the baseline AIs (2026-12-11)

Small samples first: lost games read turn by turn (`dumpgames.test.ts`), each misplay fixed, then a paired 300-game
batch (seed 1000) against the previous step, against Mega Lucario and Mega Excadrill.

| Step | Where | vs Lucario | vs Excadrill | Kept |
|---|---|---|---|---|
| Baseline (v0.5.0 plan) | | 44.3 | 46.3 | |
| Petrel takes Fighting Gong before Poffin when a Garchomp ex is in play with no Energy for the turn (Petrel took a Poffin the bot then held back, and the Garchomp ex didn't attack: 42 picks in 600 games) | `garchomp.ts` search | 45.0 (+0.7 ± 0.7) | 46.7 (+0.3 ± 0.7) | yes |
| `spreadEnergy`: a Gible or Gabite that can already pay an attack gets its second Energy only after a bare one gets its first (about 85 in 300 games stacked a second Energy, mostly on an Active Gabite that then fell) | `plan.ts` `attackerEnergy` | 47.3 (+2.3 ± 1.1, better) | 48.7 (+2.0 ± 1.2) | yes |
| Power Weight goes on a Benched Gible or Gabite only (about 100 Weights in 300 games were lost on the Active one) | `garchomp.ts` attach | 47.0 (−0.3 ± 1.5) | 51.7 (+3.0 ± 1.6) | yes |
| With `spreadEnergy`, a Benched Gible or Gabite before the Active one | `plan.ts` | 44.0 (−3.0 ± 1.4, worse) | 52.0 (+0.3 ± 1.5) | no, reverted |
| Round 2 (goal: 50% vs Mega Lucario). A lone Active Gible with an empty Bench: Poké Pad and Fighting Gong take a Gible (Pad took a Gabite, so the bot held it), and Power Weight goes on it (two Weights held, the Gible lost on turn 2) | `garchomp.ts` search, attach | 48.7 (+1.7 ± 1.5) | 51.7 (0.0 ± 1.5) | yes |
| A lone Active with an empty Bench and no Basic in hand: the Trainers that find a Basic go first, and no other need moves its finder ahead (Hilda went ahead of Petrel for an Energy). Plan: Petrel, then Lillie's Determination, then Judge are preferred there | `sequence.ts` `loneBasic`, `garchomp.ts` uses | 51.3 (+2.7 ± 1.6) | 54.7 (+3.0 ± 1.9) | yes |
| Round 3, missed Knock Outs. A gust is weighed per target before the tie-break: the easiest 1-Prize target by the prize map (a damaged Solrock, not worth a gust) dropped the gust onto the Riolu beside it. The turn's Energy pays a retreat only into a Pokemon that can attack once up, and not with a Switch in hand (Roselia paid to retreat into a bare Garchomp ex) | `situation.ts` `gustTarget`, `moves.ts` `retreatShortfall` | 51.7 (+0.3 ± 1.7) | 56.3 (+1.7 ± 1.2) | yes |

Total: vs Mega Lucario 44.3 → 51.7, vs Mega Excadrill 46.3 → 56.3. On fresh seeds vs Mega Lucario: 49.3 (seed 5000) and
50.3 (seed 9000), so 50.3 over 900 games. Losses to Lucario that end with an empty board, per 300 games: 42 → 31.

Going second wins about 10 points less than going first on the fresh seeds (44–47 against 54–59).

Still seen: about 1 loss in 3 takes 0 Prizes (55 in 300). Most of those are Energy droughts. 8 Energy and 3 Fighting Gong
leave many turns with nothing to attach, and a Garchomp ex sits Active without attacking about 40 times in 300 games.
About 90 turns in 300 end with Energy held and none attached, most of them a Neo Upper Energy held by the owner's rule
(only for a Garchomp ex that needs both Energy that turn). Late in the game a Roselia is often held in hand while
Garchomp ex attacks: the prize map holds back a Bench that gives up the game.

A boost is shuffled away by the turn's draw Supporter about 140 times in 300 games. Once that cost a win: the bot
played Judge for an Energy with Premium Power Pro in hand, and Draconic Buster with it would have Knocked Out Mega
Lucario ex for the last Prize (fresh seed 5000, game 8, turn 17). Missing a Knock Out by 30 or less is rare (about 15
in 300 games), so this wasn't fixed.

Missed Knock Outs (a turn that starts with a Knock Out in reach by Energy, Roserade, Premium Power Pro and Boss's
Orders in hand, and takes no Prize), per 300 games vs Mega Lucario: 27 → 14 after round 3, 17 → 5 of them in lost
games. Left: Boss's Orders on Lunatone, Solrock or Shaymin, which `gustTarget` doesn't spend on 1 Prize from a
Pokemon that doesn't evolve. A Neo Upper Energy under Genesect's ACE Nullifier (with a Tool) can't be attached,
so those turns aren't misses.

## vs Mega Rayquaza (2026-12-13)

30 games read (seeds 7000–7029, 15 lost), then a paired 300-game batch (seed 1000): 46.3 → 47.3 (+1.0 ± 0.9; 5 games
turned to wins, 2 to losses). Both fixes are shared bot code (`bot.ts` `searchScore`).

- A search passes over a search Item with nothing it would use: nothing to find in the deck, dead, or only Pokémon the
  board has no place for. Petrel fetched Fighting Gong with no Fighting Energy or Gible left (game 25, turn 12) and a
  Poffin it then held (game 28, turn 9: now Switch, and Corkscrew Dive).
- One Gible takes one Gabite: with a Gabite already held, Poké Pad takes a second Gible (game 1, turn 2).

Seen once, not fixed: Judge shuffled away a Rare Candy and Garchomp ex with the Gible for them just benched (game 0,
turn 9). Most other losses: Talon Hunt on Gible and Gabite, and turns with no Energy to attach.

## Game-by-game fixes vs its five worst matchups (2026-12-24)

Hydrapple Meganium, Mega Venusaur, Dhelmise, Festival Lead and Starmie Froslass (Crustle left out). 40 games each (seed
1000), the lost ones read. Each idea was a switch, priced with `audit.mjs` on those 200 games (points of win rate, pooled).

| Idea | Changed plays | Audit | Kept |
|---|---|---|---|
| `weighsReply`: of equal Knock Outs, and of who is promoted for one, the attacker that gives up the fewest Prizes to the reply | 97 | +2.8 ± 1.0 | yes |
| `promoteUnreadyMain`: a Garchomp ex is promoted with its Energy still in hand (a Roserade went up, which can't attack or retreat for free: Hydrapple game 0, turn 10, lost from 1 Prize to 5) | 19 | +0.7 ± 0.5 | yes |
| `spareEnergyBenched`: no second Energy on an Active Garchomp ex that falls next turn, unless it brings a Knock Out; a Benched one gets it | 8 | +0.3 ± 0.2 | yes |
| Petrel takes Fighting Gong before Poffin for an Active Gible or Gabite with no Energy and two Pokemon Benched | 12 | -0.1 ± 0.2 | no |
| `promoteEvolving` | 11 | 0.0 ± 0.1 | no |
| An Active Gabite doesn't evolve into a Garchomp ex that falls next turn with no Knock Out to take | 151 | -0.3 ± 0.2 | no: Corkscrew Dive's damage and draw are worth the 2 Prizes |
| No retreat into a Garchomp ex that falls next turn with no Knock Out to take | 12 | 0.0 ± 0.0 | no |

The three kept, together, 300 paired games each (seeds 1000-1299, no look-ahead):

| Opponent | Before | After | Difference |
|---|---|---|---|
| Dhelmise | 38.3 | 43.7 | +5.3 ± 2.0 |
| Mega Venusaur | 14.7 | 17.0 | +2.3 ± 1.1 |
| Starmie Froslass | 40.0 | 42.0 | +2.0 ± 1.2 |
| Festival Lead | 36.3 | 37.3 | +1.0 ± 1.0 |
| Hydrapple Meganium | 19.0 | 20.0 | +1.0 ± 1.0 |
| All | 29.7 | 32.0 | +2.3 ± 0.6 |

On the 260 seeds not used to choose the fixes: +2.4 ± 0.7. `spareEnergyBenched` is on for this deck only; the other
`spreadEnergy` decks weren't measured. Against the two Grass decks most losses are Weakness: a Garchomp ex that attacks
without a Knock Out nearly always falls to the next Myriad Leaf Shower.

## Misplay review (2026-12-25)

32 games (8 each against Mega Lucario, Mega Venusaur, Dragapult and Alakazam Dudunsparce, seed 11000), read move by move for
obvious misplays, fixed and played again. The fixes are not measured on win rate. Puzzles are in
`src/ai/puzzles/cynthia-s-garchomp.json`.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Champion's Call took an evolution with nothing to go on (a second Gabite with no Gible left to evolve) over a Roserade for the Roselia in play, or the Gible itself. About 100 times per 100 games | `searchScore`: a held Gabite with no Gible is no base; for Champion's Call an evolution without a base comes last, its Basic just before it | `gc-call-playable`, `gc-call-gible`, check `deadFind` | yes |
| Hilda took Garchomp ex for a Gabite that couldn't be played, not the Roserade a Roselia in play evolves into | the same rule | `gc-hilda-basic`, `gc-hilda-roserade` | yes |
| A Knock Out was there with Hilda, Petrel, Fighting Gong or Poké Pad in hand, and the bot attacked for less or passed | `findersForKnockOut` in the plan: the tutor search (`tutorLine.ts`) also tries these Trainers, Supporters last | `gc-petrel-gong-buster` | yes |
| Rare Candy and Garchomp ex stayed in hand with a charged Gible on the Bench | `candyForKnockOut` in the plan: Rare Candy is part of a Knock Out line (`koPlan.ts`) | `gc-candy-tempo` | yes |
| The Gible with the Energy evolved and lost the turn's Knock Out (Rock Hurl ignores Resistance, Dragonslice doesn't) | `tutorEvolution` skips an evolution that lowers the turn's best Knock Out, for every deck | `gc-candy-tempo`, check `evolvedAway` | yes |
| Premium Power Pro played for a Knock Out that a free Champion's Call and Roserade made without it | `freeBeforeBoost`: free evolutions and Abilities first, for every deck | `gc-boost-early` | yes |
| Fighting Gong took a Gible with Poffin in hand and no Energy | a search entry: Energy first when Poffin can bring the Gible | `gc-gong-energy` | yes |
| An Energy put on a doomed Spiritomb, then Judge drew a Gible | `unwasted`: no Energy before a shuffle on an Active that falls next turn, unless it gets a stronger attack, for every deck. An attack the opponent can't repeat next turn (Mega Brave) doesn't count (Basic Box check game 11, turn 4) | `gc-energy-lost` | yes |
| Neo Upper Energy on an Active Garchomp ex that had both its Energy | the attach rule stops at one Energy; `idleEnergy` judges Neo Upper too | `garchomp.test.ts` | yes |
| The Pokemon sent up couldn't Knock Out next turn while another could, with the evolution or the Energy found by Champion's Call or Hilda | the promotion counts what the finders reach (`reachedLines`, `energyToFind`) | `gc-promote-gabite`, `gc-promote-hilda` | yes |
| Caused by the finders above: Petrel took Premium Power Pro for 1 Prize and left a lone Gible with an empty Bench (103 of 132 playouts lost by the next turn, none with Poffin) | `mustBench` in `tutorLine.ts`: a finder brings a Basic first, unless the Knock Out wins | `gc-petrel-empty-bench` | yes |
| Poké Pads kept in hand with a Roserade held and no Roselia in play | a search entry: the Pad takes the Roselia once a Gabite is in play | `gc-pad-roselia` | yes |
| Champion's Call took a Roselia although the Poffin in hand brings one | a Poffin in hand counts as its Basics: Call takes the evolution, those that go on something in play first | `gc-call-poffin-roselia` | yes |
| Spiritomb benched for nothing, a free Prize; Budew benched under Risky Ruins | `benchOnly` conditions | `gc-spiritomb-prize`, `gc-budew-ruins` | yes |

Seen and left alone:

| Suspect | Why | Kept |
|---|---|---|
| Champion's Call takes a Gible although Petrel could bring a Poffin the same turn (check game 2, turn 3: -8.7 ± 4.9 points in playouts) | tried: Call then took a Roserade over the Garchomp ex a Benched Gabite evolves into, and Petrel wasn't played or took Fighting Gong (check game 4, turn 9) | no |
| Energy on an Active Gible that falls next turn, for Rock Hurl's 20 | tried for every deck before and rejected (`shared-switches.md`) | no |
| Gabite evolves into a Garchomp ex whose Knock Out then loses the game | not evolving an Active Gabite was measured and rejected above; the bot didn't foresee the hit | no |
| Retreat between two identical Garchomp ex | harmless: same attack, same damage left | no |
| Petrel for a Judge or a Poffin it then holds late in a lost game | nothing better in the deck, or the Bench is held back on purpose | no |
| Poffin or Poké Pad that finds nothing useful just before Corkscrew Dive | right: it empties the hand for the draw | no |
| Champion's Call takes Spiritomb late | nothing else left to take | no |

Read again after the fixes: 16 of the 32 games (6 of them in part), and the card uses of all 32.

Then every deck, 20 games each against Mega Lucario (870cc74 against 91ba6c1): 24 of 380 games changed, 20 of them this deck's.
16 of the changed turns were better, 4 the same, 2 unsure and 2 worse, and the worse ones are fixed: the empty Bench above, and
Basic Box game 11. Left for the reviews of those decks: Mega Venusaur (Dawn with no Bulbasaur, game 17 turn 2: fixed), Ethan's
Typhlosion (Adventure's Quilava with no Cyndaquil, game 12 turn 7), Hydrapple Meganium (Bug Catching Set's second Hydrapple ex, game 15
turn 8). In Dragapult, reviewed already, Poké Pad took a Drakloak with no Dreepy left over a Dudunsparce (game 2, turn 7).

Played again on 6af4e71 after those fixes: 6 of 380 games changed, all 6 for the better, and no new flag.
