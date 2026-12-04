# CLAUDE.md

Pokémon TCG game in the browser, with a rules engine and bot opponents. React 18 + TypeScript (strict) + Vite + Tailwind + Zustand + Zod. Tests are Vitest in a Node environment.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm test` | Vitest, single run (about 7s, about 400 tests) |
| `npx vitest run src/engine/effects.test.ts` | One test file |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run check` | typecheck, then lint, then tests. Run before finishing a change |
| `npm run build` | typecheck, then `vite build` (about 6s) |
| `npm run smoke` | Headless Chromium plays the first turns of a game, also with the bot worker blocked. Needs `npx playwright install chromium` the first time. Output goes to `.smoke/` |
| `npm run build-cards` | `data/cards.json` (+ `card-extras.json`) → `src/cards/cards.json` |
| `npm run fetch-cards` / `fetch-card-extras` | Re-download card data into `data/` (network) |
| `PAR_DECK=… PAR_OPP=… node scripts/tune-par.mjs 300 1000 10 <label>` | Self-play: 300 games in 10 worker threads, written to `.tune/<label>.jsonl` (about 11s; 100 games about 4s). Builds `src/ai/tune/record.ts` with Vite into `.tune/build/` first, again only when `src/` changed |
| `node scripts/compare-par.mjs <labelA> <labelB>` | Paired comparison of two runs on the same seeds: the difference with its paired error at 100/200/300/500/1000 games. About half the error of comparing the two win rates, so screen a change at 200–300 games |
| `node scripts/screen.mjs --target "Mega Excadrill"` | Screens the working tree against the last commit: 300 games on the target (stops if likely worse), then 1000 on each matchup with the paired verdict. Baselines are played once per commit in a git worktree and cached in `.tune/` |
| `nohup node scripts/auto-tune.mjs > .tune/auto.log 2>&1 &` | Owner-run (see "Experiment switches"). Unattended: plays each experiment switch (`src/ai/exp.ts`) against the baseline on each opponent, ranks them by paired verdict, writes `.tune/auto-report-*.md`. Deck, opponents, switches and games are set in the `SETTINGS` block at the top of the script |
| `npm run tune-gui` | Owner-run. Page at http://localhost:5179 for auto-tune: deck and opponent pickers, every `exp('…')` switch found in `src/` (Off / Try / Always on), start and stop, live log and reports. A run logs to `.tune/auto.log` and outlives the page, but stopping the server (Ctrl+C, kill, crash, even `kill -9`) stops it and its workers |
| `node scripts/replay.mjs <exported-log.txt> [turn]` | Plays back a game exported from the board (its `Replay:` line) to the start of a turn, prints the position and what the current bot does from there |
| `node scripts/missing-effects.mjs [--write]` | Lists the cards with no engine code, by group. `--write` drops built cards from `scripts/missing-effects.allow.json` and regenerates `docs/missing-effects-checklist.md`. `src/engine/coverage.test.ts` fails when a card has no code and isn't on the list, or is on it but built |
| `npm run sync` | Adds a placeholder entry to `src/opponents/ai-profiles.json` for each deck in `src/opponents/decks/` that lacks one |

`vite.config.ts` sets `isolate: false` for tests, so test files share module state in a worker. Don't depend on module-level mutable state in tests, and reset it if you touch any.

## Layout

- `src/engine/`: the pure rules engine. `actions.ts` holds the rules and the `applyAction` reducer. `types.ts` has the game state. `effects.ts` has Trainer and attack effects. `abilities.ts` has Abilities and activated Stadiums. Other files: `search.ts`, `choice.ts`, `passives.ts`, `lasting.ts`, `tools.ts`, `legendary.ts`, `damage.ts`, `status.ts`, `rng.ts`. `helpers.ts` imports nothing from the engine, so anything may use it. `testUtils.ts` has the test builders.
- `src/ai/`: the bot. `bot.ts` picks actions. `bot.worker.ts` and `botClient.ts` run it in a Web Worker (it falls back to the main thread). `plan.ts`, `koPlan.ts`, `situation.ts`, `threat.ts`, `needs.ts`, `outcome.ts`, `moves.ts` and `conditions.ts` are the heuristics. `strategy/` holds the per-deck plans (`megaLucario.ts` is the only deck-specific one so far, `general.ts` is the generic one, `validate.ts` checks plans).
- `src/opponents/`: the 11 opponent decks as `decks/*.txt` plus `ai-profiles.json`.
- `src/cards/`: card data (generated `cards.json`), deck-list parsing, deck rules, images.
- `src/store/gameStore.ts`: Zustand store joining the engine, the bot and the UI.
- `src/views/`, `src/ui/`: React views, drag and drop, animation queue, badges.
- `data/`: raw card inputs. `cards.json`, `card-extras.json` and `tcgdex-sets.json` are tracked. `*.db*` and `*.failures.json` are git-ignored.
- `docs/`: see below.

## Engine conventions

