# Basic Box vs Mega Rayquaza: tuning handoff (2026-12-08)

Goal set by the owner: Basic Box bot at 50% against the Mega Rayquaza bot, at most 300 games a test (later 500).
Reached **39.6%**, up from 34.6%. Strategy changes only; both decklists unchanged. Not committed.

## Where it stands

| Run (500 games, seeds 1000+, `tune-par.mjs`) | Win % | vs baseline (paired) |
|---|---|---|
| Baseline (commit fe56bf5) | 34.6 | |
| Now (plain code, no switches) | 39.6 | +5.0 ± 2.4, "better" (59 won→lost, 84 lost→won) |

Both runs are kept in `.tune/` as `r5-base` and `r5-plain` (git-ignored). To check again:

```bash
PAR_DECK="Basic Box" PAR_OPP="Mega Rayquaza" node scripts/tune-par.mjs 500 1000 8 <label>
```

```bash
node scripts/compare-par.mjs r5-base <label>
```

Other matchups were **not** re-measured. Everything new applies only while the opponent's deck has Mega Rayquaza ex
(`vsRayquaza`), and the `plan.ts` change plays the same with no nested plan (checked: 34.7% before and after on 300
games), so they should play as before. The bot-vs-bot tests pass. A run against Mega Lucario and Mega Excadrill would
confirm it.

## What changed in the code

- `src/ai/strategy/basicBox.ts`
  - `ray(opening)`: the plan against Mega Rayquaza before a Kangaskhan is down.
    - `swapWhenDamaged: []`: a damaged Kangaskhan keeps attacking instead of splitting the Energy with a fresh one.
    - Ultra Ball discards Iron Leaves ex, Clefairy, Lillie's Pearl, Wellspring Mask and Chien-Pao first. It keeps
      Unfair Stamp, Crispin, and Grass Energy while a Teal Mask is in play or in hand. Before, it threw away Grass,
      Crispin and Unfair Stamp and kept dead ex Pokemon.
    - Clefairy is on the board and always benchable. Teal Mask, Latias and Wellspring are benched wide once it's in
      play. With Lillie's Pearl it is a 1-Prize attacker; Full Moon Rondo hit 180–240 in logs.
    - `drawerDespiteThreat: true` (see below): Kangaskhan retreats in to Run Errand even under threat.
  - `rayMapped`: once a Kangaskhan is down (`kangDown`), Raging Bolt ex is the main attacker with Teal Mask feeding
    it, instead of the Clefairy plan written for Mega Lucario.
  - `kangOk`: against Mega Rayquaza, no Kangaskhan is put on the board, benched or recovered once they have 3 or
    fewer Prizes left (its 3 Prizes would end the game). Seen in logs: a late benched Kangaskhan, Boss's Orders, loss.
  - `basicBox` chains the plans: `kangDown` or `vsRayquaza` → `prizeMapped`; with `vsRayquaza` → `rayMapped`;
    while not `kangDown` → `ray(opening)`.
- `src/ai/plan.ts`: `planFor` follows a `later` plan's own `later` (it read one level before).
- `src/ai/strategy/types.ts`, `src/ai/moves.ts`: new `drawerDespiteThreat`. `drawerSlot` normally retreats into the
  `drawer` only when two hits like the opponent's best can't Knock it Out (`mayLinger`). Against Storm Emerald that is
  never true, so Kangaskhan almost never drew. Boss's Orders reaches it on the Bench anyway.

## Every step measured

300 games each up to the switch to 500; "Δ" is the paired difference against the step before it.

| Step | Win % | Δ | Kept |
|---|---|---|---|
| **300 games** (baseline 34.7) | | | |
| A wholly new plan: Raging Bolt ex main, one Kangaskhan, Lightning/Fighting reserved | 18.7 | -16.0 | no: Burst Roar spam, Raging Bolt Active and Knocked Out |
| No Kangaskhan once its Prizes would win them the game (`kangOk`) | 35.0 | +0.3 | yes, later (+1.2 on top of the rest) |
| Lightning and Fighting reserved for Raging Bolt ex (attach rules), from the start | 31.3 | -3.3 | no: Kangaskhan needs that Energy for tempo |
| Raging Bolt ex main once a Kangaskhan is down (`rayMapped`) | 35.0 | +0.3 | yes |
| Damaged Kangaskhan isn't swapped out | 35.7 | +1.0 | yes |
| Ultra Ball discard and keep order | 37.0 | +1.3 | yes |
| No Energy for Passimian, Clefairy, Wellspring (attackers trimmed) | 36.3 | -0.7 | no |
| Burst Roar never on a hand of 3+ | 33.3 | -3.7 | no |
| `rayMapped` also gets the discard order | 36.7 | -0.3 | no |
| One Kangaskhan in play at a time | 35.7 | -1.3 | no |
| Dig for Crispin early (`opening`, Last-Ditch Catch takes Crispin) | 36.3 | -0.7 | no |
| Judge first when their hand is 6+ | 36.3 | -0.7 | no |
| Unfair Stamp `prefer` | 37.0 | 0 | no (changed no game) |
| Burst Roar `prefer` early on a hand of 4 or fewer | 37.0 | 0 | no (changed no game) |
| **500 games** (baseline 34.6) | | | |
| All the kept steps above | 35.8 | +1.2 ± 1.5 | yes |
| Clefairy built and benched as an attacker | 37.2 | +1.4 ± 1.9 | yes |
| Burst Roar never on a hand of 5+ | 36.2 | -1.0 | no |
| Burst Roar never when retreating into Raging Bolt with a hand of 3+ | 36.4 | -0.8 | no |
| No `drawer` at all (Kangaskhan only comes up to attack) | 34.6 | -2.6 | no: the draws matter |
| Raging Bolt ex a main attacker beside Kangaskhan | 36.2 | +0.4 | no (4 games changed) |
| `drawerDespiteThreat` | 38.2 | +1.0 ± 0.9 | yes |
| Clefairy's bench rule removed (it kept Clefairy in hand) | 38.4 | +0.2 | yes |
| `kangOk` on top | 39.6 | +1.2 ± 0.9 | yes |
| Burst Roar doesn't make Raging Bolt "ready" (new `utilityAttacks`, removed) | 39.6 | 0 | no (10 games changed) |
| Crispin `prefer` over Cyrano with Kangaskhan or Raging Bolt in play | 40.2 | +0.6 | no (5 games changed) |
| Talonflame ex built all game | 39.6 | 0 | no (57 won→lost, 57 lost→won) |
| Boss's Orders for a likelier Rapid-Fire Combo Knock Out (coin-flip odds, new `flipGust.ts`, removed) | 39.8 | +0.2 | no (3 games changed) |

