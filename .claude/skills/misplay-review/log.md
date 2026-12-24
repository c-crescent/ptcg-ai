# Misplay review log

Read before a review, add to it after one. Newest first.

## Reviews

| Date | Deck | Commit | Read | Clear misplays | Learned |
|---|---|---|---|---|---|

## Missed

Misplays a tester, the owner or a later review found after tuning or a review had passed the deck.

| Date | Misplay | Found by | Why it wasn't seen | What changed |
|---|---|---|---|---|
| 2026-12-24 | N's PP Up spent on N's Zekrom, which never attacks (N Zoroark) | the owner's game log; the deck had been tuned, not reviewed | The notes had it as fixed on 2026-12-03. That fix chose the target, and its test had a Zoroark ex as the other choice. With only Zekrom on the Bench the card was still played. No counter looked at Energy that comes from an Item | Step 3 covers every decision of a card and the case of only bad targets. `ppUpHelps` in `bot.ts`, puzzle `zoro-pp-up-not-on-zekrom` |
| 2026-12-24 | Spare Energy put on the Active that has no use for it (Dragapult, every deck) | a tester; the deck had been tuned, not reviewed | It rarely decides a game, and no counter knew it | `idleEnergy` check and rule, for the turn's attachment only. Energy attached by an Item, Ability or attack isn't checked yet |
