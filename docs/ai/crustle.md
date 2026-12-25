# Crustle

The list is Ethan Hegyi's (27th at Regional Las Vegas, 2026-12-03, https://limitlesstcg.com/decks/list/32042), card for card. Planned
and built by Claude, reviewed by the owner (2026-12-23): "The deck is a wall deck, not a prize trade decks. It can win even through
deckouts. Even if a Kangaskhan dies early against an ex deck that's still fine, as long as they don't take the last prizes."

The plan is `src/ai/strategy/crustle.ts`; its turns are decided in `src/ai/wall.ts`, which runs only for a plan with a `wall`.

## The idea

- **In front:** Crustle, whose Ability stops all damage from Pokémon ex. Mega Kangaskhan ex instead while the opponent still has
  Alakazam, Ethan's Typhlosion, Thwackey (Festival Lead), Team Rocket's Honchkrow or Mega Garchomp Z ex (`tankAgainst`).
- **Prizes:** no second Mega Kangaskhan ex is put into play, and none at all once the opponent needs 3 Prizes or fewer, unless the
  Active would otherwise stand alone and fall. None goes down behind the Dwebble line in front either, unless it would stand alone
  and fall; Lumiose City fetches a Dwebble first.
- **The turn's Energy** goes on an Active Dwebble that Ascension turns into Crustle this turn.
- **Their last Prize:** with Crustle in front nothing more goes to the Bench. Its Knock Out ends the game anyway, and anything
  behind it is an easier target for Boss's Orders.
- **Healing** waits until it decides whether the Active survives the next hit, or until all of it is used. About to lose, all of it is played.
- **Boss's Orders** takes a Knock Out, first of all on what can damage Crustle; else it traps something that can't attack, retreat
  or leave by its own Ability.
- **Deck race:** once the wall stands, optional draws stop unless the deck is at least 4 cards bigger than the opponent's.

## Win rates

The current matchup win rates are in `tournament-standings.md`. Before the fixes of 2026-12-24 the deck averaged 70% over
16 opponents (seed 60000, 100 games each): 73% going first, 67% going second. 226 of the 1118 wins were deck-outs.

The bot chooses to go second, as planned with the owner, though it won 6 points more going first (800 games each, about ±2 on the
difference).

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

## Game-by-game fixes (2026-12-24, vs Mega Lucario and Mega Excadrill)

Read from 40 games per opponent (seed 100000, on f5bcdd4), then priced and measured on 5d6dfa7. In about half of the 20 losses to Mega Lucario, Boss's Orders or
Hariyama's Heave-Ho Catcher brought up a Mega Kangaskhan ex, or the last Basic, that didn't have to be on the Bench.

The five kept ideas together, 300 paired games each, Crustle's side only, seed 110000, no look-ahead (live games use it, so the
gain there can be smaller):

| Opponent | Before | After | Difference |
|---|---|---|---|
| Mega Lucario | 48.0 | 56.7 | +8.7 ± 2.1 (33 games won that were lost, 7 the other way) |
| Mega Excadrill | 75.7 | 85.7 | +10.0 ± 1.9 (33 and 3) |

Each alone, by the audit of the 80 small-batch games (Mega Lucario, Mega Excadrill):

| Idea | Result | Kept |
|---|---|---|
| The turn's Energy on an Active Dwebble for Ascension; it went on a Benched one when the Active would fall next turn | +2.2 ± 0.9, +1.4 ± 0.9 | yes |
| No Mega Kangaskhan ex behind a Dwebble in front, unless it would stand alone | +1.6 ± 1.0, +1.4 ± 0.7 | yes |
| Nothing benched behind Crustle at the opponent's last Prize | +5.1 ± 4.7, +5.2 ± 5.2 | yes |
| Lumiose City before a Mega Kangaskhan ex goes down "not to stand alone" | about +45 a play, 4 plays | yes |
| Lumiose City never fetches Mega Kangaskhan ex to a Bench that has someone | lost 12 to 44 a play with Mega Kangaskhan ex in front | only with the Dwebble line in front |
| No Mega Kangaskhan ex behind a lone Crustle that holds next turn, whatever Prizes they need | +0.0 ± 0.2, +0.5 ± 0.5 | yes: only a target there |
| With no Basic in reach, Lillie's or Petrel before a 1-Prize Boss's Orders | -1.0 ± 0.7, -0.2 ± 0.2 | no |
| Their Watchtower replaced before the turn's draws | no play, -0.2 ± 0.2 | no: nothing gained |
| Azurill benched before Lillie's shuffles it away | 0.0, 0.0 (5 plays) | no: nothing gained |
| Petrel takes Hilda or Lillie's when the Active is short of Energy | +0.1 ± 0.1, -0.1 ± 0.1 (5 plays) | no: nothing gained |