## What the games show

- **The matchup is a tempo race.** Mega Rayquaza has 5–7 Energy by turn 3, and Storm Emerald (50 per Fire and
  Lightning in play) one-shots everything we have. A Kangaskhan is 3 of their 6 Prizes. Win rate by our first
  damaging attack (baseline, 300 games): our turn 1 (going second) 88%, turn 2 about 48%, turn 3 about 30%, turn 4
  8%, never 0%.
- **About 1 game in 5 is a 0-Prize loss**, and in about half of those we never attack in 4–5 turns: bricked openings
  (no Kangaskhan by turn 1, no Crispin, a lone Meowth ex or Teal Mask Active).
- **Crispin in the opening hand:** 46% wins and an attack by turn 2 in 64% of games, against 29% and 32% without.
  Digging for it with Meowth ex didn't help (above).
- **Bellowing Thunder is the best win signal:** used 1.03 times per win against 0.29 per loss. Knocking out Mega
  Rayquaza ex takes 4 Basic Energy to discard, 5 for a Kangaskhan.
- **Rapid-Fire Combo doesn't Knock Out half the time.** About 47% of its hits leave the target alive, and their
  Talonflame ex (no retreat cost) and Mega Rayquaza ex (`swapWhenDamaged`) step back.
- **Burst Roar looks bad in logs but every limit on it lost games.** The bot often retreats into Raging Bolt ex and
  Burst Roars a 7–11 card hand away. The retreat comes from `wantedSwap`: an Active about to be Knocked Out "must
  leave", and Raging Bolt survives a hit. The real mistake in those turns was usually an earlier one (Cyrano over
  Crispin, Energy on the wrong Pokemon).

## Ideas not tried, or worth another look

- **Bot logic, not plan data, decides most of this matchup:** most plan changes touched only about 10% of games.
  The bigger levers are in shared code, so a change there needs checking on every deck:
  - The Knock Out search counts coin-flip attacks at their sure damage (`estimateAttackDamage`). `flipGust` added
    the odds for a gust, but Boss's Orders was rarely in hand with the Supporter still free. Weighing Boss's Orders
    against Crispin when choosing the turn's Supporter might.
  - `wantedSwap` brings up a Pokemon that survives a hit even when all it can do is Burst Roar.
  - `hasEnergyToAttack` counts any payable attack (Burst Roar for 1 Energy) as ready.
- **Ultra Ball still discards Clefairy first** while the plan benches it (the discard preference is read before
  board wants in `discardScore`). Tested and dropped: taking Clefairy off the discard list (switch `rayKeepClefairy`,
  300 games) changed no move in any game. Clefairy is usually benched before Ultra Ball is played, and a second copy
  goes as a spare either way.
- **Opening quality:** the 0-Prize losses are mostly openings without Kangaskhan or Crispin. Mulligan-level choices
  (which Basic starts, what Ultra Ball takes on turn 1) weren't looked at.
- 50% may be out of reach with the current lists. Mega Rayquaza's win rate against the other bots wasn't measured,
  which would show how strong it is in general.

## Tools used

- `.tune/<label>.jsonl` per-game records: `atk`, `oatk`, `hit`, `lost`, `how`, `hand` (turns 1–3) and `board` were
  enough to split wins from losses. `compare-par.mjs` for every verdict.
- To read whole games: a throwaway `src/ai/tune/*.test.ts` calling `playGame('Basic Box', 'Mega Rayquaza', i)` from
  `harness.ts` and printing `state.log` (the same games as `tune-par.mjs` with the same index and seed 1000). It was
  deleted; it is a dozen lines to write again.
