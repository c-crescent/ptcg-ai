# Festival Lead: bot assumptions

From the bootstrap Q&A (2026-12-09). The deck list is `src/opponents/decks/Festival Lead.txt`. The plan is
`src/ai/strategy/festivalLead.ts`. **Status**: ✅ in the plan, ⚠️ partly, ❌ needs new bot code. Not tuned yet: a
20-game smoke (not a measurement) won 0 vs Mega Lucario and 5 vs Mega Excadrill.

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Dipplin (Do the Wave, 20 per Benched Pokémon) is the main attacker, aiming at a one-hit Knock Out. Seaking and Goldeen are secondary. | ✅ attackers |
| 2 | Go first. | ✅ goFirst |
| 3 | A Festival Lead Pokémon (Dipplin, Goldeen, Seaking) stays Active so Thwackey's Boom Boom Groove runs every turn. | ⚠️ promotion order only; nothing forces a Lead Active when only Thwackey/Grookey can be |
| 4 | Dipplin never retreats; it is replaced after a Knock Out. Goldeen, Seaking and Thwackey may retreat. | ✅ `noRetreat` (bot.ts `greedyAction`) |
| 5 | Goldeen starts Active when it can; it carries the Air Balloon and is promoted after Dipplin falls. | ✅ setupActive, attach |
| 6 | Going second, the Dragon Applin (TWM 126, Find a Friend) starts. | ✅ `{ attack: 'Find a Friend' }` selector |
| 7 | Board: 3 Thwackey, 2 Festival Lead lines, Shaymin (Slowking, Mega Excadrill, other decks) or Rabsca (Dragapult, or Shaymin Prized). | ✅ board, benchOnly. Shaymin Prized (in the Prize cards) is read by elimination, as a player would: it is in no zone the bot can see (hand, play, deck, discard pile); the bot never looks at its Prize cards |
| 8 | Fill the Bench only when this turn's Do the Wave needs it for a Knock Out. | ✅ `benchForKnockOut` with `minPrizes: 1` (koPlan.ts), Dipplin Active. The board plan still benches what it wants first |

## Festival Grounds
When a second attack adds a Prize (two hits Knock Out the Active, or a Knock Out then a second on the promoted
Pokémon), to replace a harmful Stadium (Legendary Pyroduct), before Lillie's (so it isn't shuffled back), and as soon as
a Lead is Active. Never for its Special Condition cover. ✅
`secondAttackAdds` (conditions.ts), `uses`. (The `festivalGroundsEarly` switch was made the default.)

## Boom Boom Groove search order
Thwackey for every settled Grookey with none in hand, the first Dipplin line, Energy, Festival Grounds, what the
Knock Out needs (Brave Bangle, Boss's Orders, Kieran, Gladion's: `knocksOutWith`), then Poffin, Lillie's, Air Balloon. ✅

## Trainers
- Boss's Orders, Kieran and Gladion's Final Battle are Supporters: one a turn, only for a Knock Out. ✅ `forKnockOut`
- Brave Bangle goes on Dipplin or Seaking against an Active ex. ⚠️ approximates "needed for the Knock Out"
- Gladion's must be the last card in hand: the hand is played out, then Ultra Ball discards the last 2 and finds nothing,
  then Gladion's (Secret Box when the hand is 5: it discards 3). ✅ `lastCardTakesPrizes` (Gladion's alone would take a Prize the attack doesn't), `lastCard` (bot.ts: the
  search takes nothing, Ultra Ball skips the spare-cards and finds-nothing holds), Ultra Ball `uses` (exactly Gladion's,
  Ultra Ball and 2 more cards, Energy attached). ⚠️ Only that exact 4-card hand; a bigger hand of unplayable cards isn't emptied
