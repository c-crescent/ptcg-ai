# Training a self-taught pilot for another deck

The step-by-step process, written for an agent starting cold (2026-12-31). Read `pilot.md` first: how the pilot plays, how it learned,
what was measured and what was tried and dropped.

**Where it stands.** Three decks have one: Gholdengo Lunatone (ASC), 70.7 → 82.1 % (+11.3 ± 2.3, 468 games); Dragapult, 46.5 → 57.5 % (+11.0 ± 1.8, 972 paired games), and Alakazam Dudunsparce, 43.2 → 60.7 %
(+17.5 ± 2.6, 486 games), trained with exactly the steps below in one try (2027-01-01).

**In one paragraph.** The deck's plan (the "old bot") plays games. A first net (`w1`) learns from their results how likely a position is to
win. A second net learns which end of a turn is best, by comparing the end the old bot chose with others it could have reached, each graded by playing
out the opponent's reply and asking `w1`. In play, a search uses the second net to find up to 4 other lines for the turn, compares them with the
old bot's on up to 12 guesses at the hidden cards, and overrules the old bot only on clear evidence.

## Rules that apply

- **At most 500 games a batch** (owner, for this work). The script refuses more. 486 = 27 for each of the 18 opponents.
- Never play with a deck without a plan of its own (`requireCustomPlans` refuses it). Trial decks (`trialOf`) are never opponents.
- Don't change the deck list. A net is tied to it: after a change to the list, train again.
- No look-ahead runs, and say in the report that results are without it. Never start `oracle.mjs`.
- Batches take all 4 cores: get the owner's go-ahead for the deck, and don't run two at once on one machine.
- Ideas dropped on the way go in the "What was tried" table of `pilot.md`, with a `Kept` column.

## An ASC deck: start here

The ASC format's ten decks (`asc-decks.md`) go through the same steps with one script. Gholdengo Lunatone was the first and is the benchmark:
its games, seeds and results by opponent are in `gholdengo-lunatone.md`. Compare your deck with it on the same numbers.

1. **Pull `main`**, and `npm ci` in a fresh session.
2. **Fix the plan first.** The pilot learns from the plan's games and keeps most of its moves. Ask whether the owner gave a game plan for
   the deck, write it into `docs/ai/<deck>.md`, and compare the deck's plan file with it. Then read 4 to 8 games:
   `PAR_DECK="$D" PAR_OPP="Raging Bolt Ogerpon" node scripts/tune-par.mjs 4 7100 4 <label>` plays them,
   `DUMP=<label> DUMP_GAMES=0,1,2,3 npx vitest run src/ai/tune/dumpgames.test.ts` writes each as text to `.tune/<label>-<n>.txt`, and
   `node scripts/card-uses.mjs <label>` lists what every card was used on. Read games against two or three different opponents.
   Fix what is clearly silly, then compare old and new on seed 640000, 468 games each
   (about 2½ minutes), with `pilot-compare.py`. Small steps of this kind are often level; keep those that follow the owner's plan.
3. **Commit and push the plan.** Don't change the plan, the shared bot or the deck list after that: the net is tied to them.
   If a change alters how *other* decks play, tell the coordinator before pushing: other threads are measuring against those decks.
4. **Train and test**, all in one:

   ```bash
   nohup node scripts/pilot-build.mjs "$D" <prefix> > /dev/null 2>&1 &      # follow .tune/pilot/<prefix>.log
   ```

   It plays steps 1 to 8 below, keeps what is there when it is started again, plays up to three graded batches until the net is clearly better than
   the old bot, and stops with the reason when it isn't, when the quick test gains less than 3 points, or when a kind of move clearly loses (step 6).
   `to=checks` stops before the final test. In a cloud session, stay in the turn while it runs: what is left running after your reply
   is stopped.
5. **Ship it** (below), write the results down, push.

What differs from the steps below:

