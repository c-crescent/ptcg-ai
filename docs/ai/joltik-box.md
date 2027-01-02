# Joltik Box (ASC format)

All results are against the other nine ASC decks, without the look-ahead. The owner has given no game plan for this deck: everything
here is our own reading of the list and of the games.

## How the bot plays it

- `src/ai/strategy/asc/joltikBox.ts` is the plan.
- Jolting Charge (one Energy for four from the deck) is the best turn while no Lightning Pokémon ex has three Energy, also later in the game.
- Then the attacker that answers the board: Pikachu ex (300), Miraidon ex (220), Iron Hands ex (an extra Prize).
- Fezandipiti ex is the deck's only draw: found and benched after every Knock Out, whatever the hand.

## Misplays fixed (read from 40 games against 5 opponents)

- **The turn's Energy went onto Pikachu ex while a bare Joltik stood in front**, so Jolting Charge wasn't used (Metal Energy's rule came first).
- After a Knock Out, Nest Ball and Ultra Ball took another attacker, or stayed in hand, instead of Fezandipiti ex.
- Arven took Pokégear 3.0 with no Energy in hand, or no Air Balloon with Joltik stuck on the Bench behind an Active that couldn't retreat.
- Joltik evolved into Galvantula, or stayed on the Bench after turn 3, with no attacker loaded.

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 34.0 % | |
| Energy on the Active Joltik first, Fezandipiti ex after Knock Outs, Arven for Earthen Vessel or Air Balloon | +8.3 ± 1.8 | yes |
| Jolting Charge after turn 3 too, Galvantula held while nothing is loaded | +0.0 ± 1.1 | yes: level, and both were clear misplays |
| Arven behind Crispin while nothing is loaded, no Air Balloon for an Active Pikachu ex | −0.9 ± 0.5 | no |
