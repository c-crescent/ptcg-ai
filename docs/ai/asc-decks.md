# The ASC format's ten decks

Built 2027-01-01 at the owner's request: a second format in the main game, played last at Regional Orlando 2026. The owner chose the
ten lists (players 0548, 1084, 0723, 2150, 1374, 1062, 2095, 0684, 2343 and 1941 on labs.limitlesstcg.com/0060) and decided that the
player uses one of the ten too, with no deck building. Lists: `src/opponents/decks/asc/`. Plans: `src/ai/strategy/asc/`, one file per
deck, with what they share in `common.ts`.

**Gholdengo Lunatone is tuned** and has a self-taught pilot ([its notes](gholdengo-lunatone.md)). **The other nine are not.** They are to get
one too, trained against ASC decks only (owner, 2027-01-01): [how](pilot-new-deck.md#an-asc-deck-start-here).

The plans were written from the lists and fixed by reading games in batches of 4 to 6, always between two ASC decks. Such batches say nothing
about win rates beyond hints: Gardevoir and Joltik Box lost the most, and Mega Absol Box lost all 6 games against Raging Bolt Ogerpon.

The site shows no "Custom AI" badge for a deck that isn't tuned (owner, 2027-01-01: it would be dishonest). `UNTUNED` in
`src/ai/strategy/asc/index.ts` lists them: delete a deck's line once it is tuned.

## How each deck plays

| Deck | Plan |
|---|---|
| Dragapult Dusknoir | Phantom Dive, with Dusknoir's counters for the Knock Outs it leaves open; Latias ex frees a stuck Active |
| Gardevoir | Psychic Energy goes to the discard pile, Psychic Embrace puts it on whoever takes the Knock Out; Frillish leads |
| Grimmsnarl Froslass | Punk Up loads Marnie's Grimmsnarl ex; Froslass and Munkidori add the counters |
| N's Zoroark | Trade draws, Night Joker copies |
| Gholdengo Lunatone | Solrock and Lunatone first, then Make It Rain with as much Energy as the Knock Out needs and no more |
| Froslass Munkidori | Munkidori attacks and moves counters; Mega Froslass ex second |
| Mega Absol Box | Mega Absol ex first, Energy Switch only onto it; Munkidori while no Absol is in play |
| Raging Bolt Ogerpon | Teal Dance and Professor Sada's Vitality, then Bellowing Thunder |
| Charizard Pidgeot | Quick Search every turn, Charizard ex as the Prizes go |
| Joltik Box | Jolting Charge on turn 1 or 2, then the Lightning Pokémon ex that answers the board |

## Cards tried out on a copy (`src/ai/tryPlays.ts`)

The Knock Out search doesn't know Counter Catcher, Professor Turo's Scenario, Penny, Prime Catcher, Hyper Blower, Psychic Embrace or the
Technical Machines. A plan lists them in `tries`: the bot plays each on a copy, every way it can be aimed, and makes the play when the
turn then takes at least one Prize more. The Technical Machines, a scoop-up of a badly damaged Pokémon ex and the other Psychic
Embraces come at the end of the turn (`beforeTheEnd`). No Delta Reign plan has `tries`.

## Misplays fixed

- Turo's Scenario on an undamaged Pokémon, and Counter Catcher with no Knock Out: only `tryPlays.ts` plays them now.
- Punk Up put all five Energy on one Grimmsnarl ex; it now spreads to what can attack.
- Super Rod for a single card; Iono into a better hand than the one it gives.
- Joltik loaded itself, or paid Energy to come forward with nothing to attack with (`earlyLead.needsEnergy`).
- A lone Hoothoot lost the game with Basics in hand that the plan held back (`heldBack`).
- Gardevoir discarded Secret Box, Earthen Vessel and its Technical Machine, and searched for Stage 2 cards it couldn't use (`lineSearch`).
- A second Luminous Energy on a Pokémon that has one: both then give Colorless only.
- A charged attacker waited for turns behind an Active that couldn't retreat (`latiasFrees`).
- Energy Switch took Munkidori's Darkness Energy for an attacker that gained nothing.

## Testing them

- Keep the formats apart: an ASC deck only plays ASC decks. `CHECK_OPP="Raging Bolt Ogerpon" node scripts/deck-checks.mjs …` checks
  the ten; without it, the script plays the Delta Reign decks as before.
- The tune GUI lists the ten decks with the others.
- On 2027-01-01 the 19 Delta Reign decks played 76 games against Mega Lucario, 4 each, move for move as before this was added.
