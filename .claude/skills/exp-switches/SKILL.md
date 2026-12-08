---
name: exp-switches
description: How to add, change, hand over or remove an exp('name') experiment switch for the tune GUI. Use whenever a bot strategy change's effect on win rate is uncertain, or when the owner settles a switch.
---

# Experiment switches

The owner runs the tuning (see CLAUDE.md). Agents never start tuning runs beyond the 20-game smoke check below unless the owner asks in that conversation.

- **Off is the committed behaviour.** `exp('name')` is false unless the switch is on, so the code with it off must play exactly as before. Put the new behaviour in the `true` branch.
- **Put it in the deck's strategy file** (`src/ai/strategy/<deck>.ts`, the file with `deck: '…'`). The GUI lists it under that deck. A switch in shared code (`bot.ts`, `plan.ts`, …) is listed for every deck.
- **Write a one-line `//` comment on the line directly above the `exp(...)` line** saying what the switch changes, e.g. `// Boss's Orders only once the board is set up`. The GUI shows only that one line as the description (a longer comment above it is not included), with the code line and the next one. If Prettier would wrap the `exp(...)` away from its comment, put it in a named constant inside the function that uses it (`const redCardHand = exp('alakRedCardHand6') ? 6 : 4;`). Before handing over, check that the switch changes games at all; one that never fires against the decks with a bot plan only wastes the owner's runs. In a ternary chain, end the line above with the comment instead (`: // what the next switch does`, as in `alakazam.ts`). Mentions inside comments are not counted as switches.
- **Read it where it decides, and last.** Auto-tune doesn't play again a game in which the bots never read the variant's switches (it is the baseline's game), and replays a game's moves up to the first read. So call `exp()` inside the function, at decision time, after the cheaper checks of the same `&&` (`if (lateGame && benchFull && exp('name'))`), never in a constant at the top of a file. In a strategy's data, use the condition `{ exp: () => exp('name') }`, last in its `all` (see `zekromWanted` in `nZoroark.ts`). A switch read when a module loads makes every game play again. The report's "Unchanged" column shows how many games each switch left alone.
- **Names:** short camelCase, unique across `src/`, descriptive (`bossAfterSetup`, not `test1`). Alternatives of one idea can share a stem (`bossA`, `bossB`, `bossC`). The GUI can turn several on at once (`a,b`), so switches should either combine sensibly or say in their comment that they exclude each other.
- **Check it builds and plays:** run `npm run check`, and a short self-play with the switch on: `EXP=name PAR_DECK="…" PAR_OPP="…" node scripts/tune-par.mjs 20 1000 10 smoke`.
- **Hand it over:** finish with a short "to run in the tune GUI" note: deck, opponents, which switches to set to Try or Always on, and a suggested number of games (300 to screen, 1000 to confirm a small difference).
- **When the owner settles one:** make the winner the plain code and delete the switch and its losing branch. Don't leave decided switches behind.
