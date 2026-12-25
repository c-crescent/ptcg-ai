# Hydrapple Meganium

Planned and tuned by Claude at the owner's request (2026-12-23): the owner gave the list and asked for the strategy to be worked
out. The plan is `src/ai/strategy/hydrappleMeganium.ts`. The first round was limited to batches of 40 games, so
its numbers are rough (about ±8 points for one win rate). Look-ahead off throughout.

## The idea

Wild Growth makes each Basic Grass Energy count as two, so Syrup Storm does 30 + 60 for each Grass card in play (30 + 30 without
Meganium). Grass cards for a one-hit Knock Out with Meganium: 6 for 340 to 380 HP, 5 for 280 to 330; 3 for Cynthia's Garchomp ex and
2 for N's Zoroark ex (weak to Grass). Teal Dance and Ripening Charge put the Grass down, Celebi's Traverse Time finds the lines.

Over 640 games (8 batches of two versions of the plan) the deck won 73% of the games with both Meganium and Hydrapple ex out by its
4th turn (96 games), 48% with Meganium alone (73), 41% with Hydrapple ex alone (49) and 40% with neither (422). Getting both out
is what is left to improve: Meganium is out by turn 4 in only about a quarter of the games.

## Win rates

The current matchup win rates are in `tournament-standings.md`. Going first or second makes no clear difference:
47% first, 50% second (320 games).

## What was tried

| Idea | Result | Kept |
|---|---|---|
| Teal Dance with the hand's only Grass instead of attaching it; a search counts Grass that Teal Dance can still attach; Bayleef and Meganium before the Hydrapple line; one Dipplin for one Applin | Mega Lucario 35 → 40, Mega Excadrill 57.5 → 65 (one batch each) | yes |
| Bug Catching Set before Ultra Ball; Forest, Meganium and Hydrapple ex held back from discards; Night Stretcher for a Basic whose evolution is in hand | Mega Lucario +5.0 ± 6.1, Mega Excadrill 0.0 ± 5.1 | yes |
| Celebi always Traverse Time over Solar Cutter's 30; Forest to replace Risky Ruins | Dragapult +5.0 ± 5.0, Mega Lopunny +5.0 ± 3.5, Mega Lucario +2.5 ± 2.5 | yes |
| No hiding from Ethan's Typhlosion or Honchkrow until it is a Stage away (`oneShotNext`, every deck) | Ethan's Typhlosion -2.5 ± 8.4; it ends a wasted retreat in about half the games | yes |
| Meganium before the second Ogerpon ex on the board | -2.5 ± 1.8 (4 opponents, 160 games), and Meganium no sooner | no |
| Celebi fetched early (2nd on the board for 2 turns) | 80 games each: Dragapult 14 won, 3 lost; Mega Lopunny 12, 7; Mega Excadrill 8, 7; Mega Lucario 4, 12 | yes, not against Mega Lucario |
| Ripening Charge on the Active, not spread to the Bench | +0.6 ± 1.7 (4 opponents, 160 games): no difference | no |

## Second round: 100-game batches (2026-12-23)

Screened on seed 5000 against Alakazam Dudunsparce, Dragapult, Mega Lopunny, Mega Lucario and Mega Excadrill, then confirmed on fresh
seeds. The screening seed misled: eight changes that took it from 39.4% to 44.4% there gave 0.0 ± 1.6 on the 500 games of seed 7000.
Judge a change of this deck on fresh seeds only, over 2000 paired games or more.

Kept, as one set: 46.2% → 48.3% over 2000 paired games of seeds 7000, 9000, 11000 and 13000 (+2.1 ± 0.9; without seed 7000, which had a
say in picking the set, +2.7 ± 1.0). Against the 10 other decks 63.8% → 65.3% (+1.5 ± 1.1, 1000 paired games of seed 15000). No single
change is shown to help by itself.

- `weighsReply`: of Knock Outs for the same Prizes, the one whose attacker gives up fewer to the reply, and who is promoted by the same rule.
- `grassEngine`: Night Stretcher for the Grass Teal Dance and Ripening Charge can still attach, in a Knock Out line; Teal Dance doesn't
  take the Grass that pays the retreat into a big hit, and goes on the Bench first once the Active is about to fall. With more
  Ogerpon ex than Grass, a line tries each one dancing first (added after the set, +0.1 ± 0.2 over 1500 games).
- `searcher.afterFreePlays`: Celebi steps up only after the free Abilities and searches.
- `searchesWhenStranded`: a lone Active with no Basic in hand always plays Ultra Ball, for the board's first Basic.
- A second Chikorita on the board while no Meganium is out.

| Opponent (400 games) | Before | After | Opponent (100 games) | Before | After |
|---|---|---|---|---|---|
| Mega Excadrill | 52.8 | 56.8 | Mega Garchomp Z | 94 | 92 |
| Dragapult | 49.8 | 49.2 | Cynthia's Garchomp | 80 | 86 |
| Mega Lucario | 46.8 | 47.0 | N Zoroark | 66 | 70 |
| Alakazam Dudunsparce | 41.0 | 46.8 | Slowking | 69 | 67 |
| Mega Lopunny | 40.8 | 41.8 | Mega Venusaur | 63 | 67 |
| | | | Basic Box | 69 | 65 |
| | | | Mega Rayquaza | 67 | 65 |
| | | | Rocket's Honchkrow | 51 | 50 |
| | | | Festival Lead | 44 | 47 |
| | | | Ethan's Typhlosion | 35 | 44 |

