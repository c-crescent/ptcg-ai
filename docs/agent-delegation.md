# Delegating work to subagents

Agents working in this repo split work by model tier. The lead agent writes the briefs and reviews everything, and the cheaper models do the bulk of the work.

| Tier | Model | Does |
|---|---|---|
| Lead | Opus (the main session) | Picks the task, writes precise briefs, reviews every diff, makes rulings and bot-strategy calls, decides what gets committed |
| Builders | Sonnet subagents | Code changes from a brief: card effects per `docs/effects-cookbook.md`, their tests, bot choice code, fixing `npm run check` failures, adding `exp()` switches |
| Runners | Haiku subagents | Read-only and mechanical jobs: finding code and cards, running `npm run check`, the 20-game smoke `tune-par` run, `scripts/missing-effects.mjs`, summarising test output and `.tune/auto-report-*.md` |

## Routine for one task

Example: one effects batch.

1. **Haiku:** list the batch's cards (`docs/effects-batches.md`, `docs/missing-effects-checklist.md`) and find similar effects that already exist.
2. **Lead:** group the cards, choose the mechanism for each, and write one brief per group. Flag the cards that need a ruling or a missing feature.
3. **Sonnet** (in parallel, each with `isolation: "worktree"`): build the effects and tests in `src/engine/cards/<group>.ts`.
4. **Lead:** review each diff for rules accuracy, cookbook conventions, test count (`testGroup`/`eachRow`) and legal bot answers. Send fixes back to the same agent with SendMessage.
5. **Haiku:** run `npm run check`, the bot-vs-bot tests and `missing-effects.mjs --write`. Report only the failures.
6. **Lead:** merge the work, record new rulings in `docs/rules/rulings.md`, then commit and push.

## Testing while building

The full `npm run check` takes about 15 seconds because of the bot-vs-bot games. Builders don't rerun it after every fix:

1. **While building:** run only the related test files (`npx vitest run src/engine/<name>.test.ts …`) and `npm run typecheck`.
2. **At the end:** run `npm run check` once in full, with the bot-vs-bot games included. Fix what fails and run it again until it passes.
3. **Never skip, disable or loosen a test to get a pass.** The lead commits only after a full pass.

Put this routine in every builder brief.

## Rules

- Briefs must stand alone. Name the files, the mechanism, the tests expected and the commands to run, and point the agent to `CLAUDE.md`.
- Subagents never start tuning runs (only the 20-game smoke check), never push, and never open PRs.
- When a subagent's output fails review twice, the lead fixes it directly.
- The lead reviews every diff before it is committed. Subagent reports are not accepted on trust.
