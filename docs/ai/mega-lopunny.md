# Mega Lopunny: bot assumptions

From the bootstrap Q&A (2026-12-08). The deck list is `src/opponents/decks/Mega Lopunny.txt`. The plan is
`src/ai/strategy/megaLopunny.ts`. **Status**: ✅ in the plan, ⚠️ partly, ❌ needs new bot code.
Measured vs Dragapult: see "Game-by-game fixes" below.

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Co-main attackers: Mega Lopunny ex and Mega Froslass ex. Secondary: Dudunsparce ex, Fan Rotom. | ✅ attackers |
| 2 | Go first (Fan Call on turn 1). | ✅ goFirst |
| 3 | Board: 1 Buneary (→ Lopunny), 2 Dunsparce (→ Dudunsparce), 1 Snorunt (→ Froslass), then the second Buneary. A Dunsparce or Dudunsparce stays benched as the free pivot: searched again whenever the Bench has none, and a Dudunsparce for a Dunsparce that can evolve. | ✅ board, `PIVOT_SEARCH` |
| 4 | Whoever Knocks Out attacks (a 1-Prize attacker that already does stays). When both Megas can, Lopunny attacks (Froslass stays safe on the Bench). Otherwise, the bigger hit. | ✅ `pivot.ts` ranks each Benched Pokémon as if moved up this turn (with the turn's Energy from the hand): Prizes, then Lopunny between Knock Outs, then damage |
| 5 | Lopunny reaches the Active for Gale Thrust's 230 by: Dudunsparce's Run Away Draw from the Active, Abra's Teleporter, or a retreat. No Switch cards in the list. | ✅ `pivotStep`: when a Benched Pokémon moved up hits better than the Active, pivot (escaping Ability first, then a retreat). It runs after evolving, before other Abilities. Run Away Draw stays above 8 cards in the deck unless the pivot takes a Prize. `pivotPromotion` then promotes whoever hits best. The plan's `movedUpAttackers: ['Mega Lopunny ex']` turns it on |
| 6 | Stuck (Lopunny Active, no pivot): with Air Balloon on it and a second Lopunny Benched, retreat for free into the Benched one (Balloon swap). Otherwise Spiky Hopper 160. | ✅ a `pivotStep` retreat. Pivot in front: between turns, `pivotPromotion` promotes a pivot ahead of a waiting Lopunny (an escaping Ability, then a retreat payable with next turn's Energy, a ballooned Lopunny only while a second one waits) |
| 6b | Re-entry: a Lopunny that attacked last turn retreats into a Benched Dudunsparce or Abra, which escapes (Run Away Draw, Teleporter), and the same Lopunny is promoted again for 230. Only when it then hits better, with what the retreat leaves it and the turn's Energy. | ✅ `reEntry` in `pivot.ts` |
| 7 | Froslass: Resentful Refrain. Absolute Snow only when Refrain would do 50 or less (opponent's hand ≤ 1). | ✅ attacks |
| 8 | Against Fighting main attackers (Mega Lucario, Garchomp), Froslass ex is the only main attacker: board, Fan Call (Snorunt), Hilda, Energy and promotion go Froslass first. Lopunny (weak to Fighting) is secondary. | ✅ `later` plan, `fightingMains` (the opponent's main attackers by their plan, Fighting in `remaining`) |

## Pokémon
- Starting Active: Dunsparce, Fan Rotom, Abra, Psyduck, Snorunt, Buneary. ⚠️ Selectors go by name, so the bot can't prefer the TEF Dunsparce (retreat 0) over JTG.
- Fan Call: 1 Buneary + 2 Dunsparce. ✅ search `from: ['Fan Call']`
- Fan Call goes first: a held Fan Rotom is benched on the first turn (`needs.ts`), and with none in play Poffin takes it, unless Watchtower is up with no Battle Cage to replace it. ✅
- Dudunsparce ex only against 3+ opposing ex in play. ⚠️ `evolve` priority + `holdBenchEvolution` (Bench only: an Active Dunsparce can still become the ex)
- Run Away Draw: as the Lopunny pivot (`pivotStep`), or when the hand is short (setting up or no attack). Keep one Dudunsparce in play, unless nothing can attack, and never draw down to a lone Pokémon. Not with 8 or fewer cards in the deck, unless the pivot takes a Prize. ✅ "Hand short" is approximated as `settingUp` or `canAttack: false`
- Psyduck: benched only against self-KO Abilities (Dusclops, Dusknoir, Magneton). Otherwise it's discard fodder. ✅ benchOnly + discard
- Abra: Teleporter pivot. ⚠️ the general bot already uses Teleporter for a wanted swap (`planRetreat`). There's no rule for when to bench Abra

## Energy and Tools
- Bubbly Water first on Froslass, then basic Water (Night Stretcher can recover it). Mist on Lopunny, and as Froslass's [C][C]. ✅ attach
- Air Balloon on Lopunny (free retreat for the Balloon swap and re-entry). ✅ attach
- Hero's Cape on Froslass (Active or Benched), never discarded; on the Active Lopunny only once no Air Balloon is left in hand or deck. ✅ attach

## Trainers
- Lillie's Determination: early, over Hilda (turns 1–2, at 6 Prizes). ✅ use prefer
- Pokégear 3.0: held while Lillie's is about to shuffle the hand away, unless a gust would take Prizes. ✅ `holdSupporterFinders` (formerly the `gearAfterShuffle` switch)
- Hilda: the missing Mega + its Energy (Mist for Lopunny, Bubbly Water for Froslass). With a Mega and its Energy already in hand: Dudunsparce + Mist. ✅ search
- Ultra Ball: a Mega, then Dudunsparce. Discard Psyduck when Damp does nothing, then Lillie's/Lucian once set up. ✅ search + discard
- Lucian: into an opposing hand of 6+, as a dead-hand fix (setting up with ≤ 2 other cards), or when the opponent holds ≤ 2 cards and an Active Froslass with [W] would hit for 150/300 after it. ✅ use rule. The coin flip isn't weighed
- Wally's Compassion: a Mega with 150+ damage. ✅ use rule
- Battle Cage: against Bench counters, over Team Rocket's Watchtower, or for Fan Rotom's Assault Landing when it Knocks Out (`lineUses`). ✅ use rule
- Boss's Orders: Knock Outs on ex, and also on setup pieces for 1 Prize (Dreepy, Drakloak, Riolu, Beldum, Metang, Drilbur, Abra, Kadabra). ⚠️ `target` priority. Whether the KO search takes a 1-Prize gust isn't checked

## First games read (2026-12-08, 40 games)
Gale Thrust: 17 Knock Outs and 7 full 230s against
5 plain 60s. Pivots seen: 10 Balloon swaps (Lopunny into Lopunny), plus Dunsparce, Fan Rotom and Froslass retreating into Lopunny, and 32 Run Away Draws.
Fan Rotom's Assault Landing was used with no Stadium in play (it did nothing). Fixed: `strongerAttack` (bot.ts) now uses the estimated damage, not the printed number, and Fan Rotom is off the attacker list. The user: Battle Cage for Fan Rotom only when the 70 Knocks Out, and the Energy goes to a Benched Buneary (Mist) or Snorunt (Bubbly Water, Water) instead.

Gale Thrust for only 60 (10 cases in 40 games), from replays:
- Most were stuck positions: one Energy (no Spiky Hopper), and no pivot or Benched Lopunny with Energy.
- Opening: a Buneary that starts Active is evolved where it stands, so Lopunny is stuck in front (seeds 1011, 1019).
- Attachment (1014): the turn's Water went to the Benched Froslass instead of the Active Lopunny, which would have had Spiky Hopper's 160. `strongerAttack` only applies when the plan already picked the Active.
- Supporter (1011 turn 8): Lillie's was played over Wally's, with a 330-damage Lopunny and two Wally's in hand.

## Game-by-game fixes vs Dragapult (2026-12-09)

300 games. Seeds 1000+ (the games read): 41.0% -> 50.0%. Seeds 5000+: 44.7% before, 49.7% after. Target 50%.

- The general "Lucian only with 3 or fewer cards" rule overrode this plan's own rule. A plan's `uses` rule now replaces it.
- Wally's Compassion was played after attaching for a Knock Out, taking the Energy back (1013 turn 8). With the first fix: 41.3%.
- A damaged Mega they could Knock Out stayed Active to chip (1002 turn 9). It now retreats behind a 1-Prize Pokémon. 41.0% (9 games changed).

Owner rules (2026-12-09), together 41.0% -> 48.0% (paired ±2.7, 44 games to wins, 23 to losses):

- Run Away Draw uses the only Dudunsparce too when nothing can attack and no Energy is in hand.
- Hero's Cape is never discarded (`keep` in `general.ts`, so every deck), and goes on Mega Froslass ex, Active or Benched.

Later fixes, each too small to measure alone:

- The first Water Energy goes to a Mist Froslass past the attach rule's cap, and Battle Cage is kept against Bench counters.
- No Lucian over a Resentful Refrain Knock Out.
- Nothing is benched that their Bench counters could take toward their last 2 Prizes.
- An attacker whose Knock Out would lose the game isn't brought up for a hit that takes no Prize.
- Wally's Compassion heals a Benched Mega while the Active keeps its Knock Out, and heals a Lopunny on the Bench before it is brought back up.
- Lucian as a dead-hand fix counts 2 cards besides itself.
- A cheaper attacker (Fan Rotom) that already Knocks Out stays; Lopunny's preference is between Megas.
- Run Away Draw outside the pivot needs 3 Pokémon in play, so one never stands alone.
- Air Balloon goes on the Active before a pivot that would pay Energy to retreat (`lopunny-balloon-before-pivot`, 2026-12-25).
