# Festival Lead: Knock Out benchmarks

A lookup for the bot: for a target HP, which board plus which modifiers reach it, and what that needs in play, in hand
and from searches. The numbers are from the card text; `festivalLines.ts` computes the same table (see the end).

## Rules the numbers rest on
- Do the Wave (Dipplin, 1 Grass) = 20 × own Benched Pokémon, so 0–100 (Bench is 5 at most). Rapid Draw (Seaking PRE 21,
  1 Colorless) = 60 flat. Pierce (Goldeen, 2) = 30. Beat (Thwackey, 2 Grass) = 50. Seaking PBL 14 (Hydro Jet) needs Water Energy: the deck has none.
- **Festival Grounds in play = two attacks** (Festival Lead: Dipplin, Seaking, Goldeen). Each hit gets every modifier.
- Modifiers, added to each hit on the Active, before Weakness (none of the targets here are weak to Grass):

| Modifier | Adds | Applies when | Slot |
|---|---|---|---|
| Brave Bangle | +30 | target is an ex; attacker has no Rule Box | Tool on the attacker (not a Supporter) |
| Kieran | +30 | target is an ex or V | Supporter |
| Gladion's Final Battle | +80 | attacker has no Rule Box; any target | Supporter, only as the last card in hand |

- **Kieran and Gladion's are both Supporters: one a turn, never together.** So the real combinations are:
  none, Bangle, Kieran, Kieran + Bangle, Gladion's, Gladion's + Bangle. (The last is +110 against an ex, +80 otherwise.)

## Damage per hit against an ex (Bench 0 to 5)
| Attacker + modifiers | B0 | B1 | B2 | B3 | B4 | B5 |
|---|---|---|---|---|---|---|
| Dipplin | 0 | 20 | 40 | 60 | 80 | 100 |
| Dipplin + Bangle or Kieran | 30 | 50 | 70 | 90 | 110 | 130 |
| Dipplin + Kieran + Bangle | 60 | 80 | 100 | 120 | 140 | 160 |
| Dipplin + Gladion's | 80 | 100 | 120 | 140 | 160 | 180 |
| Dipplin + Gladion's + Bangle | 110 | 130 | 150 | 170 | 190 | 210 |
| Seaking (any Bench) | 60 | | | | | |
| Seaking + Bangle or Kieran | 90 | | | | | |
| Seaking + Kieran + Bangle | 120 | | | | | |
| Seaking + Gladion's | 140 | | | | | |
| Seaking + Gladion's + Bangle | 170 | | | | | |

Against a non-ex, drop Bangle and Kieran (they add nothing): Dipplin is 20 × B (+80 with Gladion's), Seaking 60 (+80).
With Grounds, double every cell for the turn's total.

## Which lines Knock Out which HP
Per-hit need = HP ÷ 2 with Grounds, HP without. "Total" is with Grounds.

| Target (HP) | Cheapest lines that get there | Total |
|---|---|---|
| Mega Lucario ex / Mega Excadrill ex (340) | **Dipplin B3 + Gladion's + Bangle** | 340 |
| | Dipplin B4 + Gladion's + Bangle | 380 |
| | Dipplin B5 + Gladion's (no Bangle) | 360 |
| | **Seaking + Gladion's + Bangle, any Bench** | 340 |
| | Never: Dipplin B5 + Kieran + Bangle (320), Dipplin B4 + Gladion's (320), Seaking + Gladion's (280). Without Grounds nothing reaches 340 (best is 210). | |
| Dragapult ex (320) | the 340 lines, plus Dipplin B5 + Kieran + Bangle (320), Dipplin B4 + Gladion's (320) | 320 |
| non-ex 150 (Hariyama) | Dipplin B4 (160), Dipplin B0 + Gladion's (160), Seaking + Gladion's (280). Seaking alone is 120: no | 160+ |
| non-ex 120 (Slowking) | Dipplin B3 (120), Seaking alone (120), Dipplin B0 + Gladion's (160) | 120+ |

(The 340 row is the Mega Lucario baseline: a 3-Bench Dipplin is enough with Bangle, and Seaking needs no Bench at all.
Poffin to reach Bench 5 is only needed for the no-Bangle line.)

## What each line needs (cards, then fetches)
Common to every Grounds line: Dipplin or Seaking Active with 1 Energy attached, Festival Grounds in play.
Fetch cost counts cards that must still come from the deck; Boom Boom Groove (a Thwackey with a Lead Pokémon Active) is one
free search a turn, so a line needing one find is "Groove", two finds needs another search card.

| Line | In play | Hand when attacking | Finds that can be needed |
|---|---|---|---|
| Dipplin B3 + Gladion's + Bangle | Dipplin Active, 3 Bench, Grounds, Bangle on Dipplin | Gladion's alone | Gladion's (Secret Box / Groove), Bangle, Grounds; Bench from Poffin / Bug Catching Set |
| Dipplin B5 + Gladion's | Dipplin Active, 5 Bench, Grounds | Gladion's alone | as above, no Bangle, +2 Bench (Poffin) |
| Seaking + Gladion's + Bangle | Seaking Active (evolved from a Goldeen; Seaking from Poké Pad or Groove), Grounds, Bangle | Gladion's alone | Seaking, Bangle, Grounds, Gladion's: 4 finds, the largest line but Bench-free |
| Dipplin B5 + Kieran + Bangle | Dipplin Active, 5 Bench, Grounds, Bangle | (Kieran played; hand free) | 320 only: a Dragapult line, not Lucario |

"Gladion's alone" means the hand is played out first (Poffin, Basics, Energy, Tools, Stadium: `withEmptiedHand` in
`koPlan.ts`), or thinned by Ultra Ball (discards 2) or Secret Box (discards 3). Use that as the lookup's second axis:
**hand size at the start of the turn minus the cards the line plays equals 1.**

## How the bot uses it
`src/ai/strategy/festivalLines.ts`:
1. `koLines(hp, ex)` computes this table: every line that Knocks Out an Active with that HP, cheapest first (tested against
   the rows above).
2. `bestKoLine(state, me)` takes the opponent's Active and picks the line the cards left can complete with the fewest deck
   finds, listing what it lacks. Bench slots come from Basics in hand, then Poffin (hand free, deck a find). A line is out when
   a piece is in no zone, the slots can't be filled, or the attacker has no settled pre-evolution (Applin, Goldeen).
3. The `koLineNeeds: <card>` condition is true when that line lacks only that card from the deck. Boom Boom Groove's search
   uses it for Brave Bangle, Festival Grounds, Kieran, Seaking and Gladion's (Gladion's only with at most 2 dead cards in hand).

Not used for: the Bench target (koPlan already tries each Bench count against the real damage), holds, discards. Measured flat
vs Mega Lucario (26.0%, 300 paired games): Groove already found these cards in most positions.

Known gaps: an attacker on the Bench that isn't Active (needs a switch) isn't modelled; the chance the Bench is sniped before the attack (Dragapult's spread; Rabsca's Spherical Shield prevents it) isn't
modelled, and the second attack after a Knock Out hits the *promoted* Pokémon, which this table ignores (it is the sum
against one Active). Any Benched Pokémon counts toward B, Rabsca, Rellor and Shaymin included.
