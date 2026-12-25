# Misplay review log

Read before a review, add to it after one. Newest first.

## Reviews

| Date | Deck | Commit | Read | Clear misplays | Learned |
|---|---|---|---|---|---|
| 2026-12-24 | Every deck with a plan, after the Secret Box, Festival Lead and "last stand" changes | 48aca90 | The first changed turn of all 15 games that differ from d7b311d; the 11 flags are the ones already judged | None found. Both Secret Box misplays are gone. Festival Lead game 3, turn 6 looked like three cards wasted on Gladion's Final Battle for the same 2 Knock Outs, but without it a promoted Meowth ex (170 HP) would have survived the second hit of 130 | Judge a changed turn against every answer the opponent had, not the one it gave. Win rate wasn't measured in any round, and the opponent was always Mega Lucario |
| 2026-12-24 | Every deck with a plan, after the second round of fixes | d7b311d | The first changed turn of all 22 games that differ from d86e43a | Two new ones from one rule: Secret Box held back although the search it takes leads to a Knock Out this turn (N Zoroark game 19, Alakazam Dudunsparce game 4) | A rule that forbids a play needs its exception tested: the turn where the play is right |
| 2026-12-24 | Every deck with a plan, played again after the fixes | d86e43a | The same 380 games: 12 flags; the first changed turn of the games that differ | None of the 12 is real as flagged. Two new misplays caused by the fixes: hiding behind Solrock for 70 when a Makuhita could evolve and hit for 210, and Slowking's Wondrous Patch played before the retreat it should follow | Both were found by comparing the games, not by a check: `compare` in `deck-checks.mjs`, step 5 of the split run |
| 2026-12-24 | Every deck with a plan (the split check run) | 91ba988 | 380 games against Mega Lucario, 60 flags of the nine new or changed checks, all judged on the board by four threads | 19 real, 36 false alarms, 5 unsure. Three lost the game on that turn: Hydrapple Meganium game 15, Mega Excadrill games 4 and 10, a damaged attacker left in front with a fresh copy on the Bench | The fix for Dragapult's worn attacker reached only decks with a `keyAttack` and a Retreat Cost of 1: a shared rule has to be tried on the other decks. Why the false alarms were false is now in step 4. No check reported two missed wins that reading the flagged turns found (Ethan's Typhlosion games 14 and 16) |
| 2026-12-24 | Dragapult | played on c4fd4f0, fixed in 91ba988 and, for the other decks, 40fd5c1 | 24 games whole, 6 opponents | In `docs/ai/dragapult-tuning.md`, "Misplay review, 2026-12-24" | "Could the key attack have been reached?" and "would a fresh copy make the same attack?" found the most: both are in the step 2 table now |
| 2026-12-24 | N Zoroark | played on c4fd4f0, fixed in 7f8b1bb | 13 of 48 games whole (7 wins), 6 opponents; all 48 counted | In `docs/ai/n-zoroark.md`, "Misplay review". N's PP Up on N's Zekrom 11 → 0, on a full Zoroark ex 3 → 0 | A new check run on the old games found six more turns than reading did. One of five hand-built tests passed on the old code and proved nothing. The first fix moved PP Up to a full Zoroark ex: the new counts showed it |

## Missed

Misplays a tester, the owner or a later review found after tuning or a review had passed the deck.

| Date | Misplay | Found by | Why it wasn't seen | What changed |
|---|---|---|---|---|
| 2026-12-24 | N's PP Up on N's Zekrom again, after the fix below: twice in 8 games, with a Zoroark ex short of Energy beside it | `card-uses.mjs` on its first run, and the N Zoroark review by reading whole games (both of its cases were in games the bot won) | The fix guarded only the decision to play the card. The target choice takes the first option that leaves a Knock Out, and with one already ready that is every option (`attachFromDiscard` in `bot.ts`) | Step 3 counts again after a fix; `card-uses.mjs` is part of step 2. Bot fix: 7f8b1bb |
| 2026-12-24 | N's PP Up spent on N's Zekrom, which never attacks (N Zoroark) | the owner's game log; the deck had been tuned, not reviewed | The notes had it as fixed on 2026-12-03. That fix chose the target, and its test had a Zoroark ex as the other choice. With only Zekrom on the Bench the card was still played. No counter looked at Energy that comes from an Item | Step 3 covers every decision of a card and the case of only bad targets. `ppUpHelps` in `bot.ts`, puzzle `zoro-pp-up-not-on-zekrom` |
| 2026-12-24 | Spare Energy put on the Active that has no use for it (Dragapult, every deck) | a tester; the deck had been tuned, not reviewed | It rarely decides a game, and no counter knew it | `idleEnergy` check and rule, for the turn's attachment only. Energy attached by an Item, Ability or attack isn't checked yet |