- **Opponents are the other nine ASC decks only**, never a Delta Reign deck. The scripts see to it (`opponentsOf`).
- **468 games a batch**, 52 an opponent: every opponent equally often, from both seats, going first and second.
- **A pilot is one file.** `src/ai/pilot/asc/<Deck> (New).json` puts the deck on trial: its list, plan and place in the Play menu follow
  from the name (`ascNets.ts`), with no list to edit, so ten threads don't collide. `<Deck>.json` makes it the deck's own bot.
  When the final test is clear (+5 points or more), rename it in the same commit: the owner's format has ten decks, not eleven, and a file is easy
  to take back (as for Gholdengo Lunatone). In between, leave it on trial and ask. To drop it, delete the file.
- **Lines have to beat the real plan**, not its quick version (`usual` in `pilot/lead.ts`; the two Delta Reign decks still use the quick one).
- **Final tests:** 670000 first. If you change something because of that result, test again on 680000, then 690000: never twice on one seed.
  The script plays only the first; the others are step 8's commands.
- **The badge:** a deck shows none until it is really tuned (owner: anything else is dishonest). Delete the deck's line from `UNTUNED` in
  `src/ai/strategy/asc/index.ts` in the commit that ships its tuned bot, and not before.
- Notes go in the deck's own `docs/ai/<deck>.md`, not in `pilot.md`.

## Choosing the deck

Prefer decks low in `tournament-standings.md` whose turns hold many choices: Mega Lucario, Mega Rayquaza. Look out for:

| Deck | Why it needs care |
|---|---|
| Crustle, Dhelmise | `wall.ts` and `sneak.ts` play their whole turn, and they rank 1st and 3rd. Leave for last |
| Rocket's Honchkrow, Ethan's Typhlosion, Mega Venusaur | Shared code asks for them **by name** (`plan.deck === …` in `bot.ts`, `rocket.ts`, `koPlan.ts`, `buddyLines.ts`). Under the name "… (New)" they would lose those rules without an error. Make the checks accept the trial first (`trialOf`) |
| Basic Box, Hydrapple Meganium, Mega Excadrill, Mega Lopunny, Mega Sharpedo | Their plan can change during a game (`later`). `pilotLead` finds the net by `planFor(…).deck`: check that it holds for the later plan too, or use `state.deckNames?.[me]` |

Check again before starting: `grep -rnE "\.deck *(===|!==)" src/ai --include=*.ts`.

## The steps

Replace `$D`. Files go to `.tune/pilot/` (git-ignored, lost with a cloud session), so give each deck its own prefix. Times are Dragapult's on 4 cores.
Run batches in the background with a log; each prints a line every 48 games.

### 1. The old bot's games (about 17 minutes)

```bash
D="Mega Lucario"; P=luc
for i in 1 2 3 4 5 6; do node scripts/pilot-train.mjs ${P}_c$i 486 $((610000+i*1000)) deck="$D" quick=1 random=0.015 by=0; done
node scripts/pilot-train.mjs ${P}_b1 486 601000 deck="$D" quick=1 lessons=12 random=0.01
```

`c1`–`c6` teach from results; `b1` also records 12 other ends of each turn. `quick=1` leaves out the opponent's slowest checks. `random` makes some moves
at random, so that the net sees more than the plan's own positions. A game that prints `rejected …` is left out; if there is more than one or two, it is an
engine or bot bug: look into it (Dragapult had one in thousands, seed 601425, never looked into).

### 2. The first two nets (a few minutes)

```bash
C="${P}_c1 ${P}_c2 ${P}_c3 ${P}_c4 ${P}_c5 ${P}_c6"
python3 scripts/pilot-fit.py .tune/pilot/${P}_w1.json $C ${P}_b1 --rank 0 --h1 32 --l2 0.3 --epochs 6
python3 scripts/pilot-fit.py .tune/pilot/${P}_m1.json ${P}_b1
```

- `w1` judges positions. Its held-out log-loss must be far below the constant's (Dragapult: 0.411 against 0.679).
- `m1` only finds other turn ends to grade in step 3. (Dragapult's finder had two more batches of copying the old bot, about 22 minutes.
  Alakazam did without.)