- Effects are keyed by card **name** (`'Cyrano'`, `'Genesect ex|Protect Charge'` for `card|attack`), so every printing shares one implementation.
- The engine is pure and deterministic: state in, state out, with randomness from `rng.ts`. Don't use `Math.random` in the engine.
- Player decisions in the middle of an effect are pending states (`PendingSearch`, `PendingChoice`, `pendingConfirm`). A choice can belong to either player (`PendingChoice.player`), and the turn passes only after it is answered.
- New card effects go in `src/engine/cards/<group>.ts` (an `EffectModule`, listed in `cards/registry.ts`), not in `effects.ts`. Keys are the same as in the old registries, and a duplicate key throws.
- Before adding a card effect, read `docs/effects-cookbook.md`. It lists which mechanism to use for each kind of effect. If a card needs a mechanism that doesn't exist, record it in the "missing features" table in `docs/card-effects.md` instead of bending an existing one.
- Every new bot choice must give a legal answer. Bot-vs-bot tests (`games.test.ts`, `plan.test.ts`, `megaLucario.test.ts`) play whole games and fail on any action the engine rejects. Run them after engine or bot changes.
- New effects need tests next to them (`effects.test.ts` and similar), built with the helpers in `engine/testUtils.ts`.
- Keep the test count low. Test files import `describe` and `it` from `src/testGroup.ts`, which runs all the `it`s of a `describe` as one test (a failure names the check). For a table of cards use `eachRow(rows, body)` from `src/eachRow.ts` inside one `it`, not `it.each`. A `describe` that needs `beforeEach`/`afterEach` keeps vitest's own `describe`/`it`. Whole bot-vs-bot games are the slow part: add a game only when a new case needs it.

## Experiment switches (for the tune GUI)

**The owner runs the tuning; agents manage the switches.** The owner runs self-play with `npm run tune-gui`, which lists every `exp('name')` call in `src/` as a switch they can try. Agents don't start tuning runs (`tune-gui`, `auto-tune.mjs`, `screen.mjs`, or `tune-par.mjs` / `compare-par.mjs` beyond the 20-game smoke check below) unless the owner asks for one in that conversation. They use a lot of CPU and the owner reads the results in the GUI. When a question needs measuring, add or adjust the switches and end with a reminder for the owner to run them, naming the switches, the deck and the opponents to pick.

Agents do the rest: adding switches, keeping their comments accurate, reading reports the owner points them to (`.tune/auto-report-*.md`), and removing switches once decided. When you write a bot strategy change whose effect on win rate isn't certain, put it behind a switch so it shows up in the GUI:

- **Off is the committed behaviour.** `exp('name')` is false unless the switch is on, so the code with it off must play exactly as before. Put the new behaviour in the `true` branch.
- **Put it in the deck's strategy file** (`src/ai/strategy/<deck>.ts`, the file with `deck: '…'`). The GUI lists it under that deck. A switch in shared code (`bot.ts`, `plan.ts`, …) is listed for every deck.
- **Write a one-line `//` comment on the line directly above the `exp(...)` line** saying what the switch changes, e.g. `// Boss's Orders only once the board is set up`. The GUI shows only that one line as the description (a longer comment above it is not included), with the code line and the next one. If Prettier would wrap the `exp(...)` away from its comment, put it in a named constant (`const RED_CARD_HAND = exp('alakRedCardHand6') ? 6 : 4;`). Before handing over, check that the switch changes games at all; one that never fires against the decks with a bot plan only wastes the owner's runs. In a ternary chain, end the line above with the comment instead (`: // what the next switch does`, as in `alakazam.ts`). Mentions inside comments are not counted as switches.
- **Names:** short camelCase, unique across `src/`, descriptive (`bossAfterSetup`, not `test1`). Alternatives of one idea can share a stem (`bossA`, `bossB`, `bossC`). The GUI can turn several on at once (`a,b`), so switches should either combine sensibly or say in their comment that they exclude each other.
- **Check it builds and plays:** run `npm run check`, and a short self-play with the switch on: `EXP=name PAR_DECK="…" PAR_OPP="…" node scripts/tune-par.mjs 20 1000 10 smoke`.
- **Hand it over:** finish with a short "to run in the tune GUI" note: deck, opponents, which switches to set to Try or Always on, and a suggested number of games (300 to screen, 1000 to confirm a small difference).
- **When the owner settles one:** make the winner the plain code and delete the switch and its losing branch. Don't leave decided switches behind.

## Docs

- `docs/agent-delegation.md`: how to split work between the lead agent (Opus) and Sonnet/Haiku subagents. Follow it for any multi-step task.
- `docs/effects-cookbook.md`: how to add an effect with the existing pieces.
- `docs/effects-batches.md`: the plan for the cards still without code (batches N–X), and the routine for one batch. `docs/missing-effects-checklist.md` lists those cards by group.
- `docs/card-effects.md`: effect status per opponent deck, and the features that were missing.
- `docs/rules/rulings.md`: every ruling beyond the rulebook (owner decisions, compendium rulings), with sources. Add new rulings there.
- `docs/unimplemented-effects.md`: scan of effects without code. All 78 are built as of 2026-12-01.
- `docs/rules/rulebook-summary.md`: summary of the rules. `asc_rulebook_en.pdf` is the full rulebook (git-ignored, local only).
- `docs/reference/`: notes on another engine's hooks and its card list, for reference.

## Notes

- Strict TS with `noUnusedLocals` and `noUnusedParameters`: unused names fail the build.
- Rulings come from the rulebook and from official sources such as the Pokégym compendium. Record each one in `docs/rules/rulings.md` with its source.
- Files named `*:Zone.Identifier` are WSL download artifacts and are ignored by git. Never commit them.
- `public/sw.js` is a service worker. Smoke tests block it so requests go through Playwright.
