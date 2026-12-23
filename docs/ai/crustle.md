# Crustle

The list is Ethan Hegyi's (27th at Regional Las Vegas, 2026-12-03, https://limitlesstcg.com/decks/list/32042), card for card. Planned
and built by Claude, reviewed by the owner (2026-12-23): "The deck is a wall deck, not a prize trade decks. It can win even through
deckouts. Even if a Kangaskhan dies early against an ex deck that's still fine, as long as they don't take the last prizes."

The plan is `src/ai/strategy/crustle.ts`; its turns are decided in `src/ai/wall.ts`, which runs only for a plan with a `wall`.

## The idea

- **In front:** Crustle, whose Ability stops all damage from Pokémon ex. Mega Kangaskhan ex instead while the opponent still has
  Alakazam, Ethan's Typhlosion, Thwackey (Festival Lead), Team Rocket's Honchkrow or Mega Garchomp Z ex (`tankAgainst`).
- **Prizes:** no second Mega Kangaskhan ex is put into play, and none at all once the opponent needs 3 Prizes or fewer, unless the
  Active would otherwise stand alone and fall.
- **Healing** waits until it decides whether the Active survives the next hit, or until all of it is used.
- **Boss's Orders** takes a Knock Out, first of all on what can damage Crustle; else it traps something that can't attack or retreat.
- **Deck race:** once the wall stands, optional draws stop unless the deck is at least 4 cards bigger than the opponent's.

## Win rates, fresh seeds (seed 60000, 100 games each, look-ahead off)

About ±2 to ±5 points each. Average 70%: 73% going first, 67% going second. 226 of the 1118 wins were deck-outs.

The bot chooses to go second, as planned with the owner, though it won 6 points more going first (800 games each, about ±2 on the
difference).

| Opponent | Win rate | First | Second | Won by deck-out |
|---|---|---|---|---|
| Alakazam Dudunsparce | 98 | 98 | 98 | 37 of 98 |
| Mega Venusaur | 96 | 98 | 94 | 21 of 96 |
| Basic Box | 96 | 96 | 96 | 7 of 96 |
| Hydrapple Meganium | 93 | 96 | 90 | 4 of 93 |
| Mega Garchomp Z | 91 | 98 | 84 | 44 of 91 |
| Mega Rayquaza | 90 | 90 | 90 | 3 of 90 |
| N Zoroark | 87 | 90 | 84 | 29 of 87 |
| Cynthia's Garchomp | 84 | 88 | 80 | 0 of 84 |
| Mega Excadrill | 79 | 82 | 76 | 22 of 79 |
| Dragapult | 65 | 70 | 60 | 34 of 65 |
| Slowking | 54 | 52 | 56 | 9 of 54 |
| Mega Lucario | 46 | 46 | 46 | 2 of 46 |
| Festival Lead | 39 | 50 | 28 | 4 of 39 |
| Rocket's Honchkrow | 38 | 50 | 26 | 3 of 38 |
| Mega Lopunny | 34 | 38 | 30 | 3 of 34 |
| Ethan's Typhlosion | 28 | 24 | 32 | 4 of 28 |

## What was tried

100 games per opponent on seed 1000 unless noted. One batch each, so differences under about 6 points prove little.

| Idea | Result | Kept |
|---|---|---|
| The shared rules with only a board and attackers, no `wall.ts` (40 games) | Mega Lucario 2.5, Dragapult 22.5, Mega Rayquaza 25, Festival Lead 30 | no |
| `wall.ts`, first version (40 games) | 30, 47.5, 90, 47.5 on the same four | yes |
| Thwackey marks Festival Lead for Mega Kangaskhan ex, not Dipplin (Hydrapple Meganium plays it too); no second Kangaskhan in a wall game | Hydrapple Meganium 40 (40 games) → 94 | yes |
| One Mega Kangaskhan ex at most against the tank decks too | Ethan's Typhlosion 9 → 23, Festival Lead 41 → 45, Alakazam 93 → 96 | yes |
| None put down once the opponent needs 3 Prizes, tank decks too | Mega Garchomp Z 83 → 90, Ethan's Typhlosion 23 → 25, Festival Lead 43 → 43 | yes |
| Mega Kangaskhan ex in front against Honchkrow | 27 → 40; seed 60000: 29 → 38 | yes |
| The same against Mega Lopunny and Slowking | 30 → 24, 60 → 54 | no |
| Crustle in front against Ethan's Typhlosion; against Festival Lead | 9 → 1; 41 → 30 | no |
| Two of the Dwebble line against the tank decks, not one | Typhlosion 23 → 29, Festival Lead 45 → 36; seed 60000: 28 → 24, 39 → 34 | no |
| Three of the line in every game | Festival Lead 45 → 31, Mega Lucario 44 → 41, Mega Lopunny 30 → 26, Typhlosion 23 → 28 | no |
| Dwebble Active going first too, not Mega Kangaskhan ex | within 1 point on five decks, Slowking 60 → 55 | no |
| A Prize given up in front weighs more | within 2 points on six decks | no |

## Known weak spots

- Decks whose one-Prize attackers go through the Ability (Ethan's Typhlosion, Honchkrow, Festival Lead) Knock Out a Pokémon most
  turns; more than half of the losses to Festival Lead and Honchkrow are from having no Pokémon left in play.
- Mega Lopunny's Spiky Hopper ignores the Ability, and Mega Froslass ex Knocks Out a benched Kangaskhan through Boss's Orders.
- Not measured with the reply look-ahead that live games use.
