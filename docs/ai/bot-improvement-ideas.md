# Ways to improve the bot faster (open ideas)

From a brainstorm on 2026-12-14, revised 2026-12-18 and 2026-12-22. The numbers are the original ones. Built or settled
ideas were cut down to what is still worth knowing; their full text is in git history.

## Open, in suggested order

- **10. A better learned eval.** Now a logistic regression with 14 features (below). Try more games (10k games is a few
  minutes), features for which deck or matchup is played, outs to the key piece (needs a per-deck key piece), and a small
  tree model or 2-layer net, judged by held-out log-loss as now.
  Done in another form for Dragapult and Alakazam Dudunsparce (2026-12-31): a net of its own, `pilot.md`.
- **9. A turn planner on top of the greedy rules** (after 10). Many logged fixes are about ordering within a turn:
  Crushing Hammer before the rest, play the hand out before Gladion's, keep the attachment for a retreat. `pickAction` is a
  chain of about 45 rules in a fixed order, many named after cards, in code every deck shares, so each new deck adds rules
  whose order interacts with the others. Simplest form, a veto: at the start of the main phase, compare the normal turn with K
  alternatives that start with a different move and finish greedily, and switch only when the eval prefers one by a wide
  margin, behind an `exp` switch. Partly built (2026-12-22): the reply look-ahead is such a veto at four points of the turn
  (`lookahead.md` says what it can and can't judge). Asking at every move measured nothing for Abilities, evolutions and
  retreats. A one-move version is in git history: `git show 9ce7283:src/ai/evalSearch.ts`.
  Built for Dragapult (2026-12-31, `pilot.md`; its live bot since 2027-01-01): whole lines found by a search and judged by a trained net.
- **8. The standings after each round of tuning.** `tournament-standings.md` has the full matchup matrix since 2026-12-24 (171
  matchups, 100 games each, roughly 80 minutes on 4 threads), with how to rerun it. Still open: one script that plays it and rewrites
  the tables (owner-run), and a comparison with the matrix before it, which shows when a shared-code fix for one deck costs another.
- **15. Compare with human play.** "How often the bot plays the human's move" is a low-noise metric that points straight at
  disagreements. Finished games are saved in the browser since 2026-12-24, and the History screen exports them all to one file
  (`src/history/`, each game with its `replay`). Still open: read that file in the tuning scripts, and add a
  "bot misplayed here" button on a log line that copies a puzzle stub (replay and move index).
- **6. Sequential testing (SPRT, as in fishtest).** Stop a batch once the result is clearly better or worse than ±X points.
  `screen.mjs` already stops early when a change is likely worse; doing it in both directions and for every switch usually
  saves 40–60% of games on clear cases. Touches owner-run scripts, so the owner decides.
- **11. Promote rules across decks.** For each deck-specific rule that states a general principle ("don't overkill", "keep a
  retreat attachment"), try it in `general.ts` behind a switch for every deck.
- **12. A cross-deck catalog of misplay patterns.** One `docs/ai/misplay-patterns.md`: the pattern, its detector
  (`misplays.ts`), and the decks checked and fixed, as a checklist for the next deck.
- **14. Switch hygiene, automated.** The smoke run reports, for each switch, how many games it fired in and its age, and flags
  those that never fire or are older than N days with no report.

## Built or settled

1 (reasons in the trace), 2 (the oracle, with `--focus`), 3 (misplay counters), 4 (turning points and loss causes), 5 (puzzles),
6b (`audit.mjs`), 7 (don't chase differences under about 2 points), 10's first version, 13 (the digest) and 16
(`prune-tune.mjs`). How to use them: CLAUDE.md and the `tuning-method` skill. Worth remembering:

- **Puzzles are not backfilled** (owner, 2026-12-18): most old fixes already have a hand-built row in their deck's test file.
  Puzzles come from the tuning loop, one per new misplay.
- **Read a counter's flags before trusting its count.** Alakazam Dudunsparce's 62.5 `idleRetreat` per 100 games were all a
  Kadabra rightly sheltering behind Dunsparce. A paid retreat with no attack is now flagged only when the Pokemon that left was
  in no danger (62.5 → 2.5). A swap of Fezandipiti ex for Meowth ex is rightly not flagged: Meowth ex is the better one to give
  up once its search is used (owner).
- **Turning points use `boardChance`**, the win chance with whose turn it is left out: the `toMove` weight alone turns an even
  board into 63%, which put 22 of 31 losses in "threw a lead".
- **What `--focus` saves:** a lost game has about 45 main-phase decisions; `--focus 1` keeps about 8, 2 about 16, 3 about 23.

## The oracle as built

Every legal main-phase move of the losing subject (pending searches and choices are not judged), a screen of 3 guesses for all of
them, then 12 for the played move and the best 3; rollouts through my next turn (`--turns 3`), scored by Prize difference with a
game won or lost as ±10. A doubt is listed at 1+ regret when the preferred move scores higher on at least 3 guesses and on twice as
many as it scores lower. In a lost position most guesses lose either way, so a lead like "better on 3 of 12" can still be real: it is
the move that kept the game going.

`--score eval` scores the rollouts' ends by the eval's win chance instead. On 4 lost games of Dragapult vs Mega Lucario it kept the
top Prize-score lead, dropped the "end the turn instead of evolving into Dragapult ex" leads that come from counting Prizes over
only 3 turns, and found leads on turns 2–6 where no Prizes change hands. It runs about 30% slower. Its leads lean on the eval's
features (an Active that survives is worth a lot), so a retreat it prefers early needs a check on the board.

## The eval as built

The 7 raw counts, plus `toWin` (attacks the prize map needs, `prizeMap.ts`), `activeHits` (attacks to Knock Out their Active),
`ready` and `nearReady` (Pokemon with a damaging attack paid, or one Energy short), `supporter` (one in hand), `toMove` (whose turn it
is) and `activeSafe` (their board can't Knock Out my Active in one attack, `threat.ts`). Fitted by
`node scripts/train-eval.mjs 1000 5000 8` on greedy self-play between the planned decks, holding out every fifth round of matchups (a
`game % 5` split would hold out the same opposing deck every time). Held-out log-loss 0.539 and accuracy 70.1%, against 0.566 and
68.0% for the 7 raw counts. The prize-map, attacker and Supporter features alone barely moved it (0.568); `toMove` and `activeSafe`
made the difference.