Puzzles: `src/ai/puzzles/crustle.json`. The rules also apply against the other decks Crustle walls against; they are
in the standings.

## Known weak spots

- Decks whose one-Prize attackers go through the Ability (Ethan's Typhlosion, Honchkrow, Festival Lead) Knock Out a Pokémon most
  turns; more than half of the losses to Festival Lead and Honchkrow are from having no Pokémon left in play.
- Boss's Orders takes a 1-Prize Knock Out and leaves a charged Hariyama it can't Knock Out, which breaks Crustle next turn (check
  seed 1000 vs Mega Lucario, game 13, turn 12: bringing it up +21.3 ± 4.0 points in 160 playouts). A question for the owner.
- Mega Lopunny's Spiky Hopper ignores the Ability, and Mega Froslass ex Knocks Out a benched Kangaskhan through Boss's Orders.
- Not measured with the reply look-ahead that live games use.

## Misplay review (2026-12-25)

64 games read or replayed: 8 against each of Mega Lucario, N Zoroark, Festival Lead and Mega Lopunny on seed 280000, all read move by
move, then the same on seed 281000 with the fixes in, reading the first turn that differs from the old code. The look-ahead was off. All
of it is in `wall.ts`. The win rate was not measured. The old and the final code won 46 and 41 of the same 84 games
(those 64 and the 20 of the check), too few to tell.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Buddy-Buddy Poffin kept while a lone Pokémon falls next turn (Festival Lead 0, 6), or Petrel not used for it | `poffinFinds`: with no Dwebble left, Azurill for an empty Bench | `crustle-poffin-when-alone`, `crustle-poffin-for-azurill`, new check for every deck: `poffinLeft` | yes |
| Hilda with a lone Dwebble in front, Petrel in hand for Poffin (4 games) | Petrel first when Ascension brings the Crustle anyway | `crustle-petrel-not-hilda-when-alone` | yes |
| Hilda took the last Crustle in the deck, so Ascension found none (4 games) | She leaves it | `crustle-hilda-leaves-one-for-ascension` | yes |
| 3 Energy paid to retreat with Switch in hand (N Zoroark 0) | Air Balloon or Switch first for 2 Energy or more | `crustle-switch-not-three-energy`, new check for every deck: `switchHeld` | yes |
| 3 Energy paid to retreat a ready Crustle that the Jumbo Ice Cream in hand would keep standing (Mega Lucario, seed 1004, 1006) | It heals and attacks | `crustle-ice-cream-not-a-retreat` | yes |
| Run Errand before a Lillie's Determination that shuffles its cards away (check `drawShuffled`, 3 in 20 games before, 0 after) | Run Errand after her | `src/ai/crustle.test.ts` | yes |
| Lillie's Determination shuffled away a Boss's Orders that wins next turn (N Zoroark 5) | `handWinsNextTurn` | `crustle-keeps-the-winning-boss` | yes |
| Hero's Cape shuffled away or unused (N Zoroark 2, 6; Mega Lopunny 1, 7) | `capeTarget`: also a Dwebble that ascends, and a Mega Kangaskhan ex it saves or that is worth their last Prizes | `crustle-cape-on-ascending-dwebble`, `crustle-cape-on-the-last-kangaskhan` | yes |
| Petrel took an Item under an Item lock (N Zoroark 6) | Such a find is worth little | `crustle-no-item-search-under-lock` | yes |
| Heals kept while Mega Kangaskhan ex left the front, where only the Active can be healed (N Zoroark 4, Festival Lead 1, 2) | `healLeaving` | `crustle-rice-ball-before-leaving`, `crustle-rice-balls-before-the-switch` | yes |
| Heals kept in hand on the turn before the Active falls for their last Prizes (four Tasty Rice Balls, Mega Lopunny seed 281005) | Played: the threat is the worst they could do, not what they will | `crustle-heals-when-about-to-lose` | yes |
| Pokégear 3.0 kept in that position, with no Boss's Orders to stall with | It looks for one before another Supporter is played | `crustle-pokegear-when-about-to-lose` | yes |
| Boss's Orders on a Dudunsparce as a trap: it leaves by its own Ability (3 games against Mega Lopunny) | `leavesByItself`: Run Away Draw and Teleporter are skipped, for every deck (`shared-switches.md`) | `crustle-no-gust-on-dudunsparce`, new check for every deck: `gustedLeaver` | yes |
| Boss's Orders on a bare Solrock with a charged Makuhita or Hariyama falling just the same | On equal Prizes the one with Energy (`gustValue`) | `crustle-gust-the-charged-attacker` | yes |
| The turn's Energy before the Hilda that finds the right one (3 games) | Hilda first when she is the Supporter anyway | none: seen in the replays | yes |
| Lumiose City played with no Dwebble left to find, or used to add a second to fourth Mega Kangaskhan ex | Only for a Dwebble, or a Pokémon that is alone | none: seen in the replays | yes |
| One of Festival Lead's two attacks a turn counted, so Crustle and Dwebble looked safe | `twice` in `wall.ts` counts both | `crustle-poffin-when-alone` | yes, for this deck only (see `shared-switches.md`) |

Dropped:

| Idea | Why | Kept |
|---|---|---|
| Hero's Cape on any Mega Kangaskhan ex in front, so that Lillie's Determination doesn't shuffle it away | Built and taken out: -18.9 ± 3.2 points (check seed 1000 vs Mega Lucario, game 7, turn 2). Back in the deck, Petrel finds it for a Crustle (`crustle-cape-not-on-an-early-kangaskhan`) | no |
| Mega Kangaskhan ex benched before Lillie's Determination, to take the place of an Azurill that falls for their last Prize (Mega Lucario seed 1009, turn 12) | Built and taken out: Hariyama Knocks Kangaskhan Out too (Weakness) | no |
| Pokégear when about to lose, also with a Boss's Orders in hand | It spent two of them for a second Boss's Orders and an Eri (Festival Lead 6, turn 11) | no |
| Boss's Orders on Fan Rotom for a turn's delay (Mega Lopunny seed 1002, turn 19) | Not built: one Energy and it retreats | no |

Looked like misplays and weren't: heals on a turn that wins; Lillie's Determination not played while the wall stands (deck race);
Festival Grounds on turn 1 against N Zoroark; a paid retreat with Air Balloon in hand while the Active wears Hero's Cape; Mega
Kangaskhan ex benched at 3 Prizes when Crustle would fall alone; nothing benched at their last Prize.

The every-deck check on 8a48bc3 (20 games a deck against Mega Lucario; 8 a deck against Mega Lopunny and Festival Lead): only Crustle
plays differently, except for one turn each of Cynthia's Garchomp, Dragapult and Mega Lucario against Mega Lopunny (the shared
Dudunsparce rule). The first changed turn of every game was read, and part of them played out. Two were worse. One was the Hero's Cape rule above, taken out. The
other is small and open: Hilda's Growing Grass Energy went on a lone Crustle, not the Spiky Energy in hand (-2.3 ± 0.8, game 18, turn 9).
Judgement calls wait for the owner in the project's `misplay-review/for-tom.md`. Not looked at: games against the other
opponents, and live games with the look-ahead.
