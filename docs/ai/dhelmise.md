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
  missing. Gwynn goes before Ultra Ball. Shuppet is benched only onto an empty Bench.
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
  comes only when it makes an attack possible that same turn, or when her free retreat keeps the turn's Energy on the next Dhelmise.

## Win rates

The current matchup win rates are in `tournament-standings.md`. Before the "first four discards" rule the deck
averaged 65% over 1700 games (seed 60000, 17 opponents): 68% going first, 61% going second (about ±2.3 on the difference). The bot
chooses to go first (the owner's decision after these games; the plan had it going second).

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

### Lost games read one by one (2026-12-24)

40 games each against Mega Excadrill and Mega Lucario on seed 1000, look-ahead off. "Audit" is `scripts/audit.mjs` over those 40 games:
points of win rate against Mega Excadrill / Mega Lucario.

| Idea | Audit | Kept |
|---|---|---|
| A discard that can bring the pile to four takes the Hide 'n' Sneak Pokemon first (Ultra Ball gave up two others and kept Shuppet for an empty Bench) | +2.5 ± 1.7 / -0.1 ± 0.3 | yes |
| Going from three to four is not held back by the lower cost of losing a Hide 'n' Sneak Pokemon in front | +0.5 ± 0.7 / no change | yes |
| With no Energy for an attacker, Gwynn's last discard is not benched first | +0.3 ± 0.5 / 0.0 | yes |
| Telepathic Psychic Energy goes on whoever is in front when it finds the first Dhelmise | no change / +0.2 ± 0.2 | yes |
| Explorer's Guidance with 7 to 13 cards left when they need 1 Prize | 0.0 / no change | yes |
| Telepathic Psychic Energy never benches a fourth Dhelmise | 0.0 ± 0.4 / +0.9 ± 0.4; but in the 300 games below its games went 1 won, 7 lost against Mega Lucario and 11 to 11 against Mega Excadrill | no |
| The last Bench spot for a first Dunsparce | -0.5 ± 0.8 / 0.0 ± 0.2 | no |
| Searches count the Dhelmise that Telepathic Psychic Energy will bring | -0.7 ± 1.5 / -1.1 ± 0.8 | no |
| Prism Tower wanted, and the Dunsparce line not, under Team Rocket's Watchtower | +0.6 ± 1.8 / no change (40 games: +2.5 ± 4.4) | no: its searches lost 1.6 ± 2.4 each |

The first six together, 300 paired games: Mega Excadrill 54.0 to 55.3 (+1.3 ± 2.0), Mega Lucario 90.0 to 88.3 (-1.7 ± 1.0). The five
kept have not been played in 300 games without the sixth.

## Misplay review (2026-12-25)

64 games read move by move: 8 against each of Mega Lucario, Mega Excadrill, Dragapult and N Zoroark on seed 270000, then the same on
seed 271000 with the fixes in. The look-ahead was off. The win rate was not measured. All of it is in `sneak.ts`.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Night Stretcher left alone when only a Hide 'n' Sneak Pokemon it could take makes the attack (Banette for Puppet Pull) | It may take one, at a cost, for an attack it makes possible | `dh-stretcher-takes-banette` | yes |
| Gwynn sat in hand with nothing to discard, while Ultra Ball or Poke Pad could have found her a Pokemon | `gwynnWith`: she counts as playable once a search feeds her (`filling`, `gwynnWaits`) | `dh-ball-feeds-gwynn`, `dh-ball-feeds-gwynn-2` | yes |
| A card found and then shuffled away by Lillie's Determination the same turn; also Night Stretcher's Dudunsparce, open since the Festival Lead review | `findWorth`: a find that isn't played this turn is worth little when Lillie's Determination comes. The searches and Night Stretcher use it | `dh-pad-not-shuffled`, `dh-ball-not-shuffled`, `dh-stretcher-not-shuffled`, check `findShuffled` | yes |
| A Dudunsparce fetched only for Gwynn to discard | The same `findWorth` | `dh-ball-not-dudunsparce-for-gwynn` | yes |
| Ultra Ball paid with Telepathic Psychic Energy on the first turns, with other cards to give up | It is the Energy to keep while it still brings a Dhelmise | `dh-ball-keeps-telepathic` | yes |
| A lone Pokemon left with an empty Bench and a Basic in hand | `exposure` counts it as losing the game; any Basic may go down then | `dh-lone-dhelmise`, `dh-last-body-latias`, new check for every deck: `leftAlone` | yes |
| Lillie's Clefairy ex benched as that body when they needed 2 Prizes, with a Dhelmise one Night Stretcher away | When the turn already brings a one-Prize body, no Pokemon ex goes down for it | `dh-no-clefairy-as-body` | yes |
| Telepathic Psychic Energy benched Latias ex, Lillie's Clefairy ex or Shuppet that did nothing | They cost something in that search, more when they need 2 Prizes, and nothing for an empty Bench | `dh-telepathic-no-latias`, `dh-telepathic-no-latias-2`, `dh-telepathic-two-dhelmise` | yes |
| The next Energy on the damaged one of two Dhelmise | The undamaged one first | `src/ai/dhelmise.test.ts` | yes |
| Prism Tower paid with good cards "before the shuffle" in a turn that played Boss's Orders, so no shuffle came | With Boss's Orders in the turn's attack, Lillie's Determination isn't the Supporter | `dh-no-toll-before-boss` | yes |

Dropped:

| Idea | Why | Kept |
|---|---|---|
| Searches count a Basic as worth little when the Bench has no room for it | Built and taken out: a Knock Out next turn usually frees a spot, and 3 of the review's turns got worse | no |
| Ultra Ball doesn't discard a Dudunsparce to find a Dunsparce (Dragapult, seed 271002, turn 9) | Not built: seen once, other Dudunsparce were left in the deck | no |
| Dunsparce in the last Bench spot | Seen again; measured and rejected before (table above) | no |

Looked like misplays and weren't: Matcha Spin and Tenacious Tail came to the same (N Zoroark, seed 270001); no Run Away Draw under
Team Rocket's Watchtower; a Dudunsparce kept as the only Pokemon on the Bench; a hurt Dhelmise in front of an opponent who wins anyway.

The every-deck check (20 games a deck against Mega Lucario): only Dhelmise's games changed, 12 of 20, and none of the changed turns was
worse. Judgement calls wait for the owner in the project's `misplay-review/for-tom.md`. Not looked at: games
against the other opponents.

## A game log from the owner (2026-12-30, against Mega Venusaur, lost)

The log's seed is 3508093712. "Played out" is 200 to 280 games from the position, the bot on both sides, look-ahead off: points of win rate.

| Idea | Played out | Kept |
|---|---|---|
| Telepathic Psychic Energy went on a stuck Clefairy ex and was discarded to retreat (turn 5). On the Benched Dhelmise it finds Latias ex: free retreat, the same attack, and the Energy stays (`energyKept` in `sneak.ts`, puzzle `dh-latias-keeps-the-energy`) | +13.4 ± 4.2 there. It changed 3 of 60 other games: Mega Venusaur -7.5 ± 5.0, Mega Lucario 0.0 ± 0.0, Mega Excadrill 0.0 ± 4.6 | yes: the owner's rule for Latias ex. No 300-game batch played |
| The same credit whenever the turn's Energy stays on a Benched Dhelmise, with the attack there anyway | not played out | no: the Energy went before Gwynn's draw (Mega Venusaur, seed 3015, turn 6) |
| Prism Tower keeps Night Stretcher and discards Boss's Orders (turn 5) | +0.7 ± 3.4 | no |
| Latias ex to swap a hurt Dhelmise for a fresh one, with no attack (turn 9) | -6.4 ± 2.4 | no |
| Run Away Draw although only a Pokemon ex can come up and they need 2 Prizes (turn 15) | +1.1 ± 0.6 (0 to 1.1% won) | no: not built, the game was lost by then |
