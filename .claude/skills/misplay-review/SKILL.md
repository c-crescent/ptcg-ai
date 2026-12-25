---
name: misplay-review
description: Reads a deck's full self-play games move by move for obvious misplays (wasted Energy, Items, Supporters, wrong targets), fixes them whatever the win rate says, and turns each one into a check that runs on every deck. Use when asked to review a deck for misplays or silly moves, before tuning a deck, and when a tester or the owner reports a misplay.
---

# Misplay review

Origin (owner, 2026-12-24): "How can I trust in your tuning capabilities when testers still had to report extremely obvious
issues like over attachment of energy or using N's PP up on Zekrom?" Tuning reads lost games and the turns its counters flag,
and judges ideas by win rate. A silly move that doesn't lose the game passes through all three. This review looks for those.

The question at every move is **"would a player watching this ask why?"**, not "did it cost the game?". Nothing here claims a
win-rate gain: that is the `tuning-method` skill, and it comes after a review.

**One deck at a time** (owner, 2026-12-25): "if every deck has to wait for every other deck's man and retest, there's no point in
running them parallel". Work that changes the bot, a review or tuning, is on one deck; the next deck starts when it is on `main`
and checked. Within the deck, the games and the check on every deck are still split over threads.

## 1. Before reading

- Pull `main`. Read [log.md](log.md) (what reviews missed before: look for those kinds first), the deck's file in `docs/ai/` and
  its plan in `src/ai/strategy/`. Owner rules there are not misplays.
- For each card in the deck, write one line: what it is for, on which target, and when it should stay in hand. Do this from the
  card text, before seeing how the bot uses it. Games are compared with this list.

## 2. Play and read

- 8 games against each of 3 opponents that play differently, on a seed no earlier run used (the notes name them), e.g.:

  ```
  PAR_DECK="N Zoroark" PAR_OPP="Mega Lucario" node scripts/tune-par.mjs 8 7000 4 review-zoro-lucario
  DUMP=review-zoro-lucario DUMP_GAMES=0,1,2,3,4,5,6,7 npx vitest run src/ai/tune/dumpgames.test.ts
  ```

  About 15 seconds an opponent; each game is a file of about 400 lines, `.tune/review-zoro-lucario-<game>.txt`, with every move
  and its `why:`. A request for a review covers these games. Only decks with a bot plan, on both sides (CLAUDE.md).
- Read **at least 6 whole games, 2 an opponent, wins and losses, going first and second**. Whole means every move of the deck's
  turns from the first to the last. Don't start from the digest or its flags: they only know mistakes already described.
- At each move, ask:

| Move | Ask |
|---|---|
| Whole turn | Could the deck's key attack, or a win, have been reached this turn? In what order? |
| Attack | Does the opponent's reply Knock this Pokémon Out? Would a fresh copy on the Bench make the same attack and survive? |
| Energy | Which attack, Ability or retreat does it pay for? Is that Pokémon ever going to use it? Was it already paid? Did another need it more? |
| Item, Tool | What changed on the board or in hand? Was the only legal target a useless one? Could it have waited? |
| Supporter | Why this one, now? What did it throw away or shuffle in? Was there something to play first? |
| Search | Was the card taken used, or discarded or shuffled away soon after? What was missing instead? |
| Discard as a cost | Was a better card to lose in hand? |
| Gust, damage, counters | Why this target? Does it lead to a Knock Out? Was it already falling? |
| Retreat, switch, promotion | What did it gain? What does the opponent do to the new Active? |
| Ability | Used when it helps, left out when it doesn't? Before or after the draw it should follow? |
| End of turn, attack | What was left in hand or on the board that would have helped? |

- Then all 24 games at once: `node scripts/card-uses.mjs <label> <label> <label>` lists everything each card was used on, with the
  game and move of up to three examples. Compare every line with the list of step 1 and open the odd ones: a target the
  card isn't for, an Energy "used later: 0", a use with "no change seen", a key card discarded. Rare misplays show up here, not in 6 games.
- Write a line for each suspect: game, move number, what it did, what a good player does, the `why:` rule. Then check it on the
  board, in the card text and in the rulings. Drop it when there is a good reason, and keep the reason: it saves the next reader.

## 3. Fix each clear misplay

Clear means: the move gives nothing, or another legal move is at least as good in every way that matters. If it depends on
judgement, ask the owner early, in one question about the position (one line from the owner settled a case a review had left open), and go on meanwhile, or put it behind a switch (`exp-switches` skill).

1. `node scripts/tried.mjs <words>`: a rule rejected before is not built again unless something is different (CLAUDE.md).
2. Save it as a puzzle, open: `node scripts/puzzle.mjs save --label <label> --game <i> --move <m> --id <id> --note "…" --avoid '<json>'`.
   Read the hand and board again before writing the note. For a whole turn, ask for the wrong move to be avoided; expecting an attack
   can pass or fail on the cards drawn.
3. **Cover every decision that leads to it.** A card has up to four: *play it at all*, *what to pay for it*, *which target*, *keep
   or discard it*. Test the case where the bad target is the **only** one, and find every other place that plays the card
   (`grep` its name in `src/ai/`: the Trainer list, `koPlan.ts`, the look-ahead). The Knock Out planner doesn't ask the deck's plan.
   After a fix to what a search takes, read on to the end of the turn: is the card then used?
   The example is N's PP Up on Zekrom. The fix of 2026-12-03 only changed the target, and its test had a Zoroark ex next to the
   Zekrom. With only Zekrom on the Bench the bot still played the card, and the test stayed green until a game log showed it on
   2026-12-24. That fix then guarded only the playing: with a Knock Out already ready, a shortcut picked Zekrom before the target rule ran.