| Not kept (500 games of seed 5000 each) | Result |
|---|---|
| Ogerpon ex behind a 1-Prize Pokemon when it would fall with no Knock Out | -0.8 ± 0.6, and -1.8 ± 0.9 when it could still hit |
| Meganium as a second attacker | -2.0 ± 1.3 |
| Energy to Hydrapple ex first (`buildMainFirst`) | -1.2 ± 1.0 |
| Meganium's line first, or right after Celebi, for 2 turns | 0.0 ± 0.9; +0.6 ± 1.0 |
| Hydrapple ex's line first for 2 turns | +0.4 ± 1.4; against Alakazam 9 won, 2 lost, then 9, 8 on 200 fresh games |
| Ogerpon ex, or a 1-Prize Basic, Active first | 0.0 ± 0.6; 0.0 ± 1.1 |
| No early Celebi; Celebi staying back when the Active hits for 120 | -0.4 ± 1.3; -0.4 ± 0.5 |
| Celebi fed before Teal Dance; Ripening Charge where the turn's hit is hardest | -0.2 ± 1.0; -0.6 ± 0.7 |
| Judge and Iris's Fighting Spirit kept without Lillie's in hand | +0.2 ± 0.7 |
| Fezandipiti ex benched with any hand (`flipWithAnyHand`) | +0.4 ± 1.0 |
| `drawAmongLiabilities`; `promoteUnreadyMain` | +0.8 ± 0.4; +0.4 ± 0.3; both together -0.4 on seed 7000 |
| Unfair Stamp at once, stalling with Boss's Orders, Cruel Arrow for a Knock Out | no change in play or 0.0 |

A deck's own `keep` entry for Lillie's Determination replaces the general one (kept while setting up): losing that cost 2.2 points here.

A switch for going second can't be measured in self-play: `tune-par.mjs` has each side go first in half the games whatever the plan
says. Compare a run's win rates going first and second instead.

The shared changes left other decks where they were (40 paired games each): Mega Venusaur against Mega Lucario +2.5 ± 4.4 and
Ethan's Typhlosion -2.5 ± 5.6, Basic Box against Mega Lucario 0, Slowking against Rocket's Honchkrow 0.

## Against Rocket's Honchkrow (owner, 2026-12-23)

From a game the owner won on turn 11. Honchkrow's deck has 130 HP at most, so nothing needs Meganium's doubling. Hydrapple ex attacks
rather than Ogerpon ex (the same 2 Prizes, 330 HP), and Meganium is an attacker that gives up 1 Prize, not an enabler. `versusHonchkrow`
in the plan, 100 paired games each on seeds 21000 and 23000, look-ahead off.

| Change | Seed 21000 | Seed 23000 | Kept |
|---|---|---|---|
| 1. Hydrapple ex first on the board and in every search (Traverse Time: Applin, Dipplin, Forest), Meganium a secondary attacker ahead of Ogerpon ex | 47 → 48 (+1.0 ± 4.4) | not played alone | yes |
| 2. With 1: Ogerpon ex doesn't hide behind the first Applin or Dipplin (`keepsFirstLine`), and Rocket Feathers counts as a Knock Out on up to 300 HP when weighing who gives up fewer Prizes (`feathersReach`; any `weighsReply` deck, only this one) | 47 → 57 (+10.0 ± 5.2) | 50 → 56 (+6.0 ± 5.5) | yes |
| 3. With 2: Traverse Time completes Meganium when a piece of it is in hand and none of Hydrapple ex's (from the owner's turn 2, 100 playouts of the plan of 1: 61% against 51% for Hydrapple ex's line, ±6 to 7) | 57 → 56 (-1.0 ± 1.7) | no game changed | yes |
| 4. With 3: no hiding behind the first Chikorita or Bayleef either | 57 → 54 (-3.0 ± 3.0, 3 and 4 against 2) | 56 → 61 (+5.0 ± 2.6) | yes |
| With 3: Meganium a main attacker beside Hydrapple ex | 57 → 54 (-3.0 ± 4.1) | 56 → 50 (-6.0 ± 4.2) | no |
| The same, with Meganium's line first on the board and in searches | 57 → 51 (-6.0 ± 4.7) | 56 → 56 (0.0 ± 4.9) | no |

## Celebi finishes a combo (owner, 2026-12-23)

"For all decks that use Celebi, it should try to search to finish a combo of cards instead of one card at a time." `comboPicks`
(`src/ai/comboSearch.ts`, Traverse Time in every deck with a plan) works out what each evolution on the plan's board still misses to be in
play next turn, with the hand and Forest of Vitality counted, and takes a whole set the 3 picks can finish, in the board's order. Picks
left over, and searches that can't finish a line, go by the plan's search list as before. It replaces row 3 above.