- Secret Box also fetches Gladion's (a Supporter), the chain's start: with Gladion's still in the deck and exactly Secret Box
  plus 3 other cards in hand, it discards 3 and takes Gladion's alone, which is then the last card. Groove finds the Secret Box
  at 3 cards. ✅ `ROUTES` (`fetch`), `lastCardFindable`, search `from: ['Secret Box']`, tested. It takes more than Gladion's, one card per kind
  and only what will be played out before it: Brave Bangle (Dipplin Active vs an Active ex, no Bangle in play), Festival Grounds
  (when `groundsWanted`), Buddy-Buddy Poffin (room on the Bench), Poké Pad for a Dipplin to evolve into. What the Knock Out still lacks
  (Energy) comes from Groove after it. The route's Knock Out check counts a Brave Bangle (in hand, or fetched) on the Active;
  not Poffin's extra Bench or Grounds' second attack
- Groove can find the outlet: with Gladion's in hand and the hand one card short of an outlet's size (3 for Ultra Ball, 4 for
  Secret Box), Groove searches it first, then it trims. ✅ `search` (`outletWanted`), Secret Box `uses`, tested
- Groove after Gladion's, for what the Knock Out still needs, except when it would find that outlet (Thwackey never while Gladion's alone would take a Prize). ✅ (The
  `festivalGrooveAfterGladion` switch was made the default.)
- Discards by matchup: the unused Rabsca/Rellor or Shaymin, the 4th Thwackey, Lillie's once set up. ✅
- Seaking's Rapid Draw only for a Knock Out or a short Bench. ✅

## Owner's pilot notes from a Mega Lucario loss (2026-12-09, seed 1005)
- Gladion's Final Battle is never an Ultra Ball discard; Seaking, then Boss's Orders, are. ✅ `keep`, `discard`
- Groove: a Thwackey for a waiting Grookey first, then Lillie's (empty hand); Festival Grounds (a Lead Active) before the
  next Dipplin; Energy only with none in hand; Gladion's once a Knock Out is covered (`canKnockOut`) and from Secret Box
  after a Supporter is played. ✅ `search`. (Fetching Gladion's unconditionally measured -2.7: it held Groove back.)
- Groove waits for Lillie's when it is in hand (it shuffles the finds away). ✅ Thwackey `never` rule
- A spare Energy goes to a Benched Applin before a second on the Active Dipplin; Brave Bangle goes to a Benched
  Dipplin/Seaking/Applin unless the Knock Out needs it on the Active (koPlan). ✅ `attach`
- Result: 24.3% -> 26.0% vs Mega Lucario (300 paired games, +1.7 ± 1.7). Still ~50 points under the owner's expected 75%.

## Knock Out line (2026-12-09 Gladion's tuning vs Mega Lucario)
Root cause of the few Gladion's plays (0 of 40 games): the Knock Out search never played out the rest of the hand, and
Poffin's Bench fill wasn't modelled. Fixed in `koPlan.ts` (`withEmptiedHand`: Poffin, Basics, Energy, Tools and a Stadium
before Gladion's; `fetchesLine` accepts the plan's bench Basics); Groove waits when the best line uses Gladion's.
- `festivalLines.ts` (`koLines`, `bestKoLine`, condition `koLineNeeds`) and `festival-lead-ko-table.md`: what each board plus
  modifiers reaches, used by Groove's search to fetch the one piece a line lacks.
- Kieran and Gladion's are both Supporters: never together. Lillie's with Gladion's in hand shuffles it away: once 2
  Thwackey and 2 Festival Leads are out (`setUpEnough`) it is never played and is a discard. With Gladion's in hand,
  Kieran and Lana's Aid are discards too.
- Results vs Mega Lucario (300 paired games each, all within noise): 25.3% to 26.0% for the hand-emptying line; the rest flat.
- Still open: Gladion's was in hand at 249 of the turn-starts recorded, 168 with another Supporter and only 46 with an outlet
  (Ultra Ball, Secret Box); Benches are usually 2 to 4. Read those turns next.

## Left for tuning
Whether Groove waits for Gladion's (the switch), and an Ultra Ball hand bigger than 4 cards. Use the `tuning-method` skill.
