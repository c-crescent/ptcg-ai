# Dragapult vs Mega Lucario: push to 60% (progress log)

Goal (the user, 2026-12-02): get Dragapult to a 60% win rate against Mega Lucario in bot-vs-bot play. Lucario's
bot is left as it is; only Dragapult's play changes. The user's guidance during the run: experiment freely and
let large samples decide (earlier rules can be rewritten if the numbers say so), think long-term (Dragapult
excels at long games), and look at subversive plays and hand disruption against aggressive decks.

## Method

- `node scripts/tune-par.mjs <n> <seed> 4 <label>` plays n games in 4 processes (same seating and seeds as
  `harness.playGame`: half going first, seats alternating) and writes each game to `.tune/<label>.jsonl`.
- `node scripts/tune-compare.mjs <base> <variant>` compares two runs over the same seeds game by game. The games
  are deterministic, so only games in which a changed decision came up can differ, and the paired difference
  (games flipped to a win minus games flipped to a loss) has a much smaller standard error than two separate win
  rates.
- Experiments are switched on with `EXP=name1,name2` (`src/ai/exp.ts`), so the committed behaviour doesn't
  change until a variant is adopted.
- Dev seeds: 100000+, 4000 games per experiment (about 3.5 minutes). The final check is on held-out seeds
  (300000+), never used for tuning.

## Log

| Step | Win % (n=4000, dev seeds) | Paired diff vs base | Kept |
|---|---|---|---|
| Baseline (main as merged, b3243e7) | 51.1 ± 0.8 (54.5 first / 47.8 second) | | |

## Analysis notes

Baseline, 2000 games (seed 100000):
- No Phantom Dive in the whole game: 22% of games, 1.4% of them won. First Phantom Dive on Dragapult's own turn
  3: 81% won (29% of games); turn 4: 62%; turn 5: 54%; later: 35-52%.
- Prizes Lucario takes per game: Budew 0.68 Knock Outs, Drakloak 0.50, Dragapult ex 0.48, Dreepy 0.46,
  Fezandipiti ex 0.27, Meowth ex 0.27, Munkidori 0.20, Dunsparce 0.11.
- What Dragapult Knocks Out per game: Riolu 0.80, Solrock 0.61, Makuhita 0.55, Mega Lucario ex 0.46,
  Lunatone 0.29, Meowth ex 0.15, Shaymin 0.08. No Mega Lucario ex Knocked Out: 56% of games, 30% won.
