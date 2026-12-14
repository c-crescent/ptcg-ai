# Ways to improve the bot faster (brainstorm, 2026-12-14)

**Built (2026-12-14):** 1 (`src/ai/why.ts`, the `why` field of `.tune/*.trace.jsonl`, shown by the dumps and the digest), 3 (`src/ai/tune/misplays.ts`: 11 kinds), 5 (`src/ai/puzzles/`, `scripts/puzzle.mjs`) and 13 (`scripts/tune-digest.mjs`). The digest has no loss-cause sorting beyond how games ended (idea 4) and no oracle (idea 2): its turns to read come from the misplay counters.

What I looked at: the `tuning-method` and `exp-switches` skills, `scripts/`, `src/ai/` (bot.ts is 3.2k lines, plus 15 strategy files), the `.tune/` dumps and traces, and the `docs/ai/*` tuning logs.

## Where the time goes now

1. **Finding misplays.** An agent reads 20–40 games turn by turn. The dumps show the board and the moves but not why the bot made them, so every misplay has to be worked out backwards from the moves. This costs the most context per fix.
2. **Verifying.** A paired 300-game batch has about ±3 points of error. In `dragapult-tuning.md` about half the rows say "neutral" or "within noise", so many decisions are judgment calls the numbers can't settle.
3. **Fixes stay in one deck.** Fixes land in a deck's plan or in shared code, and a fix found in one deck (overkill counters, the attachment kept for a retreat, play the hand out before the Supporter) isn't checked against the others.
4. **Unused search code.** `rollout.ts` (determinized Monte Carlo) and `evalSearch.ts` (search to the end of the turn plus the learned eval) aren't imported by anything.

## Ideas, highest leverage first

### A. Find misplays mechanically, not by reading

