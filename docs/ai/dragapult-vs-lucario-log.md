# Dragapult vs Mega Lucario: push to 60% (progress log)

Goal (the user, 2026-12-02): get Dragapult to a 60% win rate against Mega Lucario in bot-vs-bot play. Lucario's
bot is left as it is; only Dragapult's play changes. The user's guidance during the run: experiment freely and
let large samples decide (earlier rules can be rewritten if the numbers say so), think long-term (Dragapult
excels at long games), and look at subversive plays and hand disruption against aggressive decks.

## Results

| Bot | Dev seeds (100000+, 4000 games: tuned on) | Held-out (300000+, 4000) | Fresh (700000+, 8000) |
|---|---|---|---|
| Starting bot (b3243e7) | 51.1 | 52.0 | |
| A1 | 58.1 | 58.7 | |
| A2 | 60.2 | 60.5 | 58.5 |
| A3 | 61.5 | 60.6 (62.3 first / 59.0 second) | 59.0 (61.3 / 56.7) |
| **A4 (committed)** | **62.3** | **61.5** (63.5 / 59.6) | **59.6** (61.9 / 57.3) |

- Against the starting bot on the held-out seeds: +9.6 ± 0.8 (paired, same 4000 games).
- The dev seeds overstate the gains, because the variants were picked on them.
- On the 12000 games not used for tuning (held-out and fresh), A4 wins about **60.2%** (± 0.45): the 60%
  goal, just. Held-out and fresh differ by 1.9 points, about two standard errors, so seed sets alone move the
  number by a point or so. A4's last change was confirmed on the fresh seeds, which makes them slightly
  optimistic for it. The held-out seeds were never used to pick a change.
- What made the difference, largest first:
  - Dreepy and Drakloak no longer step up to attack (+3.6). The bot used to retreat into them for Bite or
    Dragon Headbutt, and Mega Lucario ex Knocked the line Out one by one.
  - A set of small fixes to who is Active and where Energy goes (+1.5 together):
    - Munkidori is a secondary attacker (Mind Bend hits Fighting Weakness).
    - An unready Dragapult ex may soak a hit.
    - The line is promoted last.
    - No Energy goes onto an Active that falls next turn.
    - A Benched Dreepy evolves first.
  - Munkidori is preferred as the opening Active (+0.5 on top).
  - No Ultra Ball for Fezandipiti ex (part of +1.4 with the batch 4 work).
  - Bench-out protection: with an empty Bench and no Basic in hand, whatever may find a Basic comes first (+0.6).
  - Budew's early lead is skipped when Munkidori is in front (+0.6).
  - The 2-Prize Pokemon ex are promoted last (+0.4).
  - An Active Drakloak evolves to survive a Knock Out (+0.7).
  - Judge is used as a draw into a small hand, and a 2-Prize Pokemon ex is never benched when it would give up
    the opponent's last Prizes (about +0.4 on new seeds).
  - No Boss's Orders only to deny Energy, the guide's rule (+0.6 fresh, +0.9 held-out). The Supporter turn is
    worth more as a draw or a Prize. This changes Dragapult's play against every deck, but only Mega Lucario was
    measured.
- What did not matter, or hurt:
  - Hand disruption: Unfair Stamp and Judge are single copies, and no timing rule for them moved the total by
    more than 0.2. Judge as a draw did help.
  - Holding Risky Ruins back for Gravity Mountain: -3.
  - Boss's Orders for a single Prize: -3.
  - A longer Budew lock: -1 to -2.
- Crushing Hammer is the deck's strongest disruption: never playing it costs 8.4 points.
- About 16% of games are still lost without taking a Prize: Energy or Drakloak never found, or a lone Basic going
  first. Most of these can't be helped by play decisions with this list.

## Method

- `node scripts/tune-par.mjs <n> <seed> 4 <label>` plays n games in 4 processes (same seating and seeds as
  `harness.playGame`: half going first, seats alternating) and writes each game to `.tune/<label>.jsonl`.
- `node scripts/tune-compare.mjs <base> <variant>` compares two runs over the same seeds game by game. The games
  are deterministic, so only games in which a changed decision came up can differ, and the paired difference
  (games flipped to a win minus games flipped to a loss) has a much smaller standard error than two separate win
  rates.
- Experiments are switched on with `EXP=name1,name2` (`src/ai/exp.ts`), so the committed behaviour doesn't
  change until a variant is adopted.
