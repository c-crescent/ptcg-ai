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

`par.test.ts` now records the subject's board at the end of its turns 1–3 (`board`) and its hand at the start of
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
