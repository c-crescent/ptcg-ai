# Card effects: status of the opponent decks

Effects live in `src/engine/effects.ts` (Trainers and attacks, keyed by card name / `card|attack`) and
`src/engine/abilities.ts` (activated Abilities). Searches use the deck search framework
(`src/engine/search.ts`, `src/views/DeckSearchPopup.tsx`). Tests: `src/engine/effects.test.ts`.

Legend: ✅ done · ⛔ blocked by a feature that isn't built (named below) · ❓ rule or intent unclear.

## Missing features that block cards

| #   | Feature                                                                                                                                                                                                                                                                                                             | Blocks                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| A   | **Choose-a-target / choose-a-card prompt** (a Pokémon in play, a hand card, an attached Energy). **Built** (`engine/choice.ts`): Ultra Ball, Boss's Orders, Switch, Energy Switch, Rare Candy, Golden Flame, Sonic Ripper, Cruel Arrow, Crispin and Metal Maker use it. Only Ruler's Roar is left (it also needs D) | Ruler's Roar                                                 |
| B   | **Search with alternative limits** ("up to 2 Basic Pokémon _or_ 1 Evolution")                                                                                                                                                                                                                                       | Brock's Scouting                                             |
| C   | **Search of other zones.** The discard pile is built as a _choice_ (opens the pile, click cards; Energy Recycler uses it). Searching other zones (Lost Zone, Prizes) is not                                                                                                                                         | none in these decks                                          |
| D   | **On-play triggers and hand Abilities** (offer "use this Ability?" when a Pokémon is played / from hand)                                                                                                                                                                                                            | Last-Ditch Catch, Ruler's Roar, Excited Dive                 |
| E   | **Effects that last until a later turn** ("during your opponent's next turn ...", "can't attack next turn")                                                                                                                                                                                                         | Protect Charge, Iron Feathers, Eon Blade                     |
| F   | **Passive modifiers** (HP, retreat cost, damage / effect prevention; `engine/query.ts` exists but nothing is registered)                                                                                                                                                                                            | Gravity Mountain, Skyliner, Flower Curtain, Emperor's Stance |
| G   | **Pokémon Tool effects** (none exist yet)                                                                                                                                                                                                                                                                           | Jamming Tower (has nothing to switch off yet)                |
| H   | **Activated Stadium effects** (`ActivateStadiumAction`)                                                                                                                                                                                                                                                             | Community Center                                             |
| I   | **Opponent chooses the new Active in the middle of an attack**                                                                                                                                                                                                                                                      | Bounce Back                                                  |
| J   | **Optional attack add-on (yes / no prompt)**                                                                                                                                                                                                                                                                        | Metallic Hammer                                              |

## Mega Excadrill

| Card                                                                     | Status                                                         |
| ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Team Rocket's Petrel, Team Rocket's Transceiver                          | ✅                                                             |
| Buddy-Buddy Poffin, Precious Trolley                                     | ✅                                                             |
| Jumbo Ice Cream                                                          | ✅ (❓ playable only with an Active Pokémon holding 3+ Energy) |
| Legendary Pyroduct / Jamming Tower / Gravity Mountain / Community Center | Pyroduct ✅ (Rayquaza deck); others ⛔ G, F, H                 |
| Brock's Scouting                                                         | ⛔ B                                                           |
| Energy Recycler                                                          | ✅                                                             |
| Rare Candy                                                               | ✅                                                             |
| Beldum: Iron Tackle                                                      | ✅                                                             |
| Metang: Metal Maker                                                      | ✅                                                             |
| Metagross: Bounce Back / Metallic Hammer                                 | ⛔ I / ⛔ J                                                    |
| Drilbur: Call for Family                                                 | ✅                                                             |
| Mega Excadrill ex: Undermine, Maximum Drilling                           | ✅                                                             |
| Genesect ex: Metallic Signal                                             | ✅ · Protect Charge ⛔ E                                       |
| Piplup: Call for Support                                                 | ✅                                                             |
| Empoleon ex: Emperor's Stance / Iron Feathers                            | ⛔ F / ⛔ E                                                    |
| Shaymin: Flower Curtain                                                  | ⛔ F                                                           |
| Fezandipiti ex: Flip the Script                                          | ✅ (was already done) · Cruel Arrow ✅                         |
| Mega Skarmory ex: Sonic Ripper                                           | ✅                                                             |

