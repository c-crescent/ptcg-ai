---
name: tuning-method
description: How to tune a bot's win rate or fix its misplays - read small batches game by game, fix root causes, then verify with one 300-game paired batch. Use when asked to raise a deck's win rate, fix a matchup, or tune a bot, and when the owner reports a bot misplay or pastes a game log.
---

# Tuning method: small samples first

Origin (owner, 2026-12-09): after eleven 300-game switch screens on N Zoroark vs Dragapult found nothing, "this win rate is from real life competition, the bot and you are missing something. Instead of starting with large data, run with small data sets for better analysis and increment gains, verify with large data sets later."

A win rate gap against real play means the bot is misplaying. Big batches only show *that* a switch doesn't help, not *what* the bot gets wrong.

**Has the deck had a misplay review?** This method finds what loses games, not silly moves that don't. Look in `.claude/skills/misplay-review/log.md`; if the deck isn't there, suggest the `misplay-review` skill first.

**One deck at a time** (owner, 2026-12-25). Tuning and misplay reviews change shared bot code, and decks worked on side by side have
to merge and retest each other's changes. Finish a deck (on `main`, checked) before starting the next. Within the deck, runs are
still split over threads.

## Loop

1. **Read games, not totals.** Play a small batch (20–40 games) of the matchup asked for, then start from `node scripts/tune-digest.mjs <label>`. It gives the misplay counts, why the lost games were lost (a cause per game), the most-flagged turns of the lost games, and each lost game's turning point (the turn after which the learned eval's win chance fell most, which also covers the games no counter flags), with each move's reason (`why:`, the rule that fired). Read those turns, then a few lost games the counters didn't flag (the digest counts them), turn by turn. For misplays no counter knows there is the blunder scan (`node scripts/oracle.mjs <label>`): it rolls every legal move out, and the digest then lists the turns where another move did clearly better. It is owner-run: suggest it, but start it only when the owner explicitly tells you to, and even then first give the threads it takes and how long it will run (about 2 minutes per lost game per thread, up to 5 for a long game; `--focus 2`, which judges only each lost game's two turning points, about a third of that) and wait for the owner to confirm. When .tune/<label>.oracle.json exists, the digest shows its leads; they come from the greedy bot's own rollouts, so check each one on the board before you believe it. `DUMP=<label> DUMP_GAMES=… npx vitest run src/ai/tune/dumpgames.test.ts` prints whole games with their reasons. Use `scripts/replay.mjs` to play back a position (it plays as the live bot does, look-ahead included; puzzles and self-play don't). If the owner pasted a game log, start from its `Replay:` line.
   Then look the idea up **before writing any code**: `node scripts/tried.mjs <words>` searches every tuning note and measured code comment, the rejected ones first. Try two or three wordings (`"boss|gust" "1.prize|single prize"`), and other decks' results count: shared code was measured there. Pull `main` first (other sessions tune on the same day), and read "Ideas that keep coming back" in `docs/ai/shared-switches.md`. An idea already rejected is not tried again unless you can name what is different now (the rule it lost to is gone, the position is narrower), and that goes in the note; "the error was large" is not a difference (owner rule, CLAUDE.md). (2026-12-22: a 1-Prize gust was built and priced a third time; it had lost 3.0 and 3.7 points before.)
2. **Name each misplay at its turn.** Find the turn the game turned, what a strong player would do, and why the bot didn't: no line found, wrong target, a card valued wrong. The `why:` line says which rule made the move. Skip cases that aren't misplays (a bricked opening hand, an owner rule). A flag is a lead, not a verdict.
3. **Keep it as a puzzle, then fix one cause at a time, in the shared code.** Save the position with `node scripts/puzzle.mjs save --digest <label> --lead <n> --id <id>`, or with `--label --game --move` and `--expect`/`--avoid`. Fix the root cause in the bot until `node scripts/puzzle.mjs run` solves it, then delete the puzzle's `"open"` line so `npm test` keeps it solved. Add a row to the deck's test file when the position needs a hand-built setup. The fix is default behaviour for every deck, not gated to the matchup. If a misplay can be spotted from the moves alone, add a kind to `src/ai/tune/misplays.ts` so other decks get checked for it.
4. **Verify with one paired 300-game batch** on the same seeds against the previous step (`tune-par.mjs` + `compare-par.mjs`). Keep the fix unless it measures worse; note the result and the games it flipped. A correct play that measures flat stays in, and so does a fix that solves its puzzle and breaks no other puzzle. `tune-digest.mjs <new> --vs <old>` shows which misplay counts went down.
5. **Never run 300 games with the look-ahead on, and don't offer or suggest it** (owner rule, 2026-12-22). A smaller look-ahead run happens only when the owner asks for one. Live games use the reply look-ahead, self-play leaves it out for speed, so a gain here can be smaller live: say so in the report. If the owner asks for a small check, it is a pair on the same seeds with `EXP=replyLookahead` in both runs (both sides use it, so no `PAR_SIDE`): one confirmation for the whole session, not one per fix, 10 to 14 times as long as a plain batch. A fix that gains only without the look-ahead is one it already covers: note it. A misplay the look-ahead keeps correcting (its `look-ahead: … instead of …` lines in the trace of that run) is a lead for a plain rule: price that rule on every position it would touch, not on the ones the look-ahead picked (`docs/ai/lookahead.md`, "Leads for plain rules").
6. **Write down every idea tried, kept or not,** as a table row in the deck's file in `docs/ai/`: what it did, the numbers with their error, and a `Kept` column that starts with "yes" or "no", with the reason when it was dropped (`tried.mjs` reads the verdict there). Check that a search for it finds the row. An idea dropped at the pricing step counts too. A lasting rejection of a shared rule also gets a comment at the code.
7. **Prune the record.** Keep the notes short without losing a rejection: a deleted one gets tried again. `node scripts/tried.mjs --prune` lists the rejected rows older than 14 days that were too close to call. Merge those that say the same and cut each to the idea, the number and "no". Delete a rejection only when its rule or card no longer exists. Delete what is really out of date: win-rate tables replaced by `tournament-standings.md`, descriptions of code that is gone, "still open" items that were done. Keep clear losses, owner rules and rulings as they are.

## On cloud machines: one lead, four runners

The standard way to tune a deck in a cloud session (owner, 2026-12-24). **Not on the owner's own computer:** a run there stays
in one session, with the scripts' existing limit on threads (`--jobs`, never more than 10), and starts no runners.

The lead does the loop above: reads the games, writes the fixes, decides, and is the only one that changes code. The runners only
play games. What they take over is pricing the ideas (step 3) and the 300-game batch (step 4), at the skill's number of games.

1. **Alone:** play the 40-game starting batches (five matchups take about a minute), read the lost games, put each idea behind
   its own temporary switch, and check that every switch changes some games. Commit and push them to a temporary branch,
   for the runners only: it is never merged.
2. **Get the runners.** In a project, ask the Claude of the project chat (the coordinator) to start four threads: a thread can't
   start them itself. Send the exact commit, the commands and the folder. Without a coordinator to ask, play the slices one after another.
3. **Price.** `scripts/slice-runner.mjs` cuts the batch into 5 slices. Every slice plays a share of every opponent, never one
   opponent per runner: some matchups take 3 times as long. The lead plays slice 1, the runners 2 to 5. Runner N gets only this:

   > Run these in the ptcg-ai repo, in the background, and change nothing. Don't read the code, analyse results, commit or push.
   > `git fetch origin <branch> && git checkout --detach <commit> && npm ci`
   > `node scripts/slice-runner.mjs price N "<deck>" "<opponent>,<opponent>" <switch>,<switch> /mnt/project-files/<deck>-parallel`
   > Report only the last line, or the error. Stay available for a second command.

   Don't change `src/` or `scripts/` where a slice is running: the next game would be played by the changed code.
4. **Decide** once all five files are there: `node scripts/slice-runner.mjs merge price <folder>`.
5. **Verify** with the same runners and commit: the same command with `verify` and the kept switches (all on together, 300 games
   an opponent), then `merge verify <folder>`. Report its line for the seeds the pricing didn't use too.
6. **Alone:** make the kept fixes plain code on `main`, check that it plays the same games as the switches did, write the notes.

**When runners aren't worth it:** for the starting batches, for one or two matchups or ideas, or when one machine would need
less than about 10 minutes for the games. More than four aren't either: reading and thinking don't split, and each thread uses the
owner's Claude usage. Measured on Cynthia's Garchomp (five matchups, seven ideas): 22 minutes in all, against an estimated
45 to 50 on one machine. Pricing took 8 minutes instead of about 24, the 300-game batch 3 instead of 11; eight runners would
have saved about 4 more.

## Scope

- A tuning request from the owner covers the small batch (step 1) and one 300-game verify per opponent (step 4), nothing else: not a look-ahead run (step 5), nor extra batches or other seeds. Run only the deck and matchup named.
- Pricing an idea stays within the small batch: replay the same 20–40 games, same seeds, with the idea behind a temporary switch (`PAR_SIDE=subject`), then `scripts/audit.mjs` on that run. An idea that changes too few plays there to tell is judged on the board. If more games are needed, ask first, with the number of games and the minutes.
- Opponents: the ones the owner named, and only those. When the owner names none, the baseline AIs, Mega Lucario and Mega Excadrill (same rule as CLAUDE.md). Batches are 300 games, never 1000 unless named.
- A misplay you can see in a game gets fixed directly. Use exp switches (the `exp-switches` skill) only for choices whose value is unclear.
- Never test with a deck that has no custom AI (its own bot plan), on either side (owner rule, see CLAUDE.md). The scripts refuse it; leave it out instead of working around that.

Worked example: `n-zoroark.md`, "Game-by-game fixes vs Dragapult": 50.0% → 54.3% from three misplays found in 40 games.
