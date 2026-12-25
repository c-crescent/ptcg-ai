# N's Zoroark bot

Plan: `src/ai/strategy/nZoroark.ts`. Tests: `src/ai/nZoroark.test.ts`. Every card in the list already had engine code.

## How the deck plays (the user, 2026-12-03)

- **Damage**: Night Joker (Zoroark ex, 2 Energy) copies a Benched N's Zekrom, picked by matchup: Rampaging Thunder
  (250) for big Knock Outs, Shred (70) through effects on the Defending Pokémon.
- **Thunder lock**: retreat the locked Zoroark and bring it back the same turn with Pecharunt ex's Subjugating
  Chains. Going to the Bench ends the lock. N's Castle makes the retreat free.
- **Pecharunt ex**: the pivot (Chains), and a late attacker (Irritated Outburst).
- **Board**: at least 3 Zoroark ex, and Budew if possible. Zekrom goes on the Bench only when a Zoroark is ready
  to attack.
- **Energy**: mostly to Zoroark. Late game to Pecharunt ex as a second attacker. To Munkidori when there's damage
  on the board it can move to finish Knock Outs.
- **Munkidori / Binding Mochi**: Adrena-Brain finishes damage on the Active (Mochi + Thunder + 30 Knocks Out a
  Dragapult ex) and on Benched Pokémon. The Poison from Chains turns on Mochi, and Adrena-Brain moves the Poison
  damage. Mochi always goes on the attacking Zoroark.
- **Disruption**: Judge and Special Red Card right before taking a Prize, to stop the opponent's recovery. Budew
  attacks before Zoroark is set up. Boss's Orders for 2-Prize Pokémon.