1. **Record a reason for each decision in the trace.** At each decision, `bot.ts` records which rule or priority fired (`search: plan.priorities.search[2] "Drakloak for next turn"`, `attach: energyByRule Darkness→Munkidori`) and the next 2–3 options it turned down, with their scores. `dumpgames` prints a reason under each move. A misplay then reads as "wrong rule fired" or "right rule, wrong order", which you can see at a glance instead of deducing it. It's cheap: a module-level `note()` that is a no-op unless tracing is on, like `exp()`'s read recording.
2. **Blunder scan with the rollout oracle (offline only).** Bring back `rollout.ts` as an analysis tool, not as a way to play. For each decision of the losing side in lost games, roll out every legal alternative (paired determinizations, about 6–20 rollouts through the opponent's next turn or two) and score each turn by **regret** (best alternative minus the move played). The output is a short list: "game 7, turn 5: played Ultra Ball→Meowth ex, oracle prefers Boss's Orders→Dreepy (+0.9 prize-diff, 18/20 rollouts)". Agents then read only the top-regret turns. That is the same loop as the skill's step 1, maybe 5–10x cheaper per misplay found. Greedy rollouts are noisy and biased, so flag only large, consistent gaps and treat a flag as a lead to check, not a verdict.
3. **Misplay counters (a lint for plays).** Deterministic counts over 1000 games, with no win-rate noise. Examples: counters or damage on a Pokémon already Knocked Out, Energy attached to a Pokémon that is Knocked Out before it ever attacks, Energy paid to retreat and the same Pokémon back in Active next turn, ending a turn with an attack available and no reason, a Boss's Orders with no Knock Out and no stall, a Supporter that could have been played left in hand, a card searched and then discarded unused, a deck-out loss, a dead turn with a draw Supporter in the deck. The Dragapult overkill fix (11% of counters wasted) was found this way by hand. As a standing report per deck, every number should only go down, and a change that pushes one up is a regression you can see without 1000 games.
4. **Sort losses by cause automatically.** Generalize the hand-made "no-dive losses" analysis in `dragapult-tuning.md`. Label each loss: no attacker by turn N, attacker short of Energy, prize race lost on an even trade, a gust or Knock Out missed, deck-out, bricked opening (not a misplay). The distribution tells you where to read, and shows when a fix moved losses from one bucket to another.

### B. Measure with less noise and less CPU

5. **Position puzzles as regression tests.** Turn each confirmed misplay into a puzzle row: a replay line, the move index, the expected action (or the forbidden one). One `eachRow` test per deck runs them all in under a second. This is the per-deck test rows, made uniform and cheap to add (`replay.mjs --save-puzzle`). The puzzle set becomes the low-noise metric: "passes 47/50 puzzles" is exact, so a change can be judged on puzzles first and on win rate second. It also keeps the test count low.
6. **Sequential testing (SPRT, as in fishtest).** Replace fixed 300/1000-game batches with a sequential test that stops once the result is clearly better or clearly worse than ±X points. `screen.mjs` already stops early when a change is likely worse. Doing this in both directions and for every switch usually saves 40–60% of games on clear cases, and spends the saved games on close ones.
7. **Stop chasing differences under about 2 points.** Under 300-game paired error, a change worth 1–2 points can't be told apart from noise. Policy: correct, sound fixes (puzzle-verified) go in without a batch. Batches are for changes whose direction is uncertain. The skill already half-says this ("A correct play that measures flat stays in"); making it explicit cuts runs.
8. **More opponents per run, fewer games each.** Win rate against two fixed bots overfits to their weaknesses, and the opponents' bots are flawed too. A 4–6-opponent round robin at 150 games each gives a broader signal for the same CPU. The custom-AI round-robin baseline in recent commits points this way.

### C. Make the bot stronger in whole classes, not one misplay at a time

9. **A turn planner on top of the greedy rules.** Many logged fixes are about ordering within a turn: Crushing Hammer before the rest, play the hand out before Gladion's, keep the attachment for a retreat, Meowth ex after the Supporter. A small beam search over orderings of the turn's first few moves, where greedy finishes the turn and the eval scores the end position, would fix that whole class instead of one rule at a time. `evalSearch.ts` already does the one-move version. Keep the rules as the move generator and prior, with the search as a tiebreaker or veto, behind an `exp` switch.
10. **A better learned eval.** `evalModel.ts` has 7 raw features (prizes, HP, Energy, bench, hand, deck). Add features the rules already compute: attackers ready next turn, turns to Knock Out their Active (`koPlan`), prizes left by the fewest-attacks map (`prizeMap`), outs to the key piece, Supporter in hand. Retrain with `train-eval.mjs`. A good eval powers items 2, 4 and 9 together and gives a turning-point detector (the biggest eval swing in a game).
11. **Promote rules across decks.** For each deck-specific rule written as a general principle ("don't overkill", "keep a retreat attachment"), try it in `general.ts` behind a switch for every deck. "Generic bot: deck-only rules made general" did this once. A recurring pass would catch fixes that help decks that never got tuned.
12. **A cross-deck catalog of misplay patterns.** The per-deck docs are long (n-zoroark 405 lines, dragapult 195). One `docs/ai/misplay-patterns.md`, with each entry giving the pattern, a detector (from item 3), and the decks checked and fixed, turns each discovery into a checklist for the next deck.

### D. Agent workflow

13. **A one-command digest for a tuning session.** `tune-digest.mjs <label>`: the loss-cause table (4), the misplay counters compared with the last run (3), and the top-N regret turns (2), each with the board, the bot's reason (1) and the oracle's alternative. The agent starts from a 2–3k-token digest instead of raw dumps. This is what makes the other items pay off.
14. **Switch hygiene, automated.** The smoke run reports, for each switch, how many games it fired in and its age. Flag switches that never fire, or that are older than N days with no report. That stops wasted owner runs and switches left behind.
15. **Compare with human play.** The owner says the reference win rates come from real competition. If real game logs (pasted or exported) can be replayed, "how often the bot plays the human's move" is a low-noise metric that points straight at disagreements. Even 10 logs per deck give puzzle material for item 5.

## Suggested order

1 → 3 → 5 → 13 is the core and needs no search: reasons in the trace, misplay counters, the puzzle suite, and the digest. Then 2 (the oracle, reusing `rollout.ts`), 10 (the eval), and 9 (the turn planner) as the bigger step in bot strength. 6 and 7 are policy and tooling changes that can happen at any time. 6 touches owner-run scripts, so the owner should decide.