4. Play the better turn out from its position before building it: does it really take more Prizes, or win, on other draws too?
   (Two of the first 19 "real" misplays gained nothing when played out.)
5. Fix the rule in shared code when the mistake isn't about one deck. Run the puzzle and the hand-built test on the
   old code too: they must fail there, or they prove nothing
   (the suite stops at the first puzzle that fails: run each with `puzzle.mjs run --id <id>`). How a retreat is paid needs a unit test: a puzzle can't express it.
6. **After the fix, count again** on the review's games with `card-uses.mjs`. The bad line must be gone, not only the one position.
   Read the new counts for lines that weren't there before: a fix can move the mistake to another target.
7. Keep it even when the win rate wouldn't move. No 300-game batch is needed. Say "win rate not measured" in the notes.

## 4. Make it an automatic check

- If the moves alone can show the mistake, add a kind to `KINDS` in `src/ai/tune/misplays.ts`. Write it for the general case ("an
  Energy card put on a Pokémon that has no use for it"), not for one card. It must flag the game it came from, and it is
  judged on the board, not by the bot rule that was just fixed: a check that calls the same function can't see that function's gaps.
- Run it on the review's own games from before the fix too: it finds turns the reading missed.
- Then run it on all the decks with a plan, split over threads (next section).
- Before the split run, think through what made the first checks wrong 36 times out of 60 (2026-12-24):
  - The turn won the game: nothing else in it matters.
  - The card was free or wanted: a Secret Box slot with nothing else to take, a deck that wants cards in its discard pile, Energy
    from the discard pile, a hand about to be shuffled away.
  - The Pokémon was used in a way the check didn't know: it evolved and attacked later that turn, borrowed another's attack, or
    switched an Ability on. Judge at the end of the turn, not at the move.
  - The reply was read too narrowly: count every attack the opponent could pay for, on the board after their Stadium.
  - The alternative wasn't worth it: an attack for 10, or one with no effect, isn't an attack missed.
- If it can't be told from the moves, the puzzle is the check. Say so in the notes.

### Checking every deck: always split

Owner, 2026-12-24: "running the checks on every deck should be split". One lead and three runner threads, each with a quarter of
the decks: it plays them **and reads their flags**. The games are cheap (all 19 decks: about 3 minutes on one machine); judging
the flags on the board is the long part. Not on the owner's own computer: there one session runs `1/1`.

1. Push the fixes and checks to `main` first.
2. Ask the coordinator for three threads, with the commit, the names of the **new** checks and the folder. The lead takes share 1,
   and runner N (2 to 4) gets only this:

   > In the ptcg-ai repo, change no code, and don't commit or push.
   > `git fetch origin main && git checkout --detach <commit> && npm ci`
   > `node scripts/deck-checks.mjs run N/4 /mnt/project-files/deck-checks/<commit> --kinds <kind>,<kind>`
   > Then read every flag in `flags-N.md` there and decide on the board: real misplay, false alarm, or unsure. The deck's plan is in
   > `src/ai/strategy/`, its notes and owner rules in `docs/ai/`. With more than 10 flags of one kind for one deck, read 10
   > spread over the games. Write `verdicts-N.md` in that folder: deck, game, move, verdict, one sentence why, and how many
   > flags you didn't read. Report the command's last line, the verdict counts by check and deck, and any error.

3. `node scripts/deck-checks.mjs merge <folder> --kinds <kind>,<kind>`: 20 games for every deck, nothing MISSING or FAILED, one commit.
4. Pass each verdict on to the review that wrote the check. It narrows the check when it is too wide, and fixes the real
   misplays by step 3 of this skill. A misplay of another deck that needs its own rule goes in that deck's notes as open.
5. When all the fixes are on `main`, the same threads play it again on that commit in a new folder and read the flags that weren't
   there before. Then, for the misplays a fix caused, which the checks can't know:
   `node scripts/deck-checks.mjs compare N <folder before> <folder after>` writes `changes-N.md`, the first turn each changed game
   was played differently, by either side. Read all of them, against every answer the opponent had and not only the one it gave,
   and repeat after every later fix until a round finds nothing new. (On 2026-12-24 two rounds each found new misplays from our own fixes, and no flag did.)
   Report the counts before and after with the same, narrowed checks; otherwise the narrowing looks like a fix.

## 5. Report and record

- **To the owner:** the list of misplays in plain words (what the bot did, what it does now), how often each was seen, what was
  left open, and what was read (games, opponents). Don't say the deck is clean. Say what wasn't looked at.
- **In the deck's file** in `docs/ai/`: a table with `Misplay | Fix | Puzzle or check | Kept`, plus suspects dropped with their reason.
- **In [log.md](log.md):** one row for the review, and one for anything learned.
- Run `npm run check`, then commit to `main`.

## When a tester reports a misplay

Every report is something a review or a check failed to see, so it gets two fixes: the bot and this method.

1. Replay it: `node scripts/replay.mjs <log> <turn> [--deck "<deck>"]`. Live games use the look-ahead and human opponents; self-play has neither.
2. Fix it by steps 3 and 4, with the check run on all decks.
3. Add a row to "Missed" in [log.md](log.md): who found it, whether that deck had been reviewed, **why the review and the checks
   didn't see it**, and what was changed here so the next one does. "Read more carefully" is not a change: add a question to the table
   in step 2, a check, or a step.

## Improving this skill

- Change a step when the log shows it missed something, and name the log row in the commit. Drop a question or step that has
  found nothing in several reviews. Keep this file short; history goes in the log.
