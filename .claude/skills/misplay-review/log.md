# Misplay review log

Read before a review, add to it after one. Newest first.

## Reviews

| Date | Deck | Commit | Read | Clear misplays | Learned |
|---|---|---|---|---|---|
| 2026-12-24 | N Zoroark | played on c4fd4f0, fixed in 7f8b1bb | 13 of 48 games whole (7 wins), 6 opponents; all 48 counted | In `docs/ai/n-zoroark.md`, "Misplay review". N's PP Up on N's Zekrom 11 → 0, on a full Zoroark ex 3 → 0 | A new check run on the old games found six more turns than reading did. One of five hand-built tests passed on the old code and proved nothing. The first fix moved PP Up to a full Zoroark ex: the new counts showed it |

## Missed

Misplays a tester, the owner or a later review found after tuning or a review had passed the deck.

| Date | Misplay | Found by | Why it wasn't seen | What changed |
|---|---|---|---|---|
| 2026-12-24 | N's PP Up on N's Zekrom again, after the fix below: twice in 8 games, with a Zoroark ex short of Energy beside it | `card-uses.mjs` on its first run, and the N Zoroark review by reading whole games (both of its cases were in games the bot won) | The fix guarded only the decision to play the card. The target choice takes the first option that leaves a Knock Out, and with one already ready that is every option (`attachFromDiscard` in `bot.ts`) | Step 3 counts again after a fix; `card-uses.mjs` is part of step 2. Bot fix: 7f8b1bb |
| 2026-12-24 | N's PP Up spent on N's Zekrom, which never attacks (N Zoroark) | the owner's game log; the deck had been tuned, not reviewed | The notes had it as fixed on 2026-12-03. That fix chose the target, and its test had a Zoroark ex as the other choice. With only Zekrom on the Bench the card was still played. No counter looked at Energy that comes from an Item | Step 3 covers every decision of a card and the case of only bad targets. `ppUpHelps` in `bot.ts`, puzzle `zoro-pp-up-not-on-zekrom` |
| 2026-12-24 | Spare Energy put on the Active that has no use for it (Dragapult, every deck) | a tester; the deck had been tuned, not reviewed | It rarely decides a game, and no counter knew it | `idleEnergy` check and rule, for the turn's attachment only. Energy attached by an Item, Ability or attack isn't checked yet |
