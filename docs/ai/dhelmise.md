# Dhelmise

The list is Benjamin Ruan's (35th at Regional Las Vegas, 2026-12-03, https://limitlesstcg.com/decks/list/32045), card for card.
Planned and built by Claude, reviewed by the owner (2026-12-24), who added: "latias is also important if shuppet or bloodmoon
ursaluna is forced to be benched early, to preserve energy for attack. search for it with telepathic if needed".

The plan is `src/ai/strategy/dhelmise.ts`; its turns are decided in `src/ai/sneak.ts`, which runs only for a plan with `sneak`.

## The idea

- **Fill the discard pile.** Dhelmise's Vengeful Anchor does 30, or 170 once 4 Hide 'n' Sneak Pokémon (the Shuppet and
  Poltchageist lines) lie in its own discard pile. Explorer's Guidance, Gwynn, Ultra Ball and Prism Tower put them there, and
  Night Stretcher never takes back one the attack counts on.
- **The first four discards come first** (the owner, 2026-12-24, from a game where it benched Shuppet and ended on 3). Whenever
  the cards in hand can bring the pile to four this turn (`wayToFour`), it plays them, and Poké Pad and Ultra Ball fetch what is
  missing. Gwynn goes before Ultra Ball. Shuppet is benched only onto an empty Bench. The win rates below are from before this.
- **Find the turn's best attack first** (`bestTurn`): a small search over what is known (a Pokémon benched, a search, the turn's
  Energy, a discard, Latias ex or Run Away Draw to leave the Active Spot), with unseen draws as blank cards. A draw or a discard
  goes ahead of it only if that attack is still there afterwards.
- **One Energy per attacker**, the next one on the Dhelmise behind. An Energy on a Pokémon about to fall counts as lost.
- **One scale for every card** (`worth`): searches take the highest, discards give up the lowest.
- **Pokémon ex** go down only for the attack they make possible: Lillie's Clefairy ex against Dragons, Dudunsparce ex against
  boards of Pokémon ex, Bloodmoon Ursaluna ex late, Latias ex for a stuck Active.

## Not built from the plan

- Against Mega Lopunny, keeping the hand at 2 cards or fewer (Mega Froslass ex does 50 for each card). The deck lives on drawing.
- Against Alakazam, a rule for Banette and Sinistcha in front. Against Mega Excadrill, an earlier stop to optional draws: they stop
  at 7 cards left in every matchup.
- Latias ex goes down ahead of time only for a stuck Shuppet or Bloodmoon Ursaluna ex, as the owner said. For a stuck Dhelmise it
  comes only when it makes an attack possible that same turn.

## Win rates, fresh seeds (seed 60000, 100 games each, look-ahead off)

About ±3 to ±5 points each. Average 65% over 1700 games: 68% going first, 61% going second (about ±2.3 on the difference). The bot
chooses to go first (the owner's decision after these games; the plan had it going second).

| Opponent | Win rate | First | Second |
|---|---|---|---|
| Mega Garchomp Z | 100 | 100 | 100 |
| Mega Lucario | 90 | 92 | 88 |
| Crustle | 81 | 82 | 80 |
| Alakazam Dudunsparce | 80 | 90 | 70 |
| Ethan's Typhlosion | 75 | 76 | 74 |
| Dragapult | 73 | 74 | 72 |
| Festival Lead | 71 | 72 | 70 |
| Rocket's Honchkrow | 65 | 62 | 68 |
| Slowking | 62 | 70 | 54 |
| Basic Box | 59 | 64 | 54 |
| Mega Rayquaza | 57 | 66 | 48 |
| Mega Excadrill | 53 | 52 | 54 |
| Cynthia's Garchomp | 53 | 60 | 46 |
| Mega Venusaur | 51 | 58 | 44 |
| N Zoroark | 45 | 52 | 38 |
| Hydrapple Meganium | 43 | 48 | 38 |
| Mega Lopunny | 41 | 36 | 46 |

## What was tried

40 paired games against each opponent on seed 1000 (all 17, or the 13 without Mega Lucario, Mega Garchomp Z, Basic Box and
Festival Lead), so about ±1 to ±2 points on a difference.

| Idea | Result | Kept |
|---|---|---|
| The shared rules with no plan (60 games: Dragapult, Basic Box, N Zoroark) | 10 | no |
| `sneak.ts`, first version (17 opponents) | 62.5 | yes |
| Energy on a Pokémon about to fall counts as lost; a Hide 'n' Sneak Pokémon falling early counts as less; no Ursaluna benched ahead of time | +1.3 ± 1.3 | yes |
| A value for filling the discard pile; Ultra Ball sooner without a Supporter; Run Away Draw to leave the Active Spot; Matcha Spin prepared from 4 in the discard pile | +0.6 ± 2.0 | yes |
| Pokémon ex in front never count as quite safe; no Energy on Poltchageist or Shuppet for a scratch; Latias ex ahead of time only for Shuppet and Ursaluna; other Basics benched last | +2.3 ± 1.7 | yes |
| Dunsparce line first when nothing in hand draws; Supporters in hand don't hold back Lillie's Determination | +0.4 ± 1.7 | yes |
| Lillie's Determination with a small deck; draw whatever the deck size when they need 1 Prize | +0.6 ± 0.5 | yes |
| Ultra Ball at half the usual gain, always | -5.0 ± 2.9 (cut short) | no |
| Draw first even if the attack gets worse; Explorer's Guidance higher; Gwynn higher; 30 damage worth less; Prism Tower paid with better cards | -0.6, -0.4, -1.0, -1.0 (±1); the last not finished | no |
| Pokémon ex costlier to bench; fuller value for filling; Energy on weak attackers costlier; Explorer's Guidance held back once set up | 0.0 to +0.4 ± 1 | no |
| A lost Energy costs 22 instead of 12 | +1.7 ± 0.8, then -1.5 ± 0.7 on seed 20000 (650 games) | no |
| The same with Lillie's Determination played more often | -0.3 ± 1.3 on seed 20000 | no |