### 3. Graded turns (about 13 minutes)

```bash
node scripts/pilot-train.mjs ${P}_d1 486 621000 deck="$D" net=.tune/pilot/${P}_m1.json worth=.tune/pilot/${P}_w1.json \
  watch=1 lessons=6 grade=2 worlds=1 nodes=250 width=5 quick=1 random=0.02 by=0
```

The old bot plays (`watch=1`). For each turn, 6 other ends are played on through the opponent's reply on 2 guesses, and `w1` grades them.
**This step made the difference.** Everything without it stopped at about 25 %.

### 4. The net that plays (about 8 minutes)

```bash
python3 scripts/pilot-fit.py .tune/pilot/${P}_n1.json $C ${P}_b1 ${P}_d1 --result 0.3 --grade 1 --h1 64 --l2 0.3
```

Read `worth lost … points a turn (the player …)` in the held-out line. The net must lose clearly less than the player, which is the old bot (Dragapult:
3.0 against 3.7 with one graded batch, 2.6 against 4.3 with four). If it doesn't, don't go on: play another graded batch
(`d2`, seed 622000, with `net=` this net) and fit again.

### 5. Quick test, 144 games (about 15 minutes)

```bash
AS="net=.tune/pilot/${P}_n1.json worth=.tune/pilot/${P}_n1.json ahead=0 worlds=1 nodes=300 width=6 margin=0.01 sure=1.5"
node scripts/pilot-train.mjs ${P}_q0 144 660000 deck="$D"
node scripts/pilot-train.mjs ${P}_q1 144 660000 deck="$D" $AS
python3 scripts/pilot-compare.py ${P}_q0 ${P}_q1
```

The same net goes in as `net` and `worth`, and `ahead=0`: the reply is already in the net. The error is about ±4.5 points at this size, so it only
sorts out clear failures. Below about +3, stop and look at the net; above it, go on. Tune only on these seeds (660000+).

**Not with `quick=1`**: that makes the deck's own plan quick too, and a pilot can beat the quick plan and lose to the real one. Gholdengo
Lunatone's was +7.6 ± 4.7 that way and −3.0 ± 2.6 in the final test.

### 6. Which of its changes gain? 72 games (about 20 minutes)

```bash
node scripts/pilot-train.mjs ${P}_a1 72 661000 deck="$D" $AS audit=4
python3 scripts/pilot-checks.py ${P}_a1
```

Every line the pilot played instead of the plan's is played to the end of the game, and so is the plan's. The table says by kind of move what
the net claimed and what it really gained. **A net can be wrong about one kind of move again and again**, and the search finds exactly those:
a third of Gholdengo's changes added a Fighting Energy, each claimed 5.2 points and lost 4.8 ± 1.4. Look for rows of 20 lines or more that lose
by more than 2.5 errors (the script names them); a few smaller rows lose by chance. Then:

- Leave that kind of move out of the lines, as narrowly as the reason allows: `skips` in `pilot/search.ts`, as `wastesFuel` in `fuel.ts` does.
  The net needs no new training.
- If you can't say why the move is bad, don't block it: play another graded batch instead.

### 7. Ship it as a trial deck

1. `python3 scripts/pilot-pack.py .tune/pilot/${P}_n1.json src/ai/pilot/<deck>.json` (about 380 KB; one byte a weight).
2. Copy `src/opponents/decks/<Deck>.txt` to `<Deck> (New).txt` and run `npm run sync`.
3. In the deck's plan file, export `{ ...plan, deck: '<Deck> (New)', trialOf: '<Deck>' }` and list it in `strategy/decks.ts`.
   `trialOf` keeps it out of tournaments, whole-game tests and runs over all decks.
4. In `src/ai/pilot/lead.ts`, add `() => import('./<deck>.json')` to `TRAINED` under the trial's name.
5. In `pilot.test.ts`, check that the two lists are the same and that the trial isn't in `SETTLED_DECKS`.