- **Turn order**: go first.
- **Trade discards**: Darkness Energy (mind how many N's PP Up are left), extra Stadiums, spent Poffins and Balls.
- **Support**: Meowth ex fetches Boss's Orders for the game, or Lillie's Determination for early setup. Fezandipiti
  ex after a Knock Out. Black Belt's Training when it makes a Knock Out. Cyrano for the ex.
- **Stadiums**: Team Rocket's Watchtower early against Colorless Ability decks, but not while Meowth ex still has a
  Supporter to fetch. N's Castle for the Thunder reset. Gravity Mountain only when it makes a Knock Out on a
  Stage 2. Replace an opposing Stadium only if it's harmful.

## What was built for it

- `koPlan.ts`: the Knock Out search now tries Subjugating Chains (also right after a retreat, which is the reset),
  playing a Stadium that frees the retreat (N's Castle) before retreating, and Adrena-Brain onto the Active as a
  boost.
- `bot.ts`: Subjugating Chains brings in whoever leads to the best Knock Out. It's still never used outside a
  Knock Out line.
- `conditions.ts`: new plan conditions `canKnockOut`, `canAttack` and `stadiumOwner`.
- Their Stadium is replaced only if harmful: our three Stadiums are `never` played over the opponent's Gravity
  Mountain, Nighttime Mine or N's Castle, which do nothing to this deck. The Knock Out search keeps to `never` rules
  too, so the N's Castle reset doesn't override it.
- Munkidori gets 1 Energy whenever one of our Pokémon has damage it can move, during setup too (the `damageOn`
  condition is now evaluated). With a Budew on each side, Munkidori joins the board early: Adrena-Brain moves Itchy
  Pollen's damage from our Budew onto theirs, so ours wins and keeps the Item lock. 300 games: Dragapult +1.0 ± 2.0,
  the other three ±0.3 (no clear change).

## Not built yet

- Adrena-Brain moving the Poison damage next turn as a planned combo. Pecharunt ex's Irritated Outburst as a
  deliberate comeback. Shred vs Thunder is left to the outcome comparison.

## Measurements (1000 games, seeds from 1000, N Zoroark as the subject)

| Change | vs Dragapult | Paired diff |
|---|---|---|
| Generic play (no plan) | 4.4 | |
| The plan | 14.9 | |
| + Chains and Stadium-then-retreat in the Knock Out search | 19.2 | +4.3 ± 0.7 |
| + Adrena-Brain as a boost | 20.2 | +1.0 ± 0.4 |

The other matchups with everything above (only decks with their own bot plan): Mega Lucario 11.7, Mega Excadrill
30.9, Alakazam Dudunsparce 27.5. Alakazam vs Mega Excadrill gave the same 1000 results before and after the `koPlan.ts` changes,
so they don't affect decks without these cards.

## Early setup: 3 Zoroark ex on turn 2 (2026-12-03)

The game records (`src/ai/tune/record.ts`) now hold the subject's board at the end of its turns 1–3 (`board`) and its hand at the start of
them (`hand`). 300 games each:

| | vs Dragapult | vs Mega Lucario |
|---|---|---|
| 3+ Zoroark ex at the end of our turn 2, before | 18.7% | 14.3% |
| after the changes below | 16.0% | 13.7% |
| win rate with 3 on turn 2 / without (before) | 32.1% / 18.9% | 9.3% / 12.5% |

Turn 1 gets 3 Zorua out in half the games. The limit is Zoroark ex in hand: 0.84 on average at the start of turn 2,
and Lillie's Determination is in only 44% of turn-2 hands.

Changes (none moved the win rate clearly at 300 games):
- With a Zorua waiting, searches take its Zoroark ex first, and Secret Box takes the Ultra Ball that finds it.
- Buddy-Buddy Poffin only while the deck still holds a Basic of 70 HP or less and the Bench has room.
- Kept through discards: the Zoroark ex a Zorua waits for, and the last Lillie's Determination during setup.
- N's Castle only with a Zoroark ex in play (it was played on turn 1 just because nothing could attack).
- Meowth ex first on turns 1–2 when no Lillie's Determination is in hand (fires rarely: Lillie's in turn-2 hands
  44% → 46%).
- Tried and removed: a fourth Zoroark ex on the board (−5.0 ± 2.6 vs Dragapult: it crowds the Bench).
- The user: on turn 2, an Ultra Ball that would leave 2 cards or fewer besides the Zoroark ex finds Meowth ex
  instead, for Lillie's Determination (tested in `nZoroark.test.ts`). 300 games against each of the four decks:
  identical results. Of 300 turn-2 hands against Dragapult, only 12 hold an Ultra Ball with 5 cards or fewer, no
  Lillie's and no Meowth ex already out.

## Iteration vs Mega Excadrill (2026-12-03)

Target: Mega Excadrill only, 300 games, paired on the same seeds.

| Change | Win | Paired diff | Kept |
|---|---|---|---|
| Baseline | 31.0 | | |
| Trade only while the deck holds 5+ cards | 36.0 | +5.0 ± 1.3 | yes |
| (floors 3 / 4 / 6 / 7 / 10 / 12 / 15 / 20) | | +3.7 / +3.0 / +4.3 / +4.3 / +3.7 / −0.7 / −1.0 / −5.0 | |
| Search N's Zekrom first when a Zoroark is ready and none is out | 36.0 | 0.0 ± 1.2 | yes (harmless) |

Findings:
- 45 of 207 baseline losses were deck-outs: Trade was used 10.4 times a game. With the floor at 5: 14.
- What Night Joker copies (100 games): Rampaging Thunder 198, Shred 22, Scratch 14, nothing 28. About 16% of
  attacks have no Zekrom to copy.
- Typical losses: Mega Excadrill ex (Maximum Drilling 200–230) and Metagross (Metallic Hammer 300) Knock Out a
  Zoroark ex every turn; 91 of 192 losses saw N Zoroark take 2 Prizes or fewer.
| The user: Night Joker only with a Zekrom on the Bench (never Scratch or nothing) | 36.7 | +0.7 ± 0.7 | yes |

With it, Night Joker copied Rampaging Thunder 199 times and Shred 24 in 100 games: no Scratch, no empty copies.

## Iteration vs Alakazam Dudunsparce (2026-12-03)

Target switched to Alakazam Dudunsparce. 300 games, paired.

| Change | Win | Paired diff | Kept |
|---|---|---|---|
| Baseline (with everything above) | 36.7 | | |
| Judge and Special Red Card also (and first) when an opposing Alakazam is in play and their hand is 7+ | 43.7 | +7.0 ± 1.9 | yes |
| (hand 5+ / 9+) | | +6.7 / +6.7 | |
| Prefer a copy without the lock when both Knock Out | 43.7 | 0.0 | no, reverted (it already happens: overkill doesn't count) |
| On tied copies, a Zekrom attack before Zorua's Scratch | 43.7 | 0.0 | yes (removes the last Scratch copies) |

What Night Joker copies against Alakazam (100 games): Shred on Alakazam 150 times, all Knock Outs (70 doubled by
the Darkness Weakness is its 140 HP), never Rampaging Thunder on it. Shred also takes Kadabra (40) and Dunsparce
(49). Rampaging Thunder goes to Lillie's Clefairy ex, Fezandipiti ex and Genesect.

## The written guide, reviewed with the user (2026-12-03)

Tatsugiri and N's Reshiram (Virtuous Flame) aren't in this list: ignored. Against Alakazam unless noted, 300 games.

| Change | Alakazam | Excadrill | Kept |
|---|---|---|---|
| Zekrom from Poké Pad on turn 1 (the guide), for every matchup | +3.0 ± 2.7, +5.7 ± 2.8 on seeds 2000 | −3.0 ± 2.7 | no |
| … only when the opponent's deck has Alakazam (else "only when ready") | +3.0 ± 2.7 | −0.3 ± 0.6 | yes |
| N's PP Up to an attacker short of Energy (or a Zorua), never Zekrom; Trade keeps the only Zekrom | **+6.3 ± 1.8** (53.0%) | **+4.0 ± 1.6** (40.3%) | yes |

The attacking-turn order of the guide (Trade, Mochi, PP Up and the attachment, Chains, Boss or Black Belt, Night
Joker) is mostly what the bot does. Reading those turns found the two real mistakes fixed in the last row: PP Up
was putting Energy on the Zekrom, and Trade discarded the only Zekrom.

## Team Rocket's Watchtower early (2026-12-03, reverted)

The user: against decks that rely on Colorless Abilities (Alakazam's Dudunsparce, Basic Box, Mega Rayquaza), play
Watchtower early, right after a Judge or Red Card. Built as `reliesOnColorless` (by the opponent's list): Watchtower
is allowed from turn 1 and preferred, after a Special Red Card that shrinks a loaded hand. It goes **before** Judge,
because Judge shuffles our own hand (Watchtower with it) into the deck. Tested in `nZoroark.test.ts`.

| Change (300 games) | Alakazam | Excadrill |
|---|---|---|
| Allowed early and preferred | −3.7 ± 2.7 (49.3%) | 0.0 |
| Allowed early, not preferred | −3.0 ± 2.6 | |

Basic Box and Mega Rayquaza had no bot plan then, so they weren't tested. The alternative plan tried it again on 14 decks:
−0.6 ± 0.5 (`n-zoroark-alt.md`).

Reverted at the user's request.

## Iteration vs Dragapult (2026-12-03)

Target: Dragapult. 300 games, paired. `record.ts` now also records `hit`: each of our attacks as
`attack>Defending Pokémon:KO` or `:+damage`.

Baseline 28.7%. What the records showed:
- Rampaging Thunder hits a fresh Dragapult ex for 250 (of 320) 168 times without a Knock Out.
- We attack in only about half our turns.
- Pecharunt ex is Knocked Out on the Bench 151 times (2 Prizes each).

| Change | Dragapult | Alakazam | Excadrill | Kept |
|---|---|---|---|---|
| Boss's Orders for a 1-Prize Knock Out when the Active can't be Knocked Out | −3.7 ± 1.5 | | | no |
| An Active under "can't attack" (Thunder's lock) isn't ready: the plan swaps (`moves.ts`), and the turn's Energy readies the next Zoroark ex first (`canAttack: false`) | +2.0 ± 1.8 | −0.3 ± 0.7 | **+9.3 ± 2.3** | yes |
| Subjugating Chains for the swap the plan wants when a retreat costs Energy or can't be paid (`bot.ts`) | −0.7 ± 0.8 | 0.0 | **+3.0 ± 1.4** | yes |
| **Iteration total** | +1.3 ± 1.8 (30.0%) | −0.3 ± 0.7 (52.7%) | **+12.3 ± 2.2 (52.7%)** | |

Before the fix, a locked Zoroark ex stayed Active with 2 Energy (it counted as "ready"). The Energy then went to
Pecharunt ex or Munkidori, and the turn ended without an attack. Still open against Dragapult:
- Munkidori is promoted after a Poison Knock Out, then can't pay its retreat once the Energy readies a Zoroark ex.
- Sometimes the Bench is full (Meowth ex, Budew, Munkidori) with a Zekrom left in hand.

## One-hit Knock Outs on Dragapult ex (2026-12-03)

The user: the combo is Rampaging Thunder 250 + 40 (Black Belt's Training, or Binding Mochi on a Poisoned Zoroark ex)
+ 30 (Gravity Mountain's −30 HP on a Stage 2, or Adrena-Brain); a 40 can stand in for the 30. Against Dragapult,
Zoroark should build reliable one-hit Knock Outs.

- **Found a bug:** the Knock Out search (`koPlan.ts`) only tried boost Items, so Black Belt's Training (a Supporter)
  was never part of a line. Now one boost Supporter is tried too. It was played 12 times in 300 games, now 76.
  `nZoroark.test.ts` checks all five combos against a full-HP Dragapult ex.
- Thunders on a full-HP Dragapult ex that didn't Knock Out (300 games): a Supporter had already been played in 151
  of 209. Mochi was on the attacker in 91, but Poisoned in only 50. Munkidori had Energy in 102 but often no damage
  on our side to move. Gravity Mountain was in hand or in play only 38 times (the list has 1 of it, 1 Black Belt,
  2 Mochi).

| Change (300 games) | Dragapult | Kept |
|---|---|---|
| Black Belt's Training in the Knock Out search | +2.7 ± 1.5 | yes |
| Combo pieces kept once a Zoroark ex is ready (vs a Stage 2 deck), not searched first | −0.7 ± 1.4 | yes (the user's intent, neutral) |

All of the above, against the previous state: Dragapult +2.0 ± 1.9 (32.0%), Alakazam −1.3 ± 1.2 (51.3%), Excadrill
0.0 ± 1.4 (52.7%).

## Letting Dragapult ex attack first (2026-12-03, reverted)

Both ideas were the user's. Measured against the state above (Dragapult 32.0%), 300 games:

| Change | Dragapult | Kept |
|---|---|---|
| No Night Joker into a Dragapult ex it doesn't Knock Out (let it attack first, so Adrena-Brain has damage to move) | −10.0 ± 1.9 | no |
| … only while nothing on our side has 30+ damage and a Munkidori is in play | −1.7 ± 0.7 | no |
| Copy Shred (70, no lock) instead of Rampaging Thunder when it doesn't Knock Out; next turn's Thunder makes 320 | −2.7 ± 1.3 | no |

With Shred, Knock Outs on Dragapult ex went up (134 → 163 in 300 games), but the games were lost more often.
Shred's 70 left Dragapult ex at 250, in range of Thunder alone. In these self-play games, the 250 from Thunder
(which leaves 70, in reach of Shred, Adrena-Brain or Phantom Dive's own spread) still came out ahead.

## Iteration vs Dragapult, 1000-game baseline (2026-12-03)

The 1000-game baselines (seeds from 1000): Alakazam 53.1, Mega Excadrill 49.2, Dragapult 36.5, Mega Lucario 22.8.
`record.ts` now also records:
- `atk1`: the turn each attack is first used.
- `gap`: what's missing on turns 1–3. Turn 1: playable Items left in hand. Turns 2–3: why there was no Night Joker.
- `box`: Secret Box's turn, what it discarded and what it fetched.

**First Night Joker against Dragapult:** our turn 4.0 on average. Win rate by the turn of the first Night Joker:

| Turn 2 | Turn 3 | Turn 4 | Turn 5 | Turn 6+ | Never |
|---|---|---|---|---|---|
| 73.9% (115 games) | 54.6% | 38.7% | 31.1% | 17.2% | 0.6% (164 games) |

**What's missing on turns 2–3 without a Night Joker** (turn 2 / turn 3; most turns miss more than one):

| Missing | Turn 2 | Turn 3 |
|---|---|---|
| No Zekrom on the Bench | 52% | 49% |
| … with a Zekrom in hand | 118 turns | 101 turns |
| Zoroark ex 1 Energy short | 49% | 44% |
| Items locked by their Budew | 47% | 39% |
| Bench full | 17% | 42% |

**Turn 1:** in 917 of 1000 games, every playable Item is used before the lock. The Items that can't be played yet
are N's PP Up (321 games: no Energy in the discard), Night Stretcher (142) and Special Red Card (79).

### Secret Box

- It's played in only 390 of 1000 games (1 copy, and nothing in the list searches for it).
- When it's in the turn-1 hand it was held past turn 1 in 23 of 119 games. The discard rule wanted 3 cards it was
  willing to lose.
- It fetched Binding Mochi 270, Ultra Ball 195, Cyrano 160, Team Rocket's Watchtower 145, Buddy-Buddy Poffin 141,
  Lillie's Determination 98, Gravity Mountain 92.

| Change (300 games, against the 1000-game baseline's first 300) | Dragapult | Kept |
|---|---|---|
| Secret Box first during setup, discarding anything the plan doesn't keep (the user) | −1.0 ± 1.5 | yes (held past turn 1: 5 → 0 of 300 games) |
| Its Supporter: Cyrano while fewer than 3 Zoroark ex are out | +0.3 ± 0.7 | yes |
| Kept together | −1.0 ± 1.5 | |

**The user's Secret Box targets** for the early game (while setting up), replacing the picks above:
- Item: Buddy-Buddy Poffin while fewer than 3 Zorua lines are out, else Poké Pad.
- Supporter: Cyrano going first, Lillie's Determination going second.
- Stadium: N's Castle.

Results (300 games, against the 1000-game baselines' first 300):

| | Dragapult | Alakazam | Excadrill |
|---|---|---|---|
| Change | +0.7 ± 2.1 (+1.7 ± 1.9 against the previous picks) | 0.0 ± 1.9 | +2.0 ± 2.1 |

Kept. What Secret Box fetched against Dragapult (300 games): Binding Mochi 111, N's Castle 80, Poffin 68, Lillie's 68,
Poké Pad 57, Cyrano 39.

**The user: in the mid game, Secret Box sets up the one-hit Knock Outs.**
- Built as: once a Zoroark ex is (nearly) ready against a Stage 2 deck, it takes Binding Mochi, Black Belt's
  Training and Gravity Mountain (those not in hand), ahead of the early-game picks.
- Gated on "not setting up" it never fired: the bot still counts as setting up when it plays Secret Box.
- With the change, against Dragapult (300 games): Black Belt picks 32 → 45, Gravity Mountain 19 → 36, win rate
  0.0 ± 1.1. Kept. Secret Box is still mostly played on turn 1, so this rarely comes up.

**Night Stretcher** (the user, reviewing a 2-turn simulation):
- On turn 2 it took back a Pecharunt ex that Trade had just discarded, with another Pecharunt ex already on the
  Bench. Too early.
- Now only when it fills a place on the board this turn (`recoveryBuilds`: a Zorua, the Zoroark ex to evolve into, the
  Zekrom once wanted), or for a Darkness Energy when no Zoroark ex is ready and none is in hand.
- 300 games: Dragapult +0.3 ± 1.4, Excadrill −1.0 ± 2.1, Alakazam +0.7 ± 1.6. Kept, with a test.

**Cyrano takes 3 N's Zoroark ex** (the user, same simulation):
- It took 1 Zoroark ex and 2 Pecharunt ex. The search caps an evolution at the Pokémon in play to evolve from (1 Zorua
  then), and Poffin brought 2 more Zorua later that turn.
- Now a Pokémon the plan names for a search (`from`: Cyrano → Zoroark ex, while fewer than 3 are out) is taken for
  every board place it has (`beyondBoard` in `bot.ts`). In the simulation: 3 Zoroark ex, then Night Joker on turn 2.
- 300 games: Dragapult −1.0 ± 1.3, Excadrill −1.0 ± 1.2, Alakazam −1.3 ± 1.9 (no clear change). Kept, with a test.

**Meowth ex fetches Cyrano** (the user):
- With 2–3 Zorua on the Bench during setup, Last-Ditch Catch takes Cyrano, falling back on Lillie's Determination.
  Added as an explicit rule, with a test for both cases.
- 300 games: identical results on all three matchups. The bot already did this: over 300 games against Dragapult,
  Meowth ex fetched Cyrano 58 times (40 on turn 1) and Lillie's 16 (now recorded in `box` as `meowth:T<turn>:<card>`).

## Iteration vs Dragapult, bisecting the recent changes (2026-12-03)

1000 games with everything so far: 33.9% (−2.6 ± 1.4 against the 1000-game baseline of 36.5%, before the Secret Box
work). Each change removed on its own (1000 games, against the current tree):

| Removed | Win | Paired diff |
|---|---|---|
| Night Stretcher rule | 34.7 | +0.8 ± 0.8 |
| Secret Box first + looser discards | 34.7 | +0.8 ± 0.7 |
| Secret Box early targets | 34.0 | +0.1 ± 0.9 |
| Secret Box mid-game combo targets | 34.1 | +0.2 ± 0.5 |
| Cyrano takes 3 Zoroark ex | 35.0 | +1.1 ± 0.7 |
| **All five** | **36.4** | **+2.5 ± 1.3** (−0.1 ± 0.8 against the old baseline) |

Each is small and none is clear alone; together they cost about 2.5 points. First Night Joker is still our turn 3.97.
Not reverted: they are the user's rules. The simulation showed each one doing what was asked.

**Cyrano takes as many Zoroark ex as there are Zorua, played after Poffin / Poké Pad** (the user):
- Before, Cyrano was played ahead of Poffin (the shared "fetch what's needed" order puts a fetcher first), so it counted
  only the Zorua already out. Now an `only` rule holds Cyrano until Poffin / Poké Pad are played (unless they can't
  be: no Bench room, no Zorua left, or Items locked: new condition `itemsLocked`).
- The earlier exemption that let it take 3 regardless of Zorua was removed: the plain cap (Zoroark ex ≤ Zorua in play)
  now gives the same count, measured after Poffin. In the simulation: Poffin, then Cyrano takes 3, Night Joker turn 2.
- 1000 games vs Dragapult 34.1% (+0.2 ± 0.8 vs the last run; −2.4 ± 1.4 vs the old 36.5% baseline); Excadrill +1.3 ±
  1.3, Alakazam −1.0 ± 2.1 (300 games).

## Switches settled vs Dragapult (2026-12-03)

Kept, now plain code: N's Zekrom is benched as soon as any Zoroark ex is in play, not only once one is ready to attack
(`zoroZekromEarly`), and Buddy-Buddy Poffin only while fewer than 3 Zorua lines are out (`zoroPoffinCap`).

Not kept, the user found nothing in them (only the names are on record): `zoroPechWhenReady`, `zoroMeowthLean`, `zoroTradeFloor3`,
`zoroTradeStopsWhenSet`, `zoroMochiBacked`, `zoroNoCyranoWait`, `zoroNoStretcherRule`, `zoroNoBoxFirst`, `zoroNoBoxEarly`,
`zoroNoBoxCombo`. A badly damaged Zoroark ex stepping back for a healthy one with Energy (`zoroSwapDamaged`) was offered later and is
no longer in the code; the alternative plan measured the idea at −0.3 ± 0.6, not kept.

## Janine's Secret Art and the single copies

The list played from 2026-12-04 had N's Reshiram (Powerful Rage, copied by Night Joker). The current list doesn't, and its rules are gone
from the plan. If the card comes back: its three rules together were worth +5.8 ± 1.2 vs Dragapult (1000 games) and +6.4 ± 1.9 vs Mega
Lucario (500 games); the details are in git history (`eb5970e`).

- **Janine's Secret Art** is played when the Knock Out search's best line plays it (`lineUses`, with the Active Poisoned for Binding
  Mochi's +40), or for Night Joker's Energy. Its choice (`janinePicks` in `bot.ts`): the pair that gives the best Knock Out, else
  the attackers short of Energy, the Active only when it can't attack without it. Without Janine: −1.0 ± 0.7 vs Dragapult (it rarely
  fires). Not done: a play for a +40 breakpoint next turn.
- **Judge** is a finisher, and since 2026-12-22 is also played to undead a hand ("Judge for a dead hand").
- Not kept: searching for the 250 combo pieces against Mega Lucario (−0.6 ± 1.0).

## Round toward 55% vs Dragapult (2026-12-09): nothing kept

Baseline 50.0% (300 games, seed 1000; 59% going first, 41% going second). Every switch below was paired against it over the same 300 seeds and none helped, so all are removed and the plan is unchanged:

| Switch | What it did | Diff |
|---|---|---|
| `zdPechWaiting` | Pecharunt ex only once a ready attacker waits on the Bench | −3.0 ± 2.3 |
| `zdMunkiAfterJoker` | Adrena-Brain only once Zoroark ex has its 2 Energy | −0.3 |
| `zdPechNoStart` | Pecharunt ex never starts Active | −4.0 ± 1.3 |
| `zdPechEnergyLast` | Pecharunt ex's late Energy only with no Zoroark ex in play | +0.7 ± 0.8 |
| `zdPechEarly` | Pecharunt ex wanted early against a Stage 2 deck | −1.3 ± 1.5 |
| `zdMunkiReady` | Energy to Munkidori once Zoroark ex has 2 | 0 (changed no game) |
| `zdBbtFirst` | Draw Supporters wait when the Knock Out line needs Black Belt's Training | −1.3 ± 1.2 |
| `zdGravityEarly` | Gravity Mountain as soon as a Stage 2 is in play | −2.3 ± 1.9 |
| `zdZekromLock` | N's Zekrom benched on turn 1 when their Budew is out | −0.3 ± 1.6 |
| `zdZekromT1` | N's Zekrom benched on turn 1 always | −4.3 ± 2.3 |
| `zdTargetDrakloak` | Boss's Orders on Drakloak while no Dragapult ex is out | −1.3 ± 1.2 |

What the baseline games show (for the next round):
- The first Night Joker decides: going first, 83% wins when it comes on turn 2, 55% on turn 4. Going second, Zorua stuck Active (Scratch on turn 1) wins 24% (10 of 42), which is likely a weak opening hand rather than a play mistake.
- Losses: the Pokemon Knocked Out are mostly the Active Zoroark ex and Zorua, then the Benched 2-Prize Pokemon (Pecharunt ex 67 times, Meowth ex 44, over 150 losses). Yet games with Pecharunt ex or Meowth ex on the board early win no less often, so benching fewer of them is not an obvious fix.

## Game-by-game fixes vs Dragapult (2026-12-09): 50.0% → 54.3%

Small samples first: 40 games played back turn by turn, each misplay fixed, then a paired 300-game batch (seed 1000) against the previous step.

| Fix | Where | 300 games | Diff |
|---|---|---|---|
| The Knock Out search attaches Binding Mochi (+40 while Poisoned) as a boost | `koPlan.ts` `extras` | 48.7 | −1.3 ± 1.2 (kept: correct play) |
| An Active set up for a Knock Out isn't evolved out of it (a Chained-in Zorua with Mochi stays a Zorua) | `bot.ts` evolve loop | 50.0 | 0.0 ± 1.3 |
| The search keeps this turn's Energy on a Benched Munkidori (it turns Adrena-Brain on); Adrena-Brain's counters count the attack's boosts (Black Belt's Training, Mochi) | `koPlan.ts` `positions`, `moves.ts` `attackStillToCome` | 53.7 | +3.7 ± 1.3 |
| The search benches Pecharunt ex for Subjugating Chains, from the hand or fetched with Ultra Ball (the user: a common play) | `koPlan.ts` `chainsBenched`, `bot.ts` `chooseSearchAction` | 54.3 | +0.7 ± 0.8 |

The baseline AIs are unchanged at 300 games: N Zoroark vs Mega Lucario 21.3 → 21.7, vs Mega Excadrill 23.3 → 23.7. Dragapult vs both: no clear change.

Still seen in the 40 games: about 1 Night Joker turn in 4 has no Zekrom on the Bench, often under Budew's Itchy Pollen (no Ultra Ball); early losses are mostly Zorua stuck Active with no Zoroark ex reachable. Of 13 Rampaging Thunders on an undamaged Dragapult ex, most had no 70 to add (Gravity Mountain + Adrena-Brain is 10 short).

## Board early, vs Dragapult and Mega Rayquaza (2026-12-19)

Small samples first (40 games of each, seed 1000), then one paired 300-game batch per matchup against the last commit. Vs Dragapult the 40 games had 11 turn-2 Night Jokers lost to no Zekrom on the Bench; the fixes are about getting Zorua, Zoroark ex and Zekrom down early.

| Fix | Where | Puzzle |
|---|---|---|
| A paid retreat waits for the turn's draw Supporter, which can change the swap (a Thunder-locked Zoroark ex paid 2 Energy into Budew, then Lillie's Determination drew the Energy for the Benched Zoroark ex) | `bot.ts` `planRetreat`, `drawSupporterToCome` | `zoro-locked-retreat-to-budew` |
| A Basic leaves a Bench space for each board piece ranked above it that is still missing and can still come (Pecharunt ex took the last space, then Poké Pad found Zekrom with nowhere to go) | `bot.ts` `basicToBench` | `zoro-zekrom-room-over-pecharunt` |
| Cyrano is kept on turn 1 while Zoroark ex is in the deck; Ultra Ball is played into it for a Zorua (discards allowed) | `nZoroark.ts` `cyranoWaiting`, `cyranoBallZorua` | `zoro-t1-keeps-cyrano` |
| Searches don't take Budew (`upTo: 0`); Buddy-Buddy Poffin only while a Zorua is left in the deck (all Zorua prized: Poffin fetched Budew) | `nZoroark.ts` | `zoro-pad-not-budew` |

| Matchup | Before | After | Diff (300 paired) | won→lost / lost→won |
|---|---|---|---|---|
| vs Dragapult | 45.7 | 48.0 | +2.3 ± 2.2 | 19 / 26 |
| vs Mega Rayquaza | 59.0 | 62.0 | +3.0 ± 1.7 | 9 / 18 |

Ended the turn with an attack available, vs Dragapult: 21.3 → 16.0 per 100 games.

Knock Out math, read but not fixed: of the Rampaging Thunders that left the Active alive, most were 10–30 short with no reachable boost on the turn (vs Mega Rayquaza: Mega Kangaskhan ex 7, Rayquaza ex 5, Talonflame ex 4 in 40 games; vs Dragapult: Dragapult ex 6). The lines that would have made it were deep (Boss's Orders onto Latias ex after Ultra Ball discarded it; Black Belt's Training drawn after the turn's Supporter; double Subjugating Chains). The Trade discards of N's Zekrom (18 in 40 games vs Dragapult) were spare second copies. Leads for the oracle (`--focus 2`) rather than more reading.

### Oracle leads (2026-12-19)

The owner ran `oracle.mjs zd-n300 --games 20 --jobs 4 --focus 2 --score prizes` (279 s, 56 doubts in 20 lost games). Checked on the board:
- Game 16, turn 9, kept as `zoro-no-pecharunt-at-two`: Dragapult at 2 Prizes, nothing to attack with, and Pecharunt ex went to the Bench as their gust target. Fixed in `bot.ts` `basicToBench`: a piece outside the main attacker's line waits while the prize map says putting it down hands them the game (`givesUpTheGame`); Knock Out lines still bench it themselves. Paired 300: vs Dragapult 48.0 → 47.3 (−0.7 ± 0.5, 2 games, both divergences where the Dragapult bot, which shares this code, benched differently), vs Mega Rayquaza 62.0 → 62.3 (+0.3 ± 0.3). Kept: correct play, flat.
- Game 31, turn 12 (Judge over Lillie's Determination against a 10-card hand at 2 Prizes): against the owner rule that the one Judge is a finisher. Not changed.
- Game 35, turn 10 (Energy to Munkidori for Adrena-Brain instead of the Zoroark ex that Knocked Out Dunsparce): the greedy rollouts' line leaves a Zoroark ex at 220 to Phantom Dive's counters. Not a clear misplay.

The owner also ran `oracle.mjs zr-n300 --games 20 --jobs 4 --focus 2 --score prizes` (99 s, 17 doubts in 20 lost games; the games were played before the Bench change above, which flipped 1 of 300 vs Mega Rayquaza). None was a fixable misplay:
- Game 9, turn 16 (regret 10, Ultra Ball over ending the turn at one Prize each): every N's Zoroark ex was in the discard pile or the Prizes and no Energy was in hand, so Ultra Ball found no attacker. The rollouts' gain comes from the guessed hands.
- Game 20, turn 5 (retreat the Thunder-locked Zoroark ex [150] into N's Zekrom): Trade threw away N's PP Up before the Energy that went with it was drawn, and Cyrano then took the Supporter. With both, a fresh Zoroark ex could Chain in and Boss's Orders + Shred would take Mega Kangaskhan ex [250] for 3 Prizes. The bot can't see that line before its draws, so the cards it discards aren't ranked for it.
- Game 33, turn 4 and game 5, turn 4 (Ultra Ball before Team Rocket's Watchtower; Janine's Secret Art over Secret Box): regrets of 1–2 Prizes from greedy rollouts, not clear on the board.

## Trade discards that keep Knock Out lines (2026-12-19)

Trade discards, then draws 2. It used to discard by the card's value alone. `tradeLineCost` (`koPlan.ts`) now asks what each discard costs the Knock Out lines one more card from the deck would open: for each card name left in the deck, `bestLine` with one copy added to the hand, weighted by its copies and the line's Prizes. A card is charged for the lines that need it, measured from the discard that leaves the most. An Energy is also tried in the discard pile while the hand holds a card that attaches Energy from there (N's PP Up). `planPicks` (`moves.ts`) takes up to 150 off the discard score for that cost. About 0.2 s a Trade (less when positions repeat): 300 self-play games took 38 s instead of 30 vs Dragapult, 24 s instead of 16 vs Mega Rayquaza.

It found a bug in the Knock Out search: with one Basic Energy in the discard pile the engine doesn't ask which one, and the search's "first Energy" pick put N's PP Up's Energy on the first Benched N's Pokémon every time. It now tries each one.

Puzzle `zoro-trade-keeps-pp-up` (zr-n300 game 20, turn 5): Trade discards the Darkness Energy, not N's PP Up; PP Up brings it back, and with a drawn Darkness Energy a fresh Zoroark ex is ready for Boss's Orders onto a 3-Prize Mega Kangaskhan ex [250].

| Matchup | Before | PP Up search fix alone | Both | Diff (300 paired) | won→lost / lost→won |
|---|---|---|---|---|---|
| vs Dragapult | 47.3 | 47.7 | 48.7 | +1.3 ± 0.7 (better) | 0 / 4 |
| vs Mega Rayquaza | 62.3 | 62.7 | 64.7 | +2.3 ± 0.9 (better) | 0 / 7 |

## Game-by-game fixes vs Basic Box and Mega Rayquaza (2026-12-22)

40 games of each (seeds 1000-1039, no look-ahead), the lost ones read turn by turn. Most lost turns were a Zoroark ex
with nothing to copy or one Energy short, with the missing card one search away.

| Fix (all default behaviour) | Where | Puzzle | Kept |
|---|---|---|---|
| Ultra Ball takes N's Zekrom when a Zoroark ex is ready and no Zekrom is in play or in hand (`copierBall`) | `strategy/nZoroark.ts` | `zoro-ball-for-zekrom`, `zoro-ball-zekrom-chains` | yes |
| Janine's Secret Art is played when it readies an attacker (`janineReadies`), and is kept in hand while no Zoroark ex has its 2 Energy | `strategy/nZoroark.ts` | `zoro-janine-after-attach` | yes |
| The Knock Out search benches Meowth ex for Janine's Secret Art or a boost Supporter (`meowthed`); late in the game only for the win | `koPlan.ts` | `zoro-meowth-janine-wins` | yes |
| Secret Box can take N's PP Up in a Knock Out line, and takes the best line's set, not the first that works | `koPlan.ts` | `zoro-box-pp-up` | yes |
| Trade no longer discards a card of a Knock Out line that already exists; the 2 draws count as blanks (`tradeLineCost`) | `koPlan.ts` | `zoro-box-pp-up` | yes |
| Among the Pokémon one Energy rule names, the one this Energy gives its first attack | `moves.ts` `energyByRule` | `zoro-energy-finishes-bench`, `-2` | yes |
| A board piece goes down before Trade (`pieceToBench`), so the discard is judged with it in play | `bot.ts` | `zoro-trade-keeps-janine` | yes |
| Meowth ex doesn't take the last Bench space of a board piece the hand brings this turn | `bot.ts` `basicToBench` | `zoro-meowth-last-space` | yes |

All of them together against the commit before, 300 paired games each (seeds from 1000, no look-ahead):

| Matchup | Before | After | Diff | won→lost / lost→won | On the 260 games not read |
|---|---|---|---|---|---|
| vs Basic Box | 48.7 | 50.7 | +2.0 ± 1.8 (no clear change) | 11 / 17 | 10 / 11 |
| vs Mega Rayquaza | 64.3 | 65.0 | +0.7 ± 1.6 (no clear change) | 11 / 13 | 10 / 11 |

Nearly all of the net gain is in the 40 games the fixes were made from: on the others they are flat. They stay because
each is the right play on its board and none measured worse. Turns ended with an attack available went down (11.3 → 9.0
and 9.7 → 6.7 per 100 games). Self-play is 6% slower vs Basic Box and 20% slower vs Mega Rayquaza (213 → 225 s and 65 → 78 s).

Read, not fixed:

- The Energy goes to a Benched Zoroark ex while the Active one has none and nothing swaps them (Mega Rayquaza games 11,
  21 and 23): no attack this turn, but a ready attacker next turn.
- Keeping Janine's Secret Art can cost another draw Supporter to Trade (Mega Rayquaza game 21).
- Trade throws away Secret Box in the mid game when no line needs it yet (Basic Box games 23, 26, 27 and 39).

## Judge for a dead hand (2026-12-22)

The owner: Judge should always be able to undead a hand, but it must assess that correctly. (It was a finisher only.)

`newHandBetter` (`deadHand.ts`) lists what the board still lacks: Energy for an attacker, the evolution of one in play, a
missing Basic of the board, the way in for a ready Benched attacker. It weighs the jobs the hand covers (search cards and
draw Supporters count for what they can bring) against the chance that 4 cards from the deck and the hand cover them. Judge
is played when the hand covers less than half and 4 new cards do clearly more. Not when a main attacker can attack this
turn, while an evolution can still be played, or when the hand evolves the first main attacker next turn. A small hand of
theirs counts against it (they draw 4 too). The general Judge rule and Mega Rayquaza's allow it too, so every deck
with a plan gets it; only the two matchups below were measured.

Checked on the 181 turns of the 600 games above that ended with a playable Judge in hand and no Supporter played: yes on
100, read on the board. Puzzles: `zoro-judge-dead-hand`, `zoro-judge-empty-hand`, `zoro-judge-keeps-the-way-in` (must not).

Found on the way: Cyrano waited for a held Buddy-Buddy Poffin the bot never plays with 3 N's Zorua out (three turns in a
row in Mega Rayquaza game 182). It now waits only with 2 or fewer (`zoro-cyrano-not-waiting`).

Both together, 300 paired games each against the section above (seeds from 1000, no look-ahead):

| Matchup | Before | After | Diff | won→lost / lost→won | supporterLeft per 100 games |
|---|---|---|---|---|---|
| vs Basic Box | 50.7 | 54.0 | +3.3 ± 1.2 (better) | 2 / 12 | 32.3 → 15.3 |
| vs Mega Rayquaza | 65.0 | 67.7 | +2.7 ± 1.2 (better) | 3 / 11 | 35.0 → 14.3 |

## Game-by-game fixes vs the five worst matchups (2026-12-24)

The five lowest of `tournament-standings.md`: Mega Excadrill, Mega Lucario, Festival Lead, Rocket's Honchkrow, Cynthia's
Garchomp. 40 games of each (seed 1000, no look-ahead), the lost ones read turn by turn. The first Night Joker decides
all five: on turn 2 about 47% wins, on turn 3 20–25%, later under 10%, never 0 (200 games).

Each idea was priced alone on those 200 games with `audit.mjs` (12 playouts; 8 for the ones marked *):

| Idea | Where | Gain per game (audit) | Kept |
|---|---|---|---|
| The last Bench space waits for N's Zekrom: no Munkidori and no further N's Zorua on it (`lastSpaceForZekrom`) | `strategy/nZoroark.ts` | +1.4 ± 0.6 | yes, `zoro-last-space-for-zekrom` |
| Pecharunt ex's late Energy only once every Zoroark ex has its 2 (111 Energy went to it in 200 games, for 14 attacks) * | `strategy/nZoroark.ts` | +0.8 ± 0.4 | yes, `zoro-energy-before-pecharunt` |
| With nothing ready to come up, no Pecharunt ex in play and a Zekrom at hand, a Zoroark ex one Energy short is promoted, not Munkidori or Zekrom (`promoteNearlyReady`) | `bot.ts` `nearlyReady` | +0.7 ± 0.3 | yes, `zoro-promote-one-short` |
| No Trainer that empties our own deck, unless the cards then in hand win this turn (every deck but Rocket's Honchkrow, which has its own rule; the exceptions came after the batch below) * | `bot.ts` `emptiesDeck` | +0.5 ± 0.5 (2 plays, one won the game) | yes, `zoro-no-self-deck-out` |
| The attack rules of a swap are judged on the board after it: an Active N's Zekrom counts as Benched for Night Joker (every deck) | `moves.ts` `wantedSwap` | +0.2 ± 0.1 | yes, `zoro-chains-past-zekrom` |
| The Energy goes on a Benched Zorua when the Active one falls next turn * | `bot.ts` | Excadrill 0.0 ± 1.1, Lucario +0.9 ± 1.6, Festival Lead +0.6 ± 1.1, Honchkrow −0.9 ± 1.6 | no |
| `hitLine` (the attack line without a Knock Out) for this plan | `koPlan.ts` | Excadrill +1.9 ± 1.5, Lucario −1.3 ± 0.8, Garchomp −1.5 ± 2.4, no play changed in the others | no |
| Munkidori's Energy only once a Zoroark ex has its 2 * | `strategy/nZoroark.ts` | Excadrill −1.3 ± 1.3, Lucario −0.9 ± 0.5, Garchomp +0.9 ± 0.7, no play changed in the others | no |
| Secret Box takes Ultra Ball with a Zorua out and no Zoroark ex * | `strategy/nZoroark.ts` | 0.0 (4 plays) | no |

The five kept together, one paired 300-game batch per opponent (seed 1000, no look-ahead, both sides on commit 0e51222):

| Matchup | Before | After | Diff (300 paired) | won→lost / lost→won |
|---|---|---|---|---|
| vs Mega Excadrill | 26.0 | 26.7 | +0.7 ± 0.9 | 3 / 5 |
| vs Mega Lucario | 25.0 | 25.0 | 0.0 ± 1.3 | 8 / 8 |
| vs Festival Lead (before its own tuning in 26d2597) | 30.3 | 30.3 | 0.0 ± 0.9 | 4 / 4 |
| vs Rocket's Honchkrow | 36.3 | 38.3 | +2.0 ± 1.4 | 6 / 12 |
| vs Cynthia's Garchomp | 25.7 | 28.3 | +2.7 ± 0.9 (better) | 0 / 8 |

On top of 26d2597 the other 18 decks with a plan play move for move as before (40 games each vs Mega Lucario), so the two
shared rules reach only this deck there. The Festival Lead tuning changed the turn's Energy in 6 of this deck's 160 games
vs the other four (40 each, same win rates), so the table above is close to, not exactly, how it plays now.

Read, not a misplay: a Thunder-locked Zoroark ex paying 2 Energy to hide behind a 1-Prize Pokémon from Rocket Feathers
(`hideDamaged`). It would fall with that Energy and give up 2 Prizes. What is missing in those turns is a second Zoroark
ex with 2 Energy. Still open: turn-2 Night Joker is mostly decided by the opening hand; in the 40 games against
Mega Lucario it won none going second.

### The user's game log of 2026-12-24 (Rocket's Honchkrow, lost)

The user: two Zoroark ex are crucial in every matchup; a third Zorua may go, Meowth ex goes before the first two. N's PP Up
is wasted on N's Zekrom. Fixed as misplays, by puzzle and test; win rate not measured.

| Change | Where | Puzzle |
|---|---|---|
| No hiding or promoting behind one of the first two lines, unless the Pokémon saved is worth the opponent's last Prizes (`keepsLines`; promoted all the same with its Zoroark ex in hand) | `plan.ts` `neededLine`, `bot.ts`, `moves.ts` | `zoro-meowth-before-zorua` |
| N's PP Up waits while no Benched N's attacker (or its Zorua) is short of Energy | `bot.ts` `ppUpHelps` | `zoro-pp-up-not-on-zekrom` |
| The first two Zoroark ex are kept through discards while a Zorua can still come | `strategy/nZoroark.ts` `firstTwoZoroark` | `zoro-box-keeps-second-zoroark` |
| The turn's Energy isn't put on an idle Active ahead of Secret Box or Ultra Ball with another Energy left in hand (every deck) | `bot.ts` `idleActive` | `zoro-energy-waits-for-zorua` |
| The user: a spare Stadium is played before a Supporter that shuffles the hand (Gravity Mountain unless they have a Stage 2, N's Castle, then Watchtower once no Meowth ex can come); not over N's Castle with a Zoroark ex in play, nor over their harmless one | `burnBeforeShuffle`, `bot.ts` `stadiumToBurn` | `zoro-stadium-before-lillies` |

Turn 8, Lillie's Determination with a Zoroark ex in hand for the Zorua just benched: the user says the hand is otherwise dead
and right to shuffle away, so no rule holds it.

### Misplay review (2026-12-24)

48 games on c4fd4f0 (8 each vs Dragapult, Mega Lucario, Mega Excadrill, Alakazam Dudunsparce, Starmie Froslass, Hydrapple
Meganium; seed 7000), 13 of them read move by move (7 wins). Fixed as misplays, win rate not measured. Replaying the same
48 games: N's PP Up went on N's Zekrom 11 times before and never after.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| N's PP Up on N's Zekrom, or a third Energy on a full Zoroark ex, whenever the Active already had its Knock Out: the first option that left a Knock Out was taken (Dragapult game 2, turns 9 and 19; Alakazam game 0, turn 17; Hydrapple game 4, turn 9) | `bot.ts` `attachFromDiscard`: the plan's pick unless another gives a better Knock Out; `moves.ts`: one short of Energy, the one it readies first | `zoro-pp-up-zoroark-before-zekrom`, `nZoroark.test.ts` | yes |
| An Energy on Munkidori would have Knocked Out a Budew by Adrena-Brain (Dragapult game 0, turn 9; game 2, turns 5, 7, 13 and 15; game 6, turn 13; Starmie game 7, turns 10 and 12) | `moves.ts` `moverEnergy` (every deck) | `zoro-munkidori-knocks-out-budew`, `-benched-budew`; `missedMover` | yes |
| Trade threw away the Poké Pad or Night Stretcher that brings N's Zekrom for a ready Zoroark ex (Mega Lucario game 0, turns 7 and 9) | `strategy/nZoroark.ts` `keep` | `zoro-trade-keeps-poke-pad`, `-stretcher`; `thrownAway` | yes |
| Trade threw away a usable N's PP Up (Mega Excadrill game 0, turn 9) | `strategy/nZoroark.ts` `keep` | `zoro-trade-keeps-pp-up-3` | yes |
| Trade threw away a Special Red Card that could be played before the Knock Out (Hydrapple game 0, turn 7) | `strategy/nZoroark.ts` `keep` | `zoro-red-card-played` | yes |
| The only N's Zekrom promoted to fall, over an empty Munkidori: nothing to copy next turn (Alakazam game 0, turn 8; Mega Lucario game 3, turn 9; Starmie game 5, turn 7; Hydrapple game 0, turn 4) | `bot.ts` `sacrifice` | `zoro-promote-keeps-zekrom`, `-2` | yes |
| A third Zorua or Fezandipiti ex took the space of the Pecharunt ex or Zekrom in hand that the attack needed (Hydrapple game 0, turn 5; Mega Excadrill game 0, turn 7) | `strategy/nZoroark.ts` `spacesForAttack` | `zoro-last-space-for-pecharunt`, `zoro-room-for-the-attack`; `crowdedOut` | yes |
| Cyrano took a Fezandipiti ex that was never benched, not the Pecharunt ex that brings the charged Zoroark ex in (Mega Lucario game 3, turn 10; game 0, turn 7) | `strategy/nZoroark.ts` `zoruaCharged` | `zoro-cyrano-takes-pecharunt` | yes |
| Subjugating Chains brought in an empty Zoroark ex, which retreated for the one at 20 HP left: 2 Prizes to a Budew (Dragapult game 2, turn 9) | `bot.ts`: on equal Prizes, the Knock Out that costs fewer cards (every deck with Chains) | `zoro-fresh-attacker`; `upThenRetreated` | yes |
| Janine's Secret Art gave 1 of its 2 Energy (Mega Excadrill game 1, turn 6) | `bot.ts` `janinePicks` | `nZoroark.test.ts` | yes |
| Chains sent up the Zorua with Energy, not the empty one (Starmie game 5, turn 4) | `bot.ts` `fodderSlot`: the least Energy | none | yes |
| Buddy-Buddy Poffin counted as finding N's Zekrom (found by the `thrownAway` check) | `canFetch.ts`: the HP limit (every deck) | `sequence.test.ts` | yes |
| 2 Prizes left, a Drakloak Knocked Out by Shred, and Adrena-Brain's 30 went on it and not on the Benched Budew for the game (Dragapult game 6, turn 13) | `moves.ts` (Dragapult review, 91ba988): the counters go to the Bench when the attack Knocks Out the Active anyway | `zoro-adrena-wins-on-budew` | yes |
| Secret Box for a 1-Prize Scratch, with Ultra Ball for Zekrom worth 2 Prizes (Hydrapple game 4, turn 5) | `koPlan.ts` `copierBenched`: the Knock Out search benches the Pokémon to copy, from the hand or with Poké Pad or Ultra Ball. Played on 120 times from this position: +0.86 ± 0.04 Prizes that turn, 96% won against 91% | `zoro-ball-zekrom-over-box` | yes |
| Secret Box paid with a Poké Pad and took one back, with the turn's Energy attached and the Darkness Energy in hand the one N's PP Up could have put on the Zoroark ex (Mega Lucario game 18 of seed 1000, turn 7) | `moves.ts` `discardScore`: that Energy pays first. `bot.ts` `takesBack` (every deck, see [shared switches](shared-switches.md)). Played on 100 times from there: 8% won before, 13% after (+5 ± 3) | `zoro-box-pays-energy-for-pp-up`; `discardedThenSearched` | yes |

Looked at and left:

| Suspect | Why | Kept |
|---|---|---|
| Ultra Ball held with two Zorua and no Zoroark ex (Mega Excadrill game 0, turn 5) | Holding it is right. Played on 96 to 120 times: the Zoroark ex now is 1.5 ± 0.1 Prizes worse two turns later (it comes up and falls for 2 Prizes in place of a Munkidori), and Cyrano and the same Ultra Ball set up the 2-Prize Knock Out next turn. The game was nearly lost either way (0 or 1 won) | no |
| Janine's Secret Art given to Trade with two Pokémon short of Energy (Dragapult game 2, turn 5) | Keeping it, or playing it with no attack left in the turn, is no better: 64 games played on, 94% won as played, 91% kept, 94% played. The misplay of that turn was the Energy (Munkidori takes the Budew), fixed above | no |
| N's PP Up given to Trade (Hydrapple game 4, turn 7) | Everything else in hand was kept too: Ultra Ball for Zekrom, Gravity Mountain against a Stage 2 deck | no |
| Ultra Ball for a Munkidori or a spare Zoroark ex, paid with the last cards (Starmie game 1, turns 4 and 10) | The Knock Out was set and an Item lock was possible: cards nothing else would use | no |
| A Zorua took the last space with Pecharunt ex drawn later in the turn (Alakazam game 0, turn 9) | Not known when it was benched. `crowdedOut` still flags it | no |

Fixed on 2026-12-25 (found by the check on every deck, shared code): Energy moved off a doomed Active went on a Zoroark ex that had
its 2 Darkness, with an empty Zorua beside it. `unwasted` now asks `betterHome` first (`zoro-energy-to-the-short-zorua`).

## Open, from the every-deck check after the Festival Lead review (2026-12-25)

Against Mega Lucario (check seed 1000, game 5, turn 4) Night Stretcher took a Darkness Energy after the turn's attachment, then Lillie's
Determination shuffled it away. Small: -3.0 ±4.8 on 100 playouts. `findShuffledAway` holds the Night Stretcher only for plans with `recover`.

## Open, from the every-deck check after the Dhelmise review (2026-12-25)

Against Mega Lucario (check seed 1000, game 13, turn 8) a lone N's Zorua passed with Buddy-Buddy Poffin in hand and a Budew in the deck,
and lost next turn with no Pokemon left. The plan plays Poffin only while a Zorua is in the deck (its `only` rule), and the other three
were in the discard pile. Played out, Poffin for Budew lost next turn 0 of 53 times, passing 53 of 53. No line won that game. The check
`leftAlone` doesn't see it: it counts Basics in hand, not cards that bench one.
