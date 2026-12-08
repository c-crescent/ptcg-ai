# Tuning method: small samples first

From the owner (2026-12-09), after a round of 300-game switch screens on N Zoroark vs Dragapult found nothing: "this win rate is from real life competition, the bot and you are missing something. Instead of starting with large data, run with small data sets for better analysis and increment gains, verify with large data sets later."

A win rate gap against real play means the bot is misplaying. Big batches only show *that* a switch doesn't help. They don't show *what* the bot gets wrong. So:

1. **Read games, not totals.** Play a small batch (20–40 games) of the matchup asked for and read them turn by turn, the losses first. Play back a position with `scripts/replay.mjs`, or follow a game's moves in the `.trace.jsonl` that `tune-par.mjs` writes.
2. **Name each misplay at its turn.** Find the turn the game turned, what a strong player would do there, and why the bot didn't: no line found, wrong target, a card valued wrong. Note the cases that aren't misplays (a bricked opening hand, an owner rule) and move on from them.
3. **Fix one cause at a time, in the shared code.** Fix the root cause in the bot code, and add a test that sets up that position (a row in the deck's test file). The fix is default behaviour for every deck, not gated to the matchup.
4. **Then verify with a big batch.** Run one paired 300-game batch on the same seeds against the previous step (`tune-par.mjs` + `compare-par.mjs`). Keep the fix unless it measures worse, and note the result and the games it flipped. A correct play that measures flat stays in.
5. **Repeat from 1** with the new code until the target is reached.

Scope: run only the deck and matchup the owner asked for. Don't run the baseline AIs (Mega Lucario, Mega Excadrill) or other matchups unless asked. Batches are 300 games, never 1000 unless named. Exp switches (the `exp-switches` skill) are for choices whose value is unclear. A misplay you can see in a game gets fixed directly.

Worked example: `n-zoroark.md`, "Game-by-game fixes vs Dragapult": 50.0% → 54.3% from three misplays found in 40 games, after eleven switch screens had found nothing.