The net is loaded only when its deck plays: `TRAINED` holds an `import()` for each. Nothing else is needed.

### 8. Final test, 486 games on fresh seeds (30 to 55 minutes)

```bash
node scripts/pilot-train.mjs ${P}_v0 486 670000 deck="$D"
node scripts/pilot-train.mjs ${P}_v1 486 670000 deck="$D (New)" pilot=1
python3 scripts/pilot-compare.py ${P}_v0 ${P}_v1
```

`pilot=1` turns the shipped net on: without it self-play plays the plan alone. No `quick`, no `net=`: this is the bot as shipped, against full-strength opponents. Never tune on these seeds, and quote only this result. The paired error is
about ±2.5 points: +5 or more is clear, and for a result in between play a second batch at 680000. `pilot-compare.py old1,old2 new1,new2` joins
batches. A single matchup has 27 games: too few to conclude from.

### 9. Finish

- `npm run check` and `npm run build`.
- Play it in the browser as the opponent: no errors, and no move over about 3.5 s (`LIVE_MS` caps the pilot at 2 s, `BOT_TIMEOUT_MS` is 10 s).
  In a cloud session launch Chromium with `executablePath: '/opt/pw-browsers/chromium'`.
- Results by opponent and dropped ideas go in `pilot.md`, one line in the deck's own notes, the deck's name in `CLAUDE.md`.
- Report honestly: the old bot still makes most of the moves (Dragapult: about 5 of 43 decisions changed), and the results are without the look-ahead and the
  2-second limit that live games have.
- Testers compare the two decks. When the owner picks the new one, rename it to the plain name in `TRAINED` and delete the trial's `.txt`, plan and
  `ai-profiles.json` entry (`strategyFor` still finds the deck for games saved under the trial's name). The old bot stays as the plan. If the old one
  wins, delete the line in `TRAINED` and the net too.

## Making it shorter

About 1½ to 2 hours a deck as above (ASC: about 2½, with two graded batches, step 6 and the final test). Not built yet, most useful first:

1. **One script for steps 1 to 8** that stops when step 4, 5 or 6 fails: built, `scripts/pilot-build.mjs "<Deck>" <prefix>`. For a Delta Reign
   deck it stops before step 7, which is by hand.
2. **Several cloud sessions at once**, one deck each (only when the owner asks: they share the usage). Each commits its own net and files.
3. **Record both players** in step 1: a game teaches only the subject's deck now (`playPilot` in `src/ai/tune/pilotGames.ts`). About half the old bot's games
   over many decks.
4. **A shorter final test**: 240 games when the gain is large (about ±3.5).

Don't repeat for time's sake or in hope: a second round of graded batches (level, over an hour), learning from results alone (2 to 5 %), more copying of the old bot
(about 25 %), or playing out the reply in the game itself (too slow). One net for all decks is an open question: the inputs name the deck's own
cards, so it would need another reader.

## Files

| File | What it does |
|---|---|
| `src/ai/pilot/expand.ts` | Every distinct legal move with the position after it |
| `src/ai/pilot/board.ts` | What the net reads of a position, from the deck's list of names (`Vocabulary`) |
| `src/ai/pilot/net.ts` | The net, and unpacking the shipped one |
| `src/ai/pilot/search.ts` | Finds lines for the turn (beam search), and deals the hidden cards again |
| `src/ai/pilot/judge.ts` | Compares the lines with the old bot's |
| `src/ai/pilot/pilot.ts` | Plays a chosen line move by move |
| `src/ai/pilot/lead.ts` | Where it joins the bot: decks (`TRAINED`), settings, time limit |
| `src/ai/tune/pilotGames.ts` | The training games, with every option explained (`PlayOptions`) |
| `src/ai/pilot/ascNets.ts` | The ASC decks' nets, found by their file names |
| `scripts/pilot-*` | Play, fit, pack, compare; `pilot-build.mjs` does all the steps |
