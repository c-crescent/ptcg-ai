# Hydrapple Meganium

Planned and tuned by Claude at the owner's request (2026-12-23): the owner gave the list and asked for the strategy to be worked
out. The plan is `src/ai/strategy/hydrappleMeganium.ts`. Self-play for it was limited to batches of 40 games, so every number here
is rough (about ±8 points for one win rate). Look-ahead off throughout.

## The idea

Wild Growth makes each Basic Grass Energy count as two, so Syrup Storm does 30 + 60 for each Grass card in play (30 + 30 without
Meganium). Grass cards for a one-hit Knock Out with Meganium: 6 for 340 to 380 HP, 5 for 280 to 330; 3 for Cynthia's Garchomp ex and
2 for N's Zoroark ex (weak to Grass). Teal Dance and Ripening Charge put the Grass down, Celebi's Traverse Time finds the lines.

Over 640 games (8 batches of two versions of the plan) the deck won 73% of the games with both Meganium and Hydrapple ex out by its
4th turn (96 games), 48% with Meganium alone (73), 41% with Hydrapple ex alone (49) and 40% with neither (422). Getting both out
is what is left to improve: Meganium is out by turn 4 in only about a quarter of the games.

## Win rates, fresh seeds (seed 3000, 40 games each)

| Opponent | Win rate | Opponent | Win rate |
|---|---|---|---|
| Mega Garchomp Z (no plan of its own) | 82.5 | Mega Excadrill | 52.5 |
| Cynthia's Garchomp | 77.5 | Slowking | 52.5 |
| N Zoroark | 75 | Mega Venusaur | 50 |
| Basic Box | 65 | Rocket's Honchkrow | 50 |
| Mega Rayquaza | 65 | Ethan's Typhlosion | 42.5 |
| Festival Lead | 62.5 | Mega Lopunny | 37.5 |
| Mega Lucario | 55 | Dragapult | 35 |
| | | Alakazam Dudunsparce | 32.5 |

Going first or second makes no clear difference: 47% first, 50% second (320 games).

## What was tried

| Idea | Result | Kept |
|---|---|---|
| Teal Dance with the hand's only Grass instead of attaching it; a search counts Grass that Teal Dance can still attach; Bayleef and Meganium before the Hydrapple line; one Dipplin for one Applin | Mega Lucario 35 → 40, Mega Excadrill 57.5 → 65 (one batch each) | yes |
| Bug Catching Set before Ultra Ball; Forest, Meganium and Hydrapple ex held back from discards; Night Stretcher for a Basic whose evolution is in hand | Mega Lucario +5.0 ± 6.1, Mega Excadrill 0.0 ± 5.1 | yes |
| Celebi always Traverse Time over Solar Cutter's 30; Forest to replace Risky Ruins | Dragapult +5.0 ± 5.0, Mega Lopunny +5.0 ± 3.5, Mega Lucario +2.5 ± 2.5 | yes |
| No hiding from Ethan's Typhlosion or Honchkrow until it is a Stage away (`oneShotNext`, every deck) | Ethan's Typhlosion -2.5 ± 8.4; it ends a wasted retreat in about half the games | yes |
| Meganium before the second Ogerpon ex on the board | -2.5 ± 1.8 (4 opponents, 160 games), and Meganium no sooner | no |
| Celebi fetched early (2nd on the board for 2 turns) | 80 games each: Dragapult 14 won, 3 lost; Mega Lopunny 12, 7; Mega Excadrill 8, 7; Mega Lucario 4, 12 | yes, not against Mega Lucario |
| Ripening Charge on the Active, not spread to the Bench | +0.6 ± 1.7 (4 opponents, 160 games): no difference | no |

A switch for going second can't be measured in self-play: `tune-par.mjs` has each side go first in half the games whatever the plan
says. Compare a run's win rates going first and second instead.

The shared changes left other decks where they were (40 paired games each): Mega Venusaur against Mega Lucario +2.5 ± 4.4 and
Ethan's Typhlosion -2.5 ± 5.6, Basic Box against Mega Lucario 0, Slowking against Rocket's Honchkrow 0.

## Still open

- Alakazam Dudunsparce, Dragapult and Mega Lopunny. The losses are mostly Active Ogerpon ex Knocked Out one a turn before the
  Stage 2s are out.
- Against Dragapult, 6 to 8 of 40 games had no attack before the bot's 4th turn.
- The turn's Energy sometimes goes on before an evolution that changes who should have it (Mega Lucario game 18, turn 5).
