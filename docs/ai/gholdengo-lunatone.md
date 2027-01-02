# Gholdengo Lunatone (ASC format)

The first ASC deck to be tuned, and the benchmark for the other nine (owner, 2027-01-01: "a relatively simple deck that shall act as
benchmark for all the others"). All results are against the other nine ASC decks, without the look-ahead.

## The owner's game plan (2027-01-01)

1. Solrock and Lunatone are the early attackers and draw, as in Mega Lucario.
2. Upgrade to Gholdengo ex as soon as possible to draw more. Make It Rain is the main attack, and Earthen Vessel finds its fuel.
3. Superior Energy Retrieval gets the spent Energy back to attack again.
4. Mega Lopunny ex is for walls (Crustle, Cornerstone Mask Ogerpon ex), and for a cheap 230 damage, since Make It Rain costs a lot.
5. Fezandipiti ex draws.
6. Picnic Basket answers Bench damage, such as Dragapult's.
7. Legacy Energy is to be attached for an attack, not discarded: it can't be recovered.

**Ideal board:** Solrock, Lunatone and 2 Gholdengo ex. The other slots (a third Gholdengo ex, Fezandipiti ex, Mega Lopunny ex) as needed.
The cards that find Pokémon set this up as soon as possible. Professor Turo's Scenario heals when necessary. With Air Balloon or Turo, the
Active Gholdengo ex draws 2, goes back, and the next one draws 2 as well: 4 cards instead of 3.

## How the bot plays it

- `src/ai/strategy/asc/gholdengoLunatone.ts` is the plan.
- `src/ai/coinPivot.ts` is the 4 cards with Air Balloon. It retreats only when that is free, the other Gholdengo ex can attack as well
  and isn't easier to Knock Out. Turo's Scenario isn't used for it, only to save a damaged Pokémon (`tries`).
- `src/ai/fuel.ts` (`fuelAttack` in the plan): Lunar Cycle and the turn's Energy don't take the Energy that a Knock Out with Make It Rain
  needs this turn.
- Fighting Energy is attached only to Solrock, and only while no Gholdengo ex is in play. This is our rule, not the owner's: the plan above
  names only Legacy Energy to attach.

## Misplays fixed (read from games)

- Lunar Cycle discarded the Energy that the Knock Out needed: 4 in hand, 200 damage instead of 250.
- The turn's Energy went onto a Pokémon when it was 50 damage short in hand.
- Legacy Energy went to Solrock, or was discarded with Make It Rain.
- Make It Rain discarded Metal Energy before Fighting Energy, and the next Gholdengo ex had nothing to attack with.
- The Active's Coin Bonus (1 more card while Active) was used after it had left the Active Spot.
- Superior Energy Retrieval discarded the Hilda that would have found the first Gholdengo ex.
- Buneary filled the Bench before the ideal board was there.
- Picnic Basket was played when it healed the opponent more.

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 64.5 % | |
| Free-retreat pivot, Energy on Solrock only before Gholdengo ex, Legacy Energy, Picnic Basket and Air Balloon rules | −2.4 ± 1.6 | yes: the owner's plan, and the misplays it showed are fixed below |
| The same without the pivot | −1.5 ± 1.4 | no: level, and the owner asked for the pivot |
| The same with Energy on Solrock all game | −1.5 ± 1.6 | no: level |
| Fuel kept for the Knock Out (`fuel.ts`), Metal Energy discarded last | +2.6 ± 2.1 against the first plan | yes |
| Lunatone and Solrock searched before the second Gimmighoul | −0.4 ± 1.5 | yes: level, and it is the owner's ideal board |
| Superior Energy Retrieval only with Gholdengo ex in play, Hilda kept, Buneary later | +1.3 ± 0.9 | yes |
| All together | 67.9 %, +3.4 ± 2.3 against the first plan | yes |

N's Zoroark is the worst matchup (36.5 %).

## The pilot (2027-01-02): 70.7 → 82.1 %

A self-taught pilot (`pilot.md`), the deck's live bot: `src/ai/pilot/asc/Gholdengo Lunatone.json`. To go back to the plan alone, delete that
file and put the deck back in `UNTUNED`. **Compare the other nine decks with this table**: 468 paired games (52 an opponent), seed 680000, full-strength
opponents that play their plans, without the look-ahead.

| Opponent | Plan | Pilot | Paired difference |
|---|---|---|---|
| Charizard Pidgeot | 55.8 % | 65.4 % | +9.6 ± 7.9 |
| Dragapult Dusknoir | 65.4 % | 73.1 % | +7.7 ± 8.2 |
| Froslass Munkidori | 96.2 % | 92.3 % | −3.8 ± 4.7 |
| Gardevoir | 90.4 % | 98.1 % | +7.7 ± 3.7 |
| Grimmsnarl Froslass | 61.5 % | 78.8 % | +17.3 ± 8.1 |
| Joltik Box | 55.8 % | 86.5 % | +30.8 ± 8.0 |
| Mega Absol Box | 78.8 % | 94.2 % | +15.4 ± 5.1 |
| N's Zoroark | 53.8 % | 67.3 % | +13.5 ± 8.3 |
| Raging Bolt Ogerpon | 78.8 % | 82.7 % | +3.8 ± 6.7 |
| **All** | **70.7 %** | **82.1 %** | **+11.3 ± 2.3** |

Training: the seeds and settings of `scripts/pilot-build.mjs`, with two graded batches (after one, its choice of turn end gave up 4.7 points
against the plan's 5.1; after two, 3.9 against 6.9). It thinks about 24 s a game; in the browser its slowest move took 2.1 s.

**What went wrong first.** Two mistakes, both now avoided by the script and [the steps](pilot-new-deck.md):

- It was compared with the plan's quick version, which skips the long Knock Out searches, in the quick test and in each decision. It beat
  that one and lost to the real plan. An ASC pilot's lines now have to beat the real plan (`usual` in `pilot/judge.ts`).
- Its net overrates Energy in play. 481 lines it chose over the plan's in 72 games were played to the end of the game: the 141 that added a
  Fighting Energy claimed +5.2 points and lost 4.8 ± 1.4, the other 340 won 5.2 ± 1.2. `wastesFuel` (`fuel.ts`) leaves such lines out.

| Idea | Result | Kept |
|---|---|---|
| Pilot as trained, compared with the quick plan | 468 games, seed 670000: 72.2 → 69.2 %, −3.0 ± 2.6 | no |
| ... lines have to beat the real plan | 144 games, seed 660000: +4.2 ± 4.5 | yes |
| ... and no fuel attached where the plan wouldn't | 468 games, seed 680000: **+11.3 ± 2.3** | yes |

## The owner's game against it (2027-01-02)

The owner beat the live bot with Charizard Pidgeot and sent the log. `node scripts/replay.mjs <log> --why` lists every decision with its reason,
and the plan's move where the pilot overruled it. Most silly moves were the pilot's: its lines didn't have to keep to the plan's rules.

| Turn | Move | Whose | Now |
|---|---|---|---|
| 2 | A second Lunatone on the Bench, which was then full | pilot | its lines keep to `benchOnly` (`offPlan`, `pilot/rules.ts`) |
| 2 | Superior Energy Retrieval for one Fighting Energy, discarding Fezandipiti ex and Picnic Basket | pilot | its lines keep to `uses` |
| 6 | Fighting Energy on a Benched Gimmighoul | plan | `keepFuel` (`fuel.ts`) |
| 8 | Boss's Orders on Chi-Yu for 70 damage, no Knock Out | pilot | only when the plan sees a Knock Out with it |
| 8 | Poké Pad that the plan would take nothing from | pilot | such a search is left out |
| 10 | Metal Energy attached with Legacy Energy in hand: 50 damage less, and 2 Prizes for the Knock Out instead of 1 | plan | Legacy Energy goes on the attacking Gholdengo ex first |

Looked at and left: Poké Pad on turn 6 (it looked for Buneary, and nothing told it that it wasn't there); the Knock Out on Tatsugiri with a badly
damaged Gholdengo ex (it couldn't retreat, and had Energy for 200 damage at most); 200 damage on Charizard ex on turn 10 (nothing could be Knocked Out).

Measured on main of that day (five other decks' plans had changed since the table above), without the look-ahead. The fixes are kept because the moves were
plainly wrong, not because they win more games against bots:

| Idea | Result | Kept |
|---|---|---|
| The pilot with all of these fixes against the one the owner played | 234 games, seed 690000: 86.3 → 84.2 %, −2.1 ± 2.3 | yes: level, and the misplays are gone |
| The plan's two fixes alone | 468 games, seed 640000: 71.3 → 70.4 %, −0.9 ± 1.6 | yes: level |
| ... with spare Fighting Energy still going on a Benched Solrock | −1.3 ± 1.3 against the row above | no |
| ... without Legacy Energy first | +0.4 ± 0.3 against the plan's two fixes | no: the owner's plan saves it for an attack |

Joltik Box went down both times (−9.6 ± 6.9 plan alone, −16.7 ± 7.8 with the pilot). Neither half of the plan's fixes explains it; Mega Absol Box and
N's Zoroark went up as much (+16.7 and +12.5). Probably chance at 24 games a row, and the first place to look if it comes back.
