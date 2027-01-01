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

## The pilot

In training (2027-01-01).
