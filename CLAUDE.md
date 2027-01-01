# CLAUDE.md

Pokémon TCG game in the browser, with a rules engine and bot opponents.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Vitest, single run (about 7s, about 560 tests) |
| `npm run check` | typecheck, then lint, then tests. Run before finishing a change |
| `npm run build` | typecheck, then `vite build` (about 6s) |
| `npm run smoke` | Headless Chromium plays the first turns of a game, also with the bot worker blocked. Needs `npx playwright install chromium` the first time. Output goes to `.smoke/` |
| `npm run build-cards` | `data/cards.json` (+ `card-extras.json`) → `src/cards/cards.json` |
| `npm run fetch-cards` / `fetch-card-extras` | Re-download card data into `data/` (network) |
| `PAR_DECK=… PAR_OPP=… node scripts/tune-par.mjs 300 1000 10 <label>` | Self-play: 300 games in 10 worker threads, written to `.tune/<label>.jsonl` (about 11s; 100 games about 4s). Builds `src/ai/tune/record.ts` with Vite into `.tune/build/` first, again only when `src/` changed. Also writes `<label>.trace.jsonl` (each game's moves and the switches read). `PAR_BASE=<label>` (a run of the same build with fewer switches on) copies the games the added switches can't change and replays the rest up to their first read; `PAR_VERIFY=1` checks that against whole games |
| `node scripts/audit.mjs <label> [<label> …] [--playouts 16] [--jobs 4]` | Which changes of a switch gain and which lose, from few games. Its total is rougher than 300 paired games (60 games: ±2 to ±4 points against ±1.2 to ±1.7 for `replyLookahead`), so confirm with `compare-par.mjs` (`src/ai/tune/audit.ts`). Needs a run of the current build with the switch on for one side: `EXP=<switch> PAR_SIDE=subject … node scripts/tune-par.mjs 20 1000 4 <label>`. Every play the switch changed is played on to the end of the game against the play it replaced, on the same guesses at the hidden cards; prints the win rate gained per game with its error, by kind of change, and the changes that lost the most. About 0.7 s per changed play and playout, divided by the threads |
| `node scripts/compare-par.mjs <labelA> <labelB>` | Paired comparison of two runs on the same seeds: the difference with its paired error at 100/200/300/500/1000 games. About half the error of comparing the two win rates, so screen a change at 200–300 games |
| `node scripts/slice-runner.mjs price\|verify <slice 1-5> "<deck>" "<opponents>" <switches> <folder>` / `merge price\|verify <folder>` | Cloud sessions only: one of 5 equal slices of a tuning batch, for one lead and four runner threads (`tuning-method` skill). `price`: 40 games an opponent, each switch with `audit.mjs`. `verify`: 300 paired games an opponent, all the switches together. `merge` puts the slices together |
| `node scripts/screen.mjs --target "Mega Excadrill"` | Screens the working tree against the last commit: 300 games on the target (stops if likely worse), then 1000 on each matchup with the paired verdict. Baselines are played once per commit in a git worktree and cached in `.tune/` |
| `nohup node scripts/auto-tune.mjs > .tune/auto.log 2>&1 &` | Owner-run (see "Experiment switches"). Unattended: plays each experiment switch (`src/ai/exp.ts`) against the baseline on each opponent, ranks them by paired verdict, writes `.tune/auto-report-*.md`. Deck, opponents, switches and games are set in the `SETTINGS` block at the top of the script |
| `npm run tune-gui` | Owner-run. Page at http://localhost:5179 for auto-tune: deck and opponent pickers, every `exp('…')` switch found in `src/` (Off / Try / Always on), start and stop, live log and reports. A run logs to `.tune/auto.log` and outlives the page, but stopping the server (Ctrl+C, kill, crash, even `kill -9`) stops it and its workers |
| `node scripts/replay.mjs <exported-log.txt> [turn] [--deck "N Zoroark"]` | Plays back a game exported from the board (its `Replay:` line) to the start of a turn, prints the position and what the current bot does from there, look-ahead included as in a live game |
| `node scripts/tune-digest.mjs <label> [--vs <earlier label>] [--top 8]` | Where to start reading a `tune-par.mjs` run (about 5s for 300 games): misplay counts per 100 games for both sides (`src/ai/tune/misplays.ts`), and the change from an earlier run with `--vs`. Also why the lost games were lost (one cause per game from the learned eval's win chance, `src/ai/tune/turningPoints.ts`), the lost games' most-flagged turns, and each lost game's turning point (the turn after which its win chance fell most, flagged or not), with the board, the moves and why the bot made each (`src/ai/why.ts`). Writes `.tune/<label>.digest.md` |
| `node scripts/card-uses.mjs <label> [<label> …]` | For a misplay review (`misplay-review` skill): what the deck used every card on over whole runs, one line per distinct use with example moves, so rare silly ones stand out. Energy by target, what each Trainer and Ability did, what was discarded for what, retreats, promotions, attacks. Judges nothing (`src/ai/tune/cardUses.ts`, about 2 s). Also in `.tune/<label>.uses.md` |
| `node scripts/deck-checks.mjs run <share>/<shares> <folder> --kinds <kind>,<kind>` / `merge <folder>` | The misplay checks (`src/ai/tune/misplays.ts`) on every deck with a plan, 20 games each against Mega Lucario, split by deck over cloud threads (`misplay-review` skill). `run` also writes every flagged turn of those kinds to read; `merge` prints flags per 100 games by deck. `compare <share> <folder before> <folder after>` writes the first turn each game was played differently on two commits: where a fix causes a new misplay. `1/1` plays all of them (about 3 minutes). `CHECK_OPP="N Zoroark" CHECK_GAMES=8` (on every call of a comparison) plays another opponent, for a change that only shows there |
| `node scripts/oracle.mjs <label> [--games 10] [--jobs 4] [--seeds 12] [--turns 3] [--score prizes\|eval] [--focus 2]` | Owner-run (see "The oracle is owner-run"). The blunder scan (`src/ai/tune/oracle.ts`, offline only) over a run's lost games: at each main-phase decision of the losing subject, every legal move is rolled out `--turns` turns by the bot on both sides on `--seeds` paired guesses at the hidden cards, and scored by Prize difference (`--score eval`: by the learned eval's win chance, `src/ai/evalModel.ts`, which also sees early turns). Writes `.tune/<label>.oracle.json`; the digest run after it lists the turns with the most regret, each with a puzzle suggestion. About 2 minutes per lost game per thread. `--focus N` judges only each lost game's N turning points (the turns after which the eval's win chance fell most): `--focus 1` about a fifth of the decisions, `--focus 2` about a third. Leads to check, not verdicts |
| `node scripts/tried.mjs <word> [<word> …]` / `--prune [days=14]` | What was tried before: searches the tuning notes and the measured code comments for an idea, rejected ones first. Run it before building a bot change (see "Don't try discarded ideas again"). `--prune` lists old rejections that were too close to call, to shorten or merge |
| `node scripts/prune-tune.mjs [--days 3] [--yes]` | Lists what in `.tune/` is older than `--days` (runs, traces, game dumps, other commits' baseline caches and worktrees) and deletes it with `--yes`. Keeps each run's `.summary.json` and `.digest.md`, the tune GUI's `auto.*` files and the builds. Permanent: dry-run first and ask before `--yes` |
| `node scripts/train-eval.mjs [games=300] [seed=5000] [jobs=8]` | Refits the learned eval (`src/ai/evalModel.ts`) on greedy self-play between the planned decks and rewrites `src/ai/evalWeights.json`; prints held-out accuracy and log-loss against the 7 raw counts alone. Run it after adding or changing a feature (1000 games: about 90 s) |
| `node scripts/pilot-train.mjs <label> [games] [seed] [key=value …]`, `python3 scripts/pilot-fit.py`, `pilot-pack.py`, `pilot-compare.py` | The self-taught pilot (`docs/ai/pilot.md`): plays its training games (at most 500 a batch, against every planned deck), fits its net (numpy), packs it into `src/ai/pilot/<deck>.json`, compares two batches on the same seeds. Files in `.tune/pilot/`. `deck="Dragapult" pilot=1` plays the bot as live games do |
| `node scripts/puzzle.mjs save --digest <label> --lead <n> --id <id>` / `run [--id <id>]` | Puzzles (`src/ai/puzzles/<deck>.json`): positions from real games with the move the bot must or must not make. `save` keeps a digest lead, a trace move (`--label --game --move`) or an exported log (`--log`) as an open puzzle. `run` reports all of them with what the bot plays and why. `npm test` checks the ones not marked `open` |
| `node scripts/missing-effects.mjs [--write]` | Lists the cards with no engine code, by group. `--write` drops built cards from `scripts/missing-effects.allow.json` and regenerates `docs/missing-effects-checklist.md`. `src/engine/coverage.test.ts` fails when a card has no code and isn't on the list, or is on it but built |
| `npm run sync` | Adds a placeholder entry to `src/opponents/ai-profiles.json` for each deck in `src/opponents/decks/` that lacks one |

`vite.config.ts` sets `isolate: false` for tests, so test files share module state in a worker. Don't depend on module-level mutable state in tests, and reset it if you touch any.

## Layout

- `src/engine/`: the pure rules engine. `actions.ts` holds the rules and the `applyAction` reducer. `types.ts` has the game state. `effects.ts` has Trainer and attack effects. `abilities.ts` has Abilities and activated Stadiums. Other files: `search.ts`, `choice.ts`, `passives.ts`, `lasting.ts`, `tools.ts`, `legendary.ts`, `damage.ts`, `status.ts`, `rng.ts`. `helpers.ts` imports nothing from the engine, so anything may use it. `testUtils.ts` has the test builders.
- `src/ai/`: the bot. `bot.ts` picks actions. `bot.worker.ts` and `botClient.ts` run it in a Web Worker (it falls back to the main thread); a second worker with the same script plays the tournament's other matches. `plan.ts`, `koPlan.ts`, `situation.ts`, `threat.ts`, `needs.ts`, `outcome.ts`, `moves.ts` and `conditions.ts` are the heuristics. `strategy/` holds the per-deck plans (one file per deck, listed in `decks.ts`; `general.ts` is the generic one, `validate.ts` checks plans). `rollout.ts` deals the cards the bot can't see again (`determinize`), for the blunder scan (`tune/oracle.ts`) and `lookahead.ts`. `lookahead.ts` (`docs/ai/lookahead.md`; always on in live games, `asLiveGame` in `bot.worker.ts`, and behind the `replyLookahead` switch in self-play, puzzles and the tournament's other matches) plays the opponent's reply out before a promotion, the turn's Energy, an attack and the end of the turn, and changes the play only on clear evidence, which `tune-digest.mjs` lists with the board. It makes a batch about 6 times slower with one side using it, so self-play leaves it out except for the confirmation run (see "Experiment switches"). Inside a rollout (`inRollout`) the bot leaves out its own look-aheads: give any new costly check in `bot.ts` the same way out. `seekLine.ts` searches a Slowking turn for a stacked Seek Inspiration and overrules a move that would lose it. `wall.ts` plays the whole turn of a wall deck (`wall` in the plan, only Crustle; `docs/ai/crustle.md`). `sneak.ts` plays the whole turn of the Dhelmise deck (`sneak` in the plan; `docs/ai/dhelmise.md`). `finderLoop.ts` plays the Tatsugiri and Subjugating Chains loop (`finderLoop` in the plan, only Mega Sharpedo; `docs/ai/mega-sharpedo.md`). `searchReach.ts` plays Cyrano or Ultra Ball first when its find attacks this turn (Mega Rayquaza, Basic Box). `buddyLines.ts` has what brings Ethan's Typhlosion its next Buddy Blast (who is promoted, recovery and Kieran in a Knock Out line). `keepHand.ts` tells whether the hand wins next turn, so that it isn't shuffled away. `energyCap.ts` holds a plan's limit on Energy per Pokémon (`energyCap`, only Ethan's Typhlosion). `pilot/` is the self-taught pilot (`docs/ai/pilot.md`, the live bot of Dragapult and Alakazam Dudunsparce: `TRAINED` in `pilot/lead.ts`, whose nets load when needed; self-play, tests and puzzles play the plan alone unless the `selfTaughtPilot` switch is on, which is no experiment to settle): it searches the turn for lines, judges them with a small net against the plan's and overrules it (`pilot/lead.ts`, before `greedyAction`). `legalMoves.ts` lists every legal move of a turn, for the look-ahead and the oracle. `why.ts` records why the bot made each move (`because(rule, move)`, `note(...)`), only in self-play; tag a new branch of `pickAction` with `because` so traces and puzzles show it. `puzzles/` holds the puzzle suite.
- `src/opponents/`: the bot decks. `OPPONENT_DECKS` has all of them; `SETTLED_DECKS` leaves out the decks on trial (`trialOf` in the plan: the same cards with a new bot; none now), for tournaments, tests and runs over all decks. To settle a trial, delete the losing deck's `.txt`, plan and `ai-profiles.json` entry.
- `src/index.css`: the shared look (`ui-panel`, `ui-btn-*`, `ui-tab`, `ui-chip`, `ui-tag-*`, `ui-select`, `ui-menu-item`) and the rules for text size and colour, in the comment at its top. Use these, `src/ui/PageHeader.tsx` and `src/ui/CloseButton.tsx` instead of styling a control again.
- `src/tournament/`: the tournaments. `bracket.ts` has the event (Swiss rounds and knockout as one list of rounds) and the bot-vs-bot games, `swiss.ts` the standings, pairings and cut seeds, `clock.ts` the player's match clock. `tournamentStore.ts` records the board's results and plays the other matches one game at a time in a worker (`owedGame`), saving each result by itself. The screens are `src/views/TournamentView.tsx` and `SwissEvent.tsx`.
- `src/history/`: the match history. `historyStore.ts` saves the game on the board when it ends (or, as unfinished, when it is discarded or a new battle replaces it), `historyDb.ts` stores it in IndexedDB, `gameRecord.ts` has the record, the win rates and the export file. The screen is `src/views/HistoryView.tsx`.
- `src/store/`: `gameStore.ts` runs the game on the board and saves decks. `savedGame.ts` keeps the unfinished game in localStorage as its recording, one slot for a battle and one for a tournament game (`battleDecks.match`), and rebuilds it to resume (`src/ui/UnfinishedGame.tsx`).
- `data/`: raw card inputs. `cards.json`, `card-extras.json` and `tcgdex-sets.json` are tracked. `*.db*` and `*.failures.json` are git-ignored.

## Engine conventions

- Effects are keyed by card **name** (`'Cyrano'`, `'Genesect ex|Protect Charge'` for `card|attack`), so every printing shares one implementation.
- The engine is pure and deterministic: state in, state out, with randomness from `rng.ts`. Don't use `Math.random` in the engine.
- Player decisions in the middle of an effect are pending states (`PendingSearch`, `PendingChoice`, `pendingConfirm`). A choice can belong to either player (`PendingChoice.player`), and the turn passes only after it is answered.
- New card effects go in `src/engine/cards/<group>.ts` (an `EffectModule`, listed in `cards/registry.ts`), not in `effects.ts`. Keys are the same as in the old registries, and a duplicate key throws.
- Before adding a card effect, read `docs/effects-cookbook.md`. It lists which mechanism to use for each kind of effect. If a card needs a mechanism that doesn't exist, record it in the "missing features" table in `docs/card-effects.md` instead of bending an existing one.
- Every new bot choice must give a legal answer. Bot-vs-bot tests (`games.test.ts`, `gamesPlans*.test.ts`, `plan.test.ts`) play whole games and fail on any action the engine rejects. Run them after engine or bot changes.
- New effects need tests next to them (`effects.test.ts` and similar), built with the helpers in `engine/testUtils.ts`.
- Keep the test count low. Test files import `describe` and `it` from `src/testGroup.ts`, which runs all the `it`s of a `describe` as one test (a failure names the check). For a table of cards use `eachRow(rows, body)` from `src/eachRow.ts` inside one `it`, not `it.each`. A `describe` that needs `beforeEach`/`afterEach` keeps vitest's own `describe`/`it`. Whole bot-vs-bot games are the slow part: add a game only when a new case needs it.

## Never test with a deck that has no custom AI

Owner rule, repeated many times: never play test games with a deck that has no custom AI (its own bot plan), neither as the deck being tested nor as an opponent. It covers every batch of bot games: tuning, matchup checks, standings, round robins, smoke checks of a switch. "All decks" means all decks with a plan. Leave the others out before you start, and don't list them in results.

`hasCustomPlan` in `src/ai/strategy/decks.ts` says which decks have one (on 2026-12-24 all but Mega Garchomp Z). `tune-par.mjs`, `auto-tune.mjs`, `screen.mjs`, `audit.mjs`, `oracle.mjs`, `slice-runner.mjs`, `deck-checks.mjs`, the tune GUI and the self-play code itself (`playTraced`) refuse a deck without one. Don't work around the refusal, and call `requirePlans` (`scripts/planned-decks.mjs`) or `requireCustomPlans` first in any new script that plays bot games. The legality tests in `npm test` are the one exception: they play every deck to check that the engine accepts the bot's moves, not to measure anything.

## Don't try discarded ideas again

Owner rule (2026-12-24). It covers every bot change: a plan edit, a shared rule, an experiment switch, a fix from a game log.

1. Pull `main` first, so the notes of other sessions are in: several often tune on the same day.
2. Before writing any code, run `node scripts/tried.mjs <words>` with two or three wordings, and read "Ideas that keep coming back"
   in `docs/ai/shared-switches.md`. Results from other decks count.
3. If the idea was rejected, drop it. Try it again only when you can name what is different now (the rule it lost to is gone, the
   position is narrower), and write that in the note. "The error was large" is not a difference. An owner's request always goes
   ahead: tell them first what was measured.
4. Write down every idea you drop, in the same commit as the session's other notes, as a table row with a `Kept` column that starts
   with "yes" or "no": `tried.mjs` reads the verdict there. An idea rejected in a second deck also gets its row in
   `shared-switches.md`.

## Experiment switches (for the tune GUI)

**The owner runs the tuning; agents manage the switches.** The owner runs self-play with `npm run tune-gui`, which lists every `exp('name')` call in `src/` as a switch they can try. Agents don't start tuning runs (`tune-gui`, `auto-tune.mjs`, `screen.mjs`, or `tune-par.mjs` / `compare-par.mjs` beyond the 20-game smoke check in the `exp-switches` skill) unless the owner asks for one in that conversation. They use a lot of CPU and the owner reads the results in the GUI.

**The oracle is owner-run.** Agents never start `scripts/oracle.mjs` unless the owner explicitly tells them to in that conversation. Even then, before starting it, say what it will cost and ask again: the threads it takes (`--jobs`, each a full core), the games, and an estimate of how long it runs (about 2 minutes per lost game per thread with the Prize score, about 2.5 with `--score eval`; a long game takes up to 5; with `--focus 2` about a third of that, `--focus 1` about a fifth). Start it only after the owner confirms that estimate.

When a question needs measuring, add or adjust the switches and end with a reminder for the owner to run them, naming the switches, the deck and the opponents to pick.

**Never run 300 games with the look-ahead on, and don't offer or suggest it** (owner rule, 2026-12-22). A smaller look-ahead run happens only when the owner asks for one. Live games always use the reply look-ahead (`lookahead.ts`); self-play leaves it out for speed. So judge a switch without it, and say in the report that the result is without the look-ahead. If the owner asks for a small check as live games play it, run it with `replyLookahead` on for both sides in the baseline and the variant: "Always on" in the GUI, started without `PAR_SIDE=subject`. Keep the winner unless the confirmation run measures it worse; if the gain is gone, the look-ahead already covers it, and the owner decides whether the rule is worth keeping. Such runs take 10 to 14 times as long as plain ones (measured). This matters most for promotions and for Trainers played before attacking, attaching or ending the turn. `replyLookahead` itself is not a switch to settle or remove.

**Baseline AIs:** when the owner names no opponents, test against Mega Lucario and Mega Excadrill (pick both as opponents, and as decks where the change is deck-agnostic). When the owner names opponents or a matchup, use only those and leave the baseline AIs out.

Agents do the rest: adding switches, keeping their comments accurate, reading reports the owner points them to (`.tune/auto-report-*.md`), and removing switches once decided. When you write a bot strategy change whose effect on win rate isn't certain, put it behind a switch so it shows up in the GUI. Follow the `exp-switches` skill (`.claude/skills/exp-switches/SKILL.md`) for how to write, check, hand over and remove a switch.

## Docs

- `docs/roadmap.md`: the features the owner wants next, in order.
- `docs/ai/n-zoroark-alt.md`: a second N Zoroark plan, off by default (`zoroAltPlan`), and what was tried for it.
- `docs/ai/pilot.md`: the self-taught pilot (Dragapult, Alakazam Dudunsparce): how it plays, what was measured and tried. `docs/ai/pilot-new-deck.md`: how to train one for another deck, step by step.
- `docs/effects-cookbook.md`: how to add an effect with the existing pieces.
- `docs/missing-effects-checklist.md`: the cards still without code, by group (generated; none left as of 2026-12-22).
- `docs/card-effects.md`: how effects with several steps behave (prompts, lasting effects, triggers), and the features still missing (none now).
- `docs/ai/<deck>.md`: each deck's plan, what was tried and what was kept. Their win rates are from the day they were measured; current ones are only in `docs/ai/tournament-standings.md`.
- `docs/ai/shared-switches.md`: what was settled across decks, with the ideas that keep coming back.
- Obvious misplays (reviewing a deck, or a tester's report): use the `misplay-review` skill (`.claude/skills/misplay-review/SKILL.md`), before tuning.
- Tuning a bot: use the `tuning-method` skill (`.claude/skills/tuning-method/SKILL.md`): read small batches game by game, fix the misplays, then verify with a 300-game paired batch.
- `docs/ai/bot-improvement-ideas.md`: open ideas for finding misplays and measuring changes faster, and how the oracle and the learned eval were built.
- `docs/rules/rulings.md`: every ruling beyond the rulebook (owner decisions, compendium rulings), with sources. Add new rulings there.
- `docs/rules/rulebook-summary.md`: summary of the rules. `asc_rulebook_en.pdf` is the full rulebook (git-ignored, local only).
- `docs/reference/tcgmasters-card-list.tsv`: the card list `npm run fetch-cards` reads.

## Git

Work on `main` only (owner rule, 2026-12-22): commit and push there, even when a session's setup names another branch. Don't create feature branches or pull requests unless the owner asks.

## Notes

- Strict TS with `noUnusedLocals` and `noUnusedParameters`: unused names fail the build.
- Rulings come from the rulebook and from official sources such as the Pokégym compendium. Record each one in `docs/rules/rulings.md` with its source.
- Files named `*:Zone.Identifier` are WSL download artifacts and are ignored by git. Never commit them.
- `public/sw.js` is a service worker. Smoke tests block it so requests go through Playwright.
