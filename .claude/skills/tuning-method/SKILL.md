---
name: tuning-method
description: How to tune a bot's win rate or fix its misplays - read small batches game by game, fix root causes, then verify with one 300-game paired batch. Use when asked to raise a deck's win rate, fix a matchup, or tune a bot, and when the owner reports a bot misplay or pastes a game log.
---

# Tuning method: small samples first

Origin (owner, 2026-12-09): after eleven 300-game switch screens on N Zoroark vs Dragapult found nothing, "this win rate is from real life competition, the bot and you are missing something. Instead of starting with large data, run with small data sets for better analysis and increment gains, verify with large data sets later."

A win rate gap against real play means the bot is misplaying. Big batches only show *that* a switch doesn't help, not *what* the bot gets wrong.

## Loop

1. **Read games, not totals.** Play a small batch (20–40 games) of the matchup asked for, then start from `node scripts/tune-digest.mjs <label>`. It gives the misplay counts, why the lost games were lost (a cause per game), the most-flagged turns of the lost games, and each lost game's turning point (the turn after which the learned eval's win chance fell most, which also covers the games no counter flags), with each move's reason (`why:`, the rule that fired). Read those turns, then a few lost games the counters didn't flag (the digest counts them), turn by turn. For misplays no counter knows there is the blunder scan (`node scripts/oracle.mjs <label>`): it rolls every legal move out, and the digest then lists the turns where another move did clearly better. It is owner-run: suggest it, but start it only when the owner explicitly tells you to, and even then first give the threads it takes and how long it will run (about 2 minutes per lost game per thread, up to 5 for a long game; `--focus 2`, which judges only each lost game's two turning points, about a third of that) and wait for the owner to confirm. When .tune/<label>.oracle.json exists, the digest shows its leads; they come from the greedy bot's own rollouts, so check each one on the board before you believe it. `DUMP=<label> DUMP_GAMES=… npx vitest run src/ai/tune/dumpgames.test.ts` prints whole games with their reasons. Use `scripts/replay.mjs` to play back a position (it plays as the live bot does, look-ahead included; puzzles and self-play don't). If the owner pasted a game log, start from its `Replay:` line.
2. **Name each misplay at its turn.** Find the turn the game turned, what a strong player would do, and why the bot didn't: no line found, wrong target, a card valued wrong. The `why:` line says which rule made the move. Skip cases that aren't misplays (a bricked opening hand, an owner rule). A flag is a lead, not a verdict.
3. **Keep it as a puzzle, then fix one cause at a time, in the shared code.** Save the position with `node scripts/puzzle.mjs save --digest <label> --lead <n> --id <id>`, or with `--label --game --move` and `--expect`/`--avoid`. Fix the root cause in the bot until `node scripts/puzzle.mjs run` solves it, then delete the puzzle's `"open"` line so `npm test` keeps it solved. Add a row to the deck's test file when the position needs a hand-built setup. The fix is default behaviour for every deck, not gated to the matchup. If a misplay can be spotted from the moves alone, add a kind to `src/ai/tune/misplays.ts` so other decks get checked for it.
4. **Verify with one paired 300-game batch** on the same seeds against the previous step (`tune-par.mjs` + `compare-par.mjs`). Keep the fix unless it measures worse; note the result and the games it flipped. A correct play that measures flat stays in, and so does a fix that solves its puzzle and breaks no other puzzle. `tune-digest.mjs <new> --vs <old>` shows which misplay counts went down.
5. **Confirm with the look-ahead on.** Live games use the reply look-ahead, self-play leaves it out for speed. Once the fixes of a session are in, play the 300-game pair once more with `EXP=replyLookahead` in both runs (both sides use it, so no `PAR_SIDE`): one confirmation for the whole session, not one per fix, 10 to 14 times as long as a plain batch (300 games: 5 to 6 minutes on 4 threads). A fix that gains only without the look-ahead is one it already covers: note it. A misplay the look-ahead keeps correcting (its `look-ahead: … instead of …` lines in the trace of that run) is a lead for a plain rule: price that rule on every position it would touch, not on the ones the look-ahead picked (`docs/ai/lookahead.md`, "Leads for plain rules").

## Scope

- A tuning request from the owner covers the small batch (step 1), the 300-game verify (step 4) and the confirmation (step 5). Run only the deck and matchup named.
- Opponents: the ones the owner named, and only those. When the owner names none, the baseline AIs, Mega Lucario and Mega Excadrill (same rule as CLAUDE.md). Batches are 300 games, never 1000 unless named.
- A misplay you can see in a game gets fixed directly. Use exp switches (the `exp-switches` skill) only for choices whose value is unclear.
- Test only decks with their own bot plan.

Worked example: `n-zoroark.md`, "Game-by-game fixes vs Dragapult": 50.0% → 54.3% from three misplays found in 40 games.