- Dev seeds: 100000+, 4000 games per experiment (about 3.5 minutes). The final check is on held-out seeds
  (300000+), never used for tuning.

## Log

| Step | Win % (n=4000, dev seeds) | Paired diff vs base | Kept |
|---|---|---|---|
| Baseline (main as merged, b3243e7) | 51.1 ± 0.8 (54.5 first / 47.8 second) | | |
| **Batch 1: hand disruption** (the user's hint) | | | |
| `stamp-any`: Unfair Stamp whenever playable, ahead of other Trainers | 50.8 | -0.3 ± 0.2 | no |
| `stamp-big`: Unfair Stamp only into an opposing hand of 5+ | 49.9 | -1.2 ± 0.4 | no |
| `stamp-late`: Unfair Stamp preferred from turn 4 | 51.2 | +0.1 ± 0.1 | no (neutral) |
| `judge-keep`: Judge no longer the first card discarded | 50.9 | -0.2 ± 0.2 | no |
| `judge-big`: Judge preferred into an opposing hand of 6+ | 51.2 | +0.1 ± 0.4 | no (neutral) |
| `judge-big5`: ... with our hand at 5 or fewer | 51.0 | -0.1 ± 0.3 | no |
| **Batch 2: 2-Prize liabilities, the Budew lock, counters** | | | |
| `no-meowth`: Meowth ex never benched (no Ultra Ball for it on turns 1-2) | 49.0 | -2.1 ± 0.6 | no: its Lillie's is worth the 2 Prizes it gives up |
| `no-fez`: Fezandipiti ex never benched | 49.6 | -1.4 ± 0.5 | no |
| `budew1`: only one Budew in play | 51.0 | -0.1 ± 0.3 | no (neutral) |
| `lead3`: Budew's early lead (retreat into it for Itchy Pollen) up to turn 3 | 50.7 | -0.4 ± 0.3 | no |
| `lead4`: ... up to turn 4 | 49.1 | -2.0 ± 0.4 | no |
| `swap-drag`: a damaged Dragapult ex steps back for a healthy one (`swapWhenDamaged`) | 51.1 | 0.0 ± 0.1 | no (26 games changed) |
| `ctr-riolu2`: Phantom Dive values Riolu 2 Prizes more (was 1) | 51.1 | 0.0 ± 0.1 | no (6 games changed) |
| `ctr-engine`: ... Lunatone and Solrock 1 more (their draw engine) | 50.6 | -0.5 ± 0.2 | no |
| **Batch 3: keep the Dreepy line out of the Active Spot** | | | |
| `protect-line`: promotion puts Dreepy and Drakloak (unless it becomes Dragapult ex and dives) and Meowth ex / Fezandipiti ex last | 50.4 | -0.7 ± 0.4 | no |
| **`no-sec`: Dreepy and Drakloak are no longer secondary attackers** (only Fezandipiti ex): the bot stops retreating into a Dreepy or Drakloak that has the Energy for Bite, Petty Grudge or Dragon Headbutt | **54.7** | **+3.6 ± 0.5** | **yes** |
| `no-sec2`: no secondary attackers at all | 55.0 | +3.9 ± 0.5 (+0.3 ± 0.3 over `no-sec`) | yes (same thing, simpler) |
| **Batch 4: on top of `no-sec` (54.7)** | | | |
| `drag-tank`: an unready Dragapult ex out of Knock Out range may be promoted to soak a hit | 54.9 | +0.2 ± 0.1 | marginal (20 games changed) |
| `attach-safe`: no Energy onto an Active that is Knocked Out next turn unless it completes the attack | 54.6 | -0.1 ± 0.3 | no |
| `fez-safe`: don't bench Fezandipiti ex when Lucario's Active Knocks it Out | 54.0 | -0.7 ± 0.4 | no |
| `fez-safe` + `no-fez-ub` (no Ultra Ball for Fezandipiti ex) | 55.3 | +0.6 ± 0.5 | see `no-fez-ub` |
| `meowth-safe`: the same for Meowth ex | 55.0 | +0.3 ± 0.3 | no (noise) |
| `flee-2p`: a 2-Prize non-attacker in front under threat retreats to a 1-Prize Pokemon | 54.7 | 0.0 ± 0.1 | no (5 games changed) |
| `crispin-early`: Crispin preferred on turns 1-2 with the line in play | 54.2 | -0.5 ± 0.4 | no |
| `crispin-any`: Crispin always preferred | 53.3 | -1.4 ± 0.5 | no |
| **Batch 5: on top of `no-sec` (54.7)** | | | |
| `recon-drag`: Recon Directive takes the first Dragapult ex over a Supporter even when it can't attack this turn | 54.7 | 0.0 ± 0.1 | no |
| `lead-free`: Budew's early lead only with a free retreat | 53.4 | -1.3 ± 0.6 | no |
| `nolead`: no early Budew lead at all | 53.5 | -1.2 ± 0.6 | no: the turn-1/2 Item lock is worth about a point |
| `protect-line`: the line and the 2-Prize non-attackers promoted last | 54.6 | -0.1 ± 0.4 | no |
| `lock-any`: Budew's lead all game while no Dragapult ex can dive | 52.8 | -1.9 ± 0.4 | no |
| **New base: `no-sec2` + `no-fez-ub`** | **56.1** | | |
| **Batch 6: on top of it** | | | |
| `ruins-counter`: Risky Ruins only to replace a Stadium in play (Gravity Mountain) | 52.7 | -3.5 ± 0.7 | no |
| `ruins-keep1`: one Risky Ruins kept for Gravity Mountain | 53.3 | -2.9 ± 0.6 | no: Ruins early is worth a lot (its 2 counters let Phantom Dive's 6 Knock Out an 80-HP Basic) |
| `board2`: board Dragapult ex x2 + Munkidori (no third Drakloak) | 54.7 | -1.5 ± 0.7 | no |
| `munk-early`: Munkidori ahead of the third Drakloak on the board | 56.5 | +0.4 ± 0.3 | marginal |
| `no-evolve-hold`: the last Drakloak evolves even when it can't dive that turn | 55.7 | -0.5 ± 0.5 | no |
| `meowth-safe` | 56.0 | -0.1 ± 0.3 | no |
| **Batch 7** | | | |
| `retreat-pay`: a retreat discards the Energy whose loss costs least (Darkness kept on Munkidori, the Phantom Dive types kept on the line) | 56.2 | +0.1 ± 0.0 | no (3 games changed) |
| `drag-tank`: an unready Dragapult ex out of Knock Out range may be promoted to soak a hit | 56.4 | +0.3 ± 0.1 | small, consistent (+0.2 on `no-sec` too) |
| **Batch 8: misplays seen in games with no Dragapult ex** (read games 0, 2, 8, 9, 21) | | | |
| `attach-skip`: no Energy onto an Active Knocked Out next turn unless it brings Phantom Dive this turn | 56.2 | +0.1 ± 0.3 | no |
| `evo-bench`: Drakloak evolves a Benched Dreepy before an Active one that is Knocked Out next turn | 56.0 | -0.2 ± 0.2 | no |
| `line-last`: Dreepy and Drakloak promoted last (unless it dives this turn) | 56.6 | +0.4 ± 0.4 | maybe |
| the three together | 56.9 | +0.7 ± 0.5 | maybe |
| **Batch 9** | | | |
| `swap-better`: a late-game liability in front (Budew) retreats only into something better off there, not a Dreepy, Drakloak or a Pokemon whose Knock Out costs the game as well | 55.3 | -0.8 ± 0.3 | no (surprisingly) |
| `swap-better` + the three of batch 8 | 55.5 | -0.7 ± 0.6 | no |
| **Batch 10** | | | |
| `sec-munk`: Munkidori a secondary attacker (Mind Bend is Psychic: 120 and Confusion on the Psychic-weak Riolu, Makuhita, Hariyama and Mega Lucario ex; Munkidori resists Fighting, so Aura Jab does 100 to its 110 HP) | 56.4 | +0.2 ± 0.3 | small (101 games changed: Munkidori is rarely in place) |
| `sec-munk` + `munk-early` | 56.7 | +0.6 ± 0.4 | maybe |
| `boss-riolu`: Boss's Orders for a single Prize off a Riolu (it would become a 3-Prize Mega Lucario ex) | 53.1 | -3.0 ± 0.5 | no: the Supporter is worth more as a draw |
| `recon-ruins`: Recon Directive takes Risky Ruins while it isn't in play or in hand | 56.4 | +0.2 ± 0.2 | small |
| **`hammer-off`: Crushing Hammer never played** | **47.8** | **-8.4 ± 0.8** | Energy denial is worth 8 points in this matchup (2.35 Hammers a game) |
| `hammer-stop`: Crushing Hammer only when a heads stops an attack | 56.2 | +0.1 ± 0.2 | no (almost always true) |
| `ruins-prefer`: Risky Ruins ahead of the other Trainers | 56.0 | -0.2 ± 0.3 | no (it hits our own Poffin Basics too) |
| `ruins-nodiscard`: a second Risky Ruins never discarded | 56.1 | 0.0 | no change |
| **Batch 11: the small winners together** (C = `munk-early`, `sec-munk`, `drag-tank`, `line-last`, `attach-skip`, `evo-bench`) | | | |
| C | 57.6 | +1.5 ± 0.6 | yes |
| C with `munk-first` (Munkidori first on the board) instead of `munk-early` | 57.2 | +1.0 ± 0.7 | no |
| C + `munk-lead`: Munkidori preferred as the opening Active (ahead of Budew) | 58.1 | +1.9 ± 0.7 | yes |
| **Batch 12: more from Crushing Hammer** | | | |
| `recon-hammer`: Recon Directive takes Crushing Hammer ahead of a wanted Supporter and the board | 56.0 | -0.2 ± 0.3 | no |
| `recon-hammer2`: ... behind the board pieces, ahead of other Trainers | 56.3 | +0.1 ± 0.2 | no |
| `hammer-active`: a heads takes an Energy from the Active first | 55.5 | -0.6 ± 0.1 | no |
| **Adopted as the default (A1): `no-sec2`, `no-fez-ub`, C, `munk-lead`** | **58.1 ± 0.8** (60.5 first / 55.7 second) | **+7.0 ± 0.8 vs the starting baseline** | the rejected switches were removed from the code |
| **Batch 13: on top of A1 (58.1)** | | | |
| `wall-survive`: a Pokemon outside the line that survives the opponent's next attack (Munkidori) promoted ahead of one that falls | 58.1 | 0.0 ± 0.2 | no |
| `munk2`: two Munkidori on the board | 57.0 | -1.1 ± 0.6 | no |
| `recon-ruins` | 58.2 | +0.1 ± 0.3 | no |
| `munk-main`: Munkidori a main attacker alongside Dragapult ex | 56.6 | -1.4 ± 0.5 | no |
| `sec-fez`: Fezandipiti ex a secondary attacker too (Cruel Arrow) | 57.7 | -0.3 ± 0.2 | no |
| **Held-out check of A1** (seeds 300000+, 4000 games, never used for tuning) | **58.7 ± 0.8** (60.8 first / 56.7 second) | **+6.7 ± 0.8 vs the starting bot on the same seeds (52.0)** | the gain holds |
| **Batch 14: on top of A1** | | | |
| `lead-munk`: no early Budew lead while Munkidori is in front (it survives Fighting attacks and attacks back) | 58.7 | +0.6 ± 0.4 | yes |
| `meowth-t1`: Ultra Ball for Meowth ex on turn 1 only | 57.8 | -0.3 ± 0.3 | no |
| `ex-last`: Meowth ex and Fezandipiti ex promoted last | 58.5 | +0.4 ± 0.2 | yes |
| **Batch 15: on top of A1** | | | |
| `lead-wall`: no early Budew lead while the Active survives the opponent's next attack | 57.7 | -0.3 ± 0.5 | no |
| `lead-munk` + `ex-last` | 59.1 | +1.0 ± 0.4 | yes (the two add up) |
| `lead-wall` + `ex-last` | 58.1 | 0.0 ± 0.5 | no |
| **Batch 16: on top of A1** (read games: early losses by Bench-out, 129 of 4000 games by turn 4) | | | |
| `lone`: with an empty Bench and no Basic in hand, whatever may find a Basic is played first (Ultra Ball pays any discard, Judge and Lillie's dig), and any Basic is benched rather than lose to one Knock Out (Fezandipiti ex included) | 58.6 | +0.6 ± 0.3 | yes (Bench-out losses 240 → 168) |
| `stamp-gust`: Unfair Stamp preferred late with Meowth ex or Fezandipiti ex in play (to shuffle their Boss's Orders away) | 58.1 | 0.0 | no (no game changed: Stamp is already played whenever it can be) |
| `judge-big`: Judge preferred into a hand of 6+ with ours at 5 or fewer, once set up | 58.1 | +0.1 ± 0.0 | no (2 games changed) |
| `stamp-ko`: Unfair Stamp preferred into a hand of 4+ | 57.9 | -0.2 ± 0.2 | no |
| `judge-gust`: Judge preferred late with Meowth ex or Fezandipiti ex in play | 58.1 | 0.0 | no (3 games changed) |
| **Batch 17: on top of A1** (read games: losses with no Prize taken, 17% of games) | | | |
| `evo-survive`: an Active Drakloak that falls next turn evolves into Dragapult ex when Dragapult ex would survive the hit, even if it can't Phantom Dive yet (read game 100134: the last Drakloak, alone in play, held Dragapult ex in hand and lost the game to Bench-out) | 58.8 | +0.7 ± 0.2 | yes (flips +42 -13) |
| `line-search`: Dreepy and Drakloak searched first all game, not only on turns 1-2 | 58.2 | +0.1 ± 0.2 | no |
| **`lone` + `lead-munk` + `ex-last` + `evo-survive`** | **60.2** | **+2.1 ± 0.6** | candidate A2: held-out check next |
| **Held-out check of A2** (seeds 300000+, 4000 games) | **60.5 ± 0.8** (62.3 first / 58.8 second) | **+1.8 ± 0.6 vs A1 on the same seeds (58.7); +8.5 ± 0.8 vs the starting bot (52.0)** | **adopted as the default (A2)**; the rejected switches of batches 13-17 were removed from the code |
| **Batch 18: on top of the A2 candidate (60.2)** | | | |
| `keep-drak`: no Lillie's Determination or Judge while the hand holds the Drakloak for a Dreepy in play and no Drakloak is in play (read game 100017: two Drakloak shuffled away on turn 2) | 59.6 | -0.6 ± 0.3 | no: the 6-8 card draw is worth more |
| `lone-ns` + `rad-safe`: a stranded Active also takes a Basic back with Night Stretcher; Dudunsparce's Run Away Draw (which shuffles Dudunsparce into the deck) never used by the Active with an empty Bench (read game 101023: that lost the game on the spot) | 60.3 | 0.0 ± 0.1 | `rad-safe` kept as a correctness fix (25 games changed) |
| `fez-race`: a Pokemon worth the opponent's last Prizes (Fezandipiti ex at 2 left) is never benched for its draw (read game 100038: benched at 3-2, gusted for the game) | 60.5 | +0.2 ± 0.1 | candidate (29 games changed) |
| `own-first` + `judge-draw`: Judge as a draw when the hand is down to 3 cards and holds no Lillie's (the deck's own rule ahead of the general "only into a hand of 6+") | 60.5 | +0.3 ± 0.2 | candidate |
| **A2 as committed** (switches folded into the code), dev seeds | 60.2 | 0.0 (all 4000 games identical to the switch run) | the refactor is exact |
| **Batch 19: on top of A2** (read games: Dragapult ex in play without Fire and Psychic at the end of its third turn, 17% of games) | | | |
| `swap-pay`: the turn's attachment never pays a retreat into a Dragapult ex that can't Phantom Dive this turn (read game 100056: Fire put on Munkidori and discarded to bring up Dragapult ex for Jet Headbutt; Lillie's then drew the Psychic) | 60.4 | +0.1 ± 0.1 | no (13 games changed) |
| `swap-key`: no retreat at all into a Dragapult ex that can't Phantom Dive this turn | 59.4 | -0.8 ± 0.4 | no: Dragapult ex in front, soaking a hit and using Jet Headbutt, is worth it |
| **Batch 20: on top of A2 (60.2)** | | | |
| `fez-race` + `own-first` + `judge-draw` + `rad-safe` | 60.8 | +0.6 ± 0.2 | candidate A3 |
| ... with Judge as a draw at a hand of 4 or fewer (`judge-draw4`) | 61.0 | +0.8 ± 0.3 | candidate A3 |
| `lead-dark`: Budew's early lead only when its retreat is paid without a Fire or Psychic (read game 100026) | 59.3 | -0.9 ± 0.4 | no: the turn-1/2 Item lock is worth a Phantom Dive Energy |
| **Batch 21: on top of A2** | | | |
| `eab1` / `eab3`: an Energy searched for the turn's attachment behind 1 or 3 board pieces (2 now) | 60.2 / 60.2 | 0.0 / 0.0 | no (5 games changed) |
| `lead1`: Budew's early lead on turn 1 only (2 now) | 59.9 | -0.4 ± 0.4 | no |
| **Batch 22: Judge as a draw, by hand size** (with `fez-race`, `own-first`, `rad-safe`; on top of A2) | | | |
| ... at a hand of 5 or fewer (`judge-draw5`) | **61.5** | **+1.2 ± 0.3** | **yes: candidate A3** |
| ... at any hand size (still without Lillie's in hand) | 61.0 | +0.8 ± 0.4 | no |
| ... at 4 or fewer, and Judge no longer among the first cards discarded (`judge-keep2`) | 61.1 | +0.9 ± 0.4 | no (same as without it) |
| **A3 as committed** (`fez-race` as the plan's `guardLastPrizes`, `own-first` for every deck with its own Trainer rules, which only Dragapult has; `rad-safe`; Judge's rule at a hand of 5), dev seeds | 61.5 ± 0.8 (64.5 first / 58.4 second) | +1.2 ± 0.3 vs A2; all 4000 games identical to the switch run | |
| **Held-out check of A3** (seeds 300000+, 4000 games) | **60.6 ± 0.8** (62.3 first / 59.0 second) | **+0.1 ± 0.3 vs A2 (60.5)**; +8.6 ± 0.8 vs the starting bot (52.0) | the dev gain does not hold: Judge's hand size was picked out of four variants on the dev seeds, so part of the +1.2 is selection |
| **Fresh check, A3 vs A2** (seeds 700000+, 8000 games each) | A3 **59.0 ± 0.5** (61.3 first / 56.7 second); A2 58.5 ± 0.6 | **+0.5 ± 0.2** (flips +205 -169) | **A3 adopted**: about +0.4 over A2 on the 12000 games not used for tuning. Its true win rate is about 59.5% (60.6 held-out, 59.0 fresh), short of a safe 60 |
| **Batch 23: on top of A3 (61.5)** | | | |
| `guard3`: a 2-Prize Pokemon ex isn't benched for its Ability one Prize earlier (opponent at 3 Prizes left) | 61.5 | +0.1 ± 0.1 | no (21 games changed) |
| **`stall-off`: no Boss's Orders for Energy denial** (the plan's `gustToStall`: gusting up a Benched Pokemon that can't pay its retreat while the opponent's Active can attack) | **62.3** | **+0.8 ± 0.2** (flips +42 -9) | candidate |
| `search-first`: while setting up, the searches come before Lillie's Determination | 61.0 | -0.5 ± 0.6 | no |
| `ns-line`: Night Stretcher also takes back Dreepy, Drakloak or Dragapult ex with one line or none left in play | 61.3 | -0.1 ± 0.1 | no |
| **Fresh check of `stall-off`** (seeds 700000+, 8000 games) | **59.6 ± 0.5** (61.9 first / 57.3 second) | **+0.6 ± 0.1 vs A3** (flips +76 -25) | **adopted as A4**: `gustToStall` is off for Dragapult (it changes Dragapult's play against every deck; only Mega Lucario was measured) |
| **Held-out check of A4** (seeds 300000+, 4000 games, the committed code) | **61.5 ± 0.8** (63.5 first / 59.6 second) | **+0.9 ± 0.2 vs A3 (60.6)** (flips +47 -10); +9.6 ± 0.8 vs the starting bot (52.0) | the gain holds; A4 is final for this session |
| **Batch 24: the user's ideas, on top of A4** (2000 games, dev seeds; A4 62.0 on the same games) | | | |
| `drak4`: a fourth Drakloak line on the board, after Munkidori | 60.6 | -1.3 ± 0.9 | no |
| `drak4-first`: the third and fourth lines ahead of Munkidori | 60.3 | -1.6 ± 1.0 | no: more Bench Basics are more 1-Prize targets, and Munkidori comes later |
| `ctr-ahead`: with no Knock Out this turn, Phantom Dive's counters go where they and next turn's (6, and Munkidori's 3) Knock Out the most Prizes | 61.9 | -0.1 ± 0.2 | no (21 games changed: the placement already does nearly this) |
| `ctr-hit`: ... and with Boss's Orders in hand, one target may take next turn's attack | 60.3 | **-1.6 ± 0.4** (flips +12 -45) | no: the counters wait on a target that is never gusted |
| `ctr-defer`: ... and a Knock Out now is given up when spreading for next turn takes more Prizes over both turns | 62.0 | +0.1 ± 0.3 | no (28 games changed) |

## The user's ideas at wrap-up, and what the runs already say

| Idea | Measured so far (Mega Lucario, dev seeds) | Next test |
|---|---|---|
| Munkidori as a stop-gap attacker | As a secondary attacker it is in A3 (`sec-munk`, part of the +1.5 of batch 11). As a main attacker beside Dragapult ex: -1.4. Two Munkidori: -1.1. | Mind Bend only while no Dragapult ex can Phantom Dive next turn either |
| 4 Drakloak on the Bench | Batch 24: -1.3 after Munkidori, -1.6 ahead of it. (Without the third Drakloak: -1.5.) Three lines and Munkidori is the right size. | |
| Aggressive Risky Ruins | Already played whenever it can be. Ahead of the other Trainers: -0.2 (it also hits our own Poffin Basics). Held back for Gravity Mountain: -2.9 / -3.5. Risky Ruins on early is worth about 3 points. | Recon Directive takes Risky Ruins while no Stadium is in play (`recon-ruins` was +0.2 / +0.1) |
| Phantom Dive counters spread for later HP thresholds | Batch 24: planning this turn's and next turn's counters together, 0 (21 games changed); with a gust to come, -1.6; giving up a Knock Out now for more next turn, +0.1. The current placement (cheapest Prize first, until Munkidori's 3 can finish it) stays. | |

Protocol for any of these: screen on the dev seeds, then confirm on the fresh seeds (700000+, 8000 games),
because a dev-only gain shrank once (A3: +1.2 on dev, +0.1 and +0.5 on new seeds).

## Analysis notes

- Funnel under `no-sec` (1000 games; games with no Phantom Dive yet, at the end of Dragapult's turn): turn 2:
  21% Dreepy only and no Drakloak in hand, 36% Drakloak and no Dragapult ex in hand; turn 3: 22% Drakloak and
  no Dragapult ex in hand, 17% Dragapult ex in play without Fire and Psychic, 13% Drakloak with Dragapult ex in
  hand, 11% still Dreepy only. Read games: Budew's early lead pays its retreat with the Fire or Psychic Crispin
  just attached; Recon Directive bottoms a Dragapult ex for a Supporter when it can't attack that turn.

- Single copies (Unfair Stamp, Judge) change only 1-6% of games, so a rule for them can move the total by a
  point at most. The levers big enough for +9 are decisions taken in most games: who is Active, where the
  Energy goes, searches, Phantom Dive's counters.
- Where our Pokemon are Knocked Out (4000 games): Budew in front 0.67 a game, Dragapult ex in front 0.47,
  Drakloak in front 0.46, Dreepy in front 0.44, Meowth ex on the Bench (gusted) 0.24, Fezandipiti ex on the
  Bench (gusted) 0.24. In losses Drakloak (0.76) and Dreepy (0.70) in front lead.
- No Dragapult ex ever in play: 17% of games, 0.3% won; in those, Dreepy is Knocked Out in front 1.28 times a
  game and Drakloak 1.04. Read game 100021: the bot retreats Budew into a Dreepy with an Energy to use Petty
  Grudge (10) or Bite (40), because Dreepy and Drakloak are listed as secondary attackers, and Mega Lucario ex
  Knocks it Out every turn; no Dreepy lives to evolve.
- When Lucario's first Mega Lucario ex comes: never 83% won; game turn 3-5 (its second turn) 40-48%; turn 6+
  57-68%.
- Game length: Dragapult wins 43% of games over by turn 10, 52-55% at 10-14, 57-60% beyond: it is the
  stronger deck in a long game, as the user said.

Baseline, 2000 games (seed 100000):
- No Phantom Dive in the whole game: 22% of games, 1.4% of them won. First Phantom Dive on Dragapult's own turn
  3: 81% won (29% of games); turn 4: 62%; turn 5: 54%; later: 35-52%.
- Prizes Lucario takes per game: Budew 0.68 Knock Outs, Drakloak 0.50, Dragapult ex 0.48, Dreepy 0.46,
  Fezandipiti ex 0.27, Meowth ex 0.27, Munkidori 0.20, Dunsparce 0.11.
- What Dragapult Knocks Out per game: Riolu 0.80, Solrock 0.61, Makuhita 0.55, Mega Lucario ex 0.46,
  Lunatone 0.29, Meowth ex 0.15, Shaymin 0.08. No Mega Lucario ex Knocked Out: 56% of games, 30% won.