In the 220 games below it finishes a line in 67 of 71 searches, and takes other cards than before in 22. Look-ahead off,
seed 25000: Mega Lucario 50 → 49 (-1.0 ± 1.7, 100 paired games), Mega
Excadrill 52 → 51 (-1.0 ± 1.0, 100). Rocket's Honchkrow, against row 4 above: 54 → 56 on seed 21000, none changed on seed 23000. Mega Venusaur against Mega Lucario: 20 games, none changed. No clear change; kept as the owner's rule.

## Misplay review (2026-12-25)

32 games on 49ae9e3, 8 each against Mega Lucario, Dragapult, Starmie Froslass and Mega Excadrill (seeds 240000 to 240007), all read.
The same games were played again after the fixes, and the first changed turn of each was read. Win rate not measured (11 of 32 before,
16 of 32 after, which says nothing at this size).

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Ripening Charge, or a Benched Teal Dance, took the Grass that would have given the Active its attack, and the turn was passed (6 turns) | `ripeningPick` puts an attack this turn ahead of the Bench, `grassToActive` attaches the hand's only Grass first (`ripening.ts`, `grassEngine` plans) | `hyd-ripening-readies-active`, `hyd-ripening-feeds-celebi`, `hyd-ripening-pays-retreat`, check `activeUnfed` | yes |
| Basics benched under Risky Ruins with Forest of Vitality in hand | `ruinsFirst` in the plan | `hyd-forest-before-basics`, check `ruinedBench` | yes |
| Ultra Ball paid with the Tera Orb that finds the same Ogerpon ex | Tera Orb first in the plan; `canFetch` now understands "a Tera Pokémon", every deck | `hyd-orb-before-ball`, check `paidForFree` | yes |
| Applin and Dipplin stayed in hand for five turns with four Bench places free | `starts` in `basicToBench` (bot.ts), every deck | `hyd-applin-with-dipplin` | yes |
| Night Stretcher took an Ogerpon ex that Lillie's Determination then shuffled away | `idleRecovery` (bot.ts) also for `grassEngine` plans | `hyd-stretcher-not-shuffled`, check `findShuffled` | yes |
| Ultra Ball paid with an Unfair Stamp that could be played, or kept Basics with a full Bench | `discardScore` (moves.ts), every deck | `hyd-stamp-not-paid`, `hyd-full-bench-basics-pay`, check `aceSpecPaid` | yes |
| Ultra Ball paid with Judge, the turn's only Supporter, with four Grass in hand | `onlyDraw` in the plan: 3 or more Grass | `hyd-judge-not-paid`, check `supporterPaid` | yes |
| Ultra Ball paid with Iris's Fighting Spirit and Meowth ex, and nothing was drawn (found on replaying) | Meowth ex isn't spare while its Supporter is to come (`discardScore`), every deck | `hyd-meowth-not-paid` | yes |
| Iris's Fighting Spirit discarded the Grass the turn's attachment could use | `costTakesEnergy` (bot.ts), every deck | `hyd-grass-before-iris` | yes |
| Bug Catching Set took a Dipplin with nothing to evolve over the Grass for the attachment | `searchScore` (bot.ts), `grassEngine` plans | `hyd-bug-set-two-grass` | yes |
| Ultra Ball paid with the only Hydrapple ex for the Dipplin it evolves from | `lastStage` in `canSpare` (moves.ts), every deck | `hyd-ball-not-with-hydrapple` | yes |
| Celebi fed with the only Grass before a Benched Teal Dance as well | neutral in playouts | none | no |

Suspects dropped: a third Ogerpon ex ahead of a Chikorita whose line is in hand ("Meganium's line first" measured neutral); Energy on a
Benched Tera Pokémon instead of the Active (attacks can't reach it there); an attack given up where the reply ends the game; Forest of
Vitality played on the first turn; Bug Catching Set before Lillie's Determination.

## Still open

- Ultra Ball discards the turn's only draw Supporter with fewer than 3 Grass in hand (check games 3 and 13, turns 6 and 10, seed 1000).
  Keeping it always, without Lillie's in hand, measured +0.2 ± 0.7 before. With 3 or more Grass it is kept now.
- Night Stretcher waits for a Pokémon with a dance to feed (check games 0, 10, 17 and 19), and under Budew's Itchy Pollen it is used for
  an Applin that can't be benched, because it couldn't be played later (Starmie Froslass seeds 240001 and 240002).
- Ultra Ball, played before Budew locks Items, paid a Grass and a Night Stretcher for a Bayleef with no use (Starmie Froslass seed
  240002, turn 5).
- Ultra Ball is held although an Ogerpon ex could take the Grass in hand, because its first pick can't be played this turn (Mega
  Excadrill seed 240004, turn 3). "Ultra Ball played more freely" was rejected in other decks.
- Alakazam Dudunsparce, Dragapult and Mega Lopunny. The losses are mostly Active Ogerpon ex Knocked Out one a turn before the
  Stage 2s are out.
- Against Dragapult, 6 to 8 of 40 games had no attack before the bot's 4th turn.
- The turn's Energy sometimes goes on before an evolution that changes who should have it (Mega Lucario game 18, turn 5).