## Mega Rayquaza

| Card                                                          | Status                             |
| ------------------------------------------------------------- | ---------------------------------- |
| Cyrano, Adventure Lantern                                     | ✅                                 |
| Lillie's Determination, Judge, Unfair Stamp, Special Red Card | ✅                                 |
| Legendary Pyroduct                                            | ✅                                 |
| Boss's Orders, Switch, Energy Switch, Ultra Ball              | ✅                                 |
| Crispin                                                       | ✅                                 |
| Mega Kangaskhan ex: Run Errand                                | ✅ (already) · Rapid-Fire Combo ✅ |
| Talonflame ex: Talon Hunt                                     | ✅ · Excited Dive ⛔ D             |
| Ethan's Ho-Oh ex: Shining Feathers                            | ✅ · Golden Flame ✅               |
| Meowth ex: Tuck Tail                                          | ✅ · Last-Ditch Catch ⛔ D         |
| Latias ex: Skyliner / Eon Blade                               | ⛔ F / ⛔ E                        |
| Mega Rayquaza ex: Storm Emerald                               | ✅ · Ruler's Roar ⛔ A, D          |

## The play zone

An Item or Supporter whose effect still needs a search or a choice stays in the play zone, to the right of the Active
Pokémon, until the effect has finished; then it goes to the discard pile (`GameState.playZone`, `StagedCard` in
`BoardView.tsx`). Cards with no choices are discarded at once. Stadiums go into play as before. Choices come in two
shapes: deck searches (`pendingSearch`, `DeckSearchPopup`) and picks of Pokémon, hand cards or attached Energy
(`pendingChoice`). Cards you can already see are clicked directly, with no panel: Pokémon in play, attached Energy
strips, cards in your hand (shown unstacked) and, for the discard pile, the pile opens by itself. A prompt bar at the
top says what to pick. Picks resolve once as many are chosen as the effect takes (click a chosen card again to take
it back); "up to N" effects show a Done button. A choice with exactly as many options as must be picked is made for you.

## Crispin: search, then place

Crispin opens the normal deck search (up to 2 Basic Energy, each of a different type: once one is selected, the other
cards of its type are greyed out at once). Taking 2 holds them (`pendingAttach`) and the prompt bar shows both Energy
cards: select one and then click your Pokémon, or drag it onto a Pokémon (`ResolveAttach`). The other goes to the hand,
the deck is shuffled and Crispin is discarded. With only one Energy found it goes straight to the hand.

## Metal Maker: look, then attach any number

Using Metal Maker takes the top 4 cards aside (`pendingAttach`, mode `any`) and shows them in the prompt bar: only Basic Metal
Energy can be picked, the rest are greyed out. Select one and click a Pokémon (or drag it onto one), one at a time; each
attached card is marked. The effect ends by itself when nothing valid is left, or with Done at any time (also when nothing
valid was found, so you still get to see the cards). The cards not attached are shuffled and put on the bottom of the deck.

## Decisions made (please confirm or correct)

- A search for a _specific_ kind of card may find nothing (minimum 0), including when matching cards exist. Searches for
  "any card" would need at least 1 (rulebook p.21); Talon Hunt says "you _may_ search", so it also allows taking nothing.
- "Reveal" is only the log: the cards taken are named in the History. There is no separate reveal popup.
- Mega Pokémon ex count as "Pokémon ex" (Cyrano) and as Evolution Pokémon when they evolve (Legendary Pyroduct).
- Lillie's Determination draws 8 when the player has exactly 6 Prize cards left (so on the very first turns).
- Jumbo Ice Cream is only playable when it would do something (an Active Pokémon with 3+ Energy).
- The bot no longer plays Items or Supporters that have no implemented effect (they were just thrown away). It also
  keeps Switch and Energy Switch (no plan for them yet) and picks the weakest Pokémon for Boss's Orders and
  target-choosing attacks.
- Forced choices (one option, nothing to decide) are answered automatically, so the card is discarded immediately.
