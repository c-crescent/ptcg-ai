---
name: tuning-method
description: How to tune a bot's win rate or fix its misplays - read small batches game by game, fix root causes, then verify with one 300-game paired batch. Use when asked to raise a deck's win rate, fix a matchup, or tune a bot, and when the owner reports a bot misplay or pastes a game log.
---

# Tuning method: small samples first

Origin (owner, 2026-12-09): after eleven 300-game switch screens on N Zoroark vs Dragapult found nothing, "this win rate is from real life competition, the bot and you are missing something. Instead of starting with large data, run with small data sets for better analysis and increment gains, verify with large data sets later."

A win rate gap against real play means the bot is misplaying. Big batches only show *that* a switch doesn't help, not *what* the bot gets wrong.

## Loop

1. **Read games, not totals.** Play a small batch (20–40 games) of the matchup asked for and read it turn by turn, losses first. Use `scripts/replay.mjs` to play back a position, or follow the moves in the `.trace.jsonl` that `tune-par.mjs` writes. If the owner pasted a game log, start from its `Replay:` line.
2. **Name each misplay at its turn.** Find the turn the game turned, what a strong player would do, and why the bot didn't: no line found, wrong target, a card valued wrong. Skip cases that aren't misplays (a bricked opening hand, an owner rule).
3. **Fix one cause at a time, in the shared code.** Fix the root cause in the bot, and add a test that sets up that position (a row in the deck's test file). The fix is default behaviour for every deck, not gated to the matchup.
4. **Verify with one paired 300-game batch** on the same seeds against the previous step (`tune-par.mjs` + `compare-par.mjs`). Keep the fix unless it measures worse; note the result and the games it flipped. A correct play that measures flat stays in.
5. **Repeat from 1** with the new code until the target is reached.

## Scope

- A tuning request from the owner covers the small batch (step 1) and the 300-game verify (step 4). Run only the deck and matchup named.
- No baseline AIs (Mega Lucario, Mega Excadrill) or other matchups unless asked. Batches are 300 games, never 1000 unless named.
- A misplay you can see in a game gets fixed directly. Use exp switches (the `exp-switches` skill) only for choices whose value is unclear.
- Test only decks with their own bot plan.

Worked example: `n-zoroark.md`, "Game-by-game fixes vs Dragapult": 50.0% → 54.3% from three misplays found in 40 games.
