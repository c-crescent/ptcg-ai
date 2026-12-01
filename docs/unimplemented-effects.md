# Unimplemented effects in the opponent decks

Scanned 2026-12-01 against the 10 decks in `src/opponents/decks/`: 78 effects had no engine code; 28 are left.
Matching is by card, Ability and attack name; attacks with no rules text are not listed.

## Decisions (2026-12-01)

These 10 decks will later be used to build the AI heuristics.

- Order: the effects that reuse existing recipes first, then one new mechanism at a time.
- Bot: every new choice gets a legal, simple answer; card-specific strategy waits for the heuristics work.
- Plasma Bane and Damp: implement them anyway.
- Copied attacks (Night Joker, Seek Inspiration, Memory Helix): use the attack, then a prompt picks which one.
- "This Pokémon" in a copied attack is the one copying (Slowking copying Trifrost discards its own Energy, and
  Boomerang Energy comes back). Night Joker and Seek Inspiration need only their own cost; Memory Helix needs
  the borrowed attack's cost.
- Wild Growth: a doubled Grass Energy also counts as two toward Retreat Cost, overpaying if need be.
- Board: a doubled Grass Energy gets a small "2" badge, Prism Energy a small rainbow badge.
- Area Zero Underdepths: widen the Bench row to fit 8.
- "In any way you like" (Aura Jab): one card at a time, and attaching none is allowed.

- Torrential Pump (built, with Sob): doing as much as you can. With fewer than 3 Energy it may still be taken, shuffling
  in all of them, but at least some Energy must be shuffled in to get the Bench damage. The shuffle happens after the
  damage. Source: https://compendium.pokegym.net/ruling/2031/ (TPCi Rules Team, 2024-09-12).

- Metallic Hammer's discard also takes rainbow-like Energy: when Prism Energy is built, a Prism that provides every type
  (on a Basic Pokémon, e.g. Mew ex borrowing the attack) counts as Metal and must be discarded, up to 3 in all. Same
  source as in card-effects.md.

## Done

- Batch 1: Pokégear 3.0, Bug Catching Set, Fighting Gong, Ciphermaniac's Codebreaking, Secret Box, Energy Retrieval,
  Lana's Aid, N's PP Up, AZ's Tranquility, Surfer, Wally's Compassion. The bot keeps AZ's Tranquility and Surfer
  (like Switch) until it has a plan for them.
- Tools and the Stadium can be picked on the board (`toolOptions`, `stadiumOptions`); Blowtorch uses it.
- Batch 2, attacks that change their damage or hurt their user: Tumbling Attack, Knock Away, Do the Wave, Syrup Storm,
  Myriad Leaf Shower, Punishing Needles, Coordinated Throwing, Irritated Outburst, Fighting Wings, Assault Landing,
  Cosmic Beam, Spiky Hopper, Shred, Wild Press, Wood Hammer, Tantrum. The bot still compares attacks by printed
  damage.

- Batch 3, the last effects that reuse existing recipes: Fan Call, Ripening Charge, Trade, Subjugating Chains, Teal
  Dance, Destined Fight, Push Down, Run Around, Traverse Time, Icicle Loop, Volt Cyclone, Aura Jab, Teleportation
  Burst, Dangle Tail. The bot doesn't use Subjugating Chains (it would Poison its own Pokémon every turn) and declines
  Teleportation Burst. Every remaining effect needs a new mechanism or a new hook.

- Wild Growth (`energyFrom` / `energyOn` in passives.ts): attack costs, Retreat Costs and everything that counts
  Energy, including Syrup Storm and Myriad Leaf Shower, with the "2" badge on the board.

- Copied attacks: Night Joker, Seek Inspiration, Memory Helix (listed in Mew's popup, decided 2026-12-01). A copied
  attack that isn't built yet only does its printed damage: build Trifrost, Thunder Raid, Rampaging Thunder and Linear
  Attack with the copiers in mind (`ctx.attacker` is the one copying).

- Festival Lead: a Yes / No question straight after the first attack (after the new Active is chosen, if it Knocked
  Out). Festival Grounds is built too (no opponent deck plays it). Rampaging Thunder is built; a copy carries its
  "can't attack next turn" to the copier.

## Order for the rest (hardest first, stop after each)

Area Zero Underdepths, damage to chosen Pokémon, the Energy cards, then the simpler groups.

## Turn-long damage and Prize modifiers (new mechanism) (5)

| Card or effect        | Text                                                                                                                                                                                                                                           | Decks (copies)    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Premium Power Pro     | During this turn, attacks used by your [F] Pokémon do 30 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).                                                                                              | Mega Lucario x4   |
| Black Belt's Training | During this turn, attacks used by your Pokémon do 40 more damage to your opponent's Active Pokémon ex (before applying Weakness and Resistance).                                                                                               | N Zoroark x1      |
| Briar                 | You can use this card only if your opponent has exactly 2 Prize cards remaining. During this turn, if your opponent's Active Pokémon is Knocked Out by damage from an attack used by your Tera Pokémon, take 1 more Prize card.                | Hydrapple x1      |
| Kieran                | Choose 1: • Switch your Active Pokémon with 1 of your Benched Pokémon. • During this turn, attacks used by your Pokémon do 30 more damage to your opponent's Active Pokémon ex and Active Pokémon V (before applying Weakness and Resistance). | Mega Excadrill x1 |
| Binding Mochi         | Attacks used by the Poisoned Pokémon this card is attached to do 40 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).                                                                                   | N Zoroark x2      |

## Energy that provides more than one fixed type (new mechanism) (3)

| Card or effect       | Text                                                                                                                                                                                                                                              | Decks (copies)  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Boomerang Energy     | As long as this card is attached to a Pokémon, it provides [C] Energy. If this card is discarded by an effect of an attack used by the Pokémon this card is attached to, attach this card from your discard pile to that Pokémon after attacking. | Slowking x2     |
| Growing Grass Energy | As long as this card is attached to a Pokémon, it provides [G] Energy. The [G] Pokémon this card is attached to gets +20 HP.                                                                                                                      | Mega Lopunny x2 |
| Prism Energy         | This card provides [C] Energy. If the Pokémon this card is attached to is a Basic Pokémon, this card provides every type of Energy but provides only 1 Energy at a time.                                                                          | Basic Box x3    |

## Switching off Abilities (extend abilitiesActive) (2)

| Card or effect                 | Text                                                                                                                                                                                                         | Decks (copies)                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| Iron Thorns ex: Initialization | As long as this Pokémon is in the Active Spot, Pokémon with a Rule Box in play (both yours and your opponent's) have no Abilities, except for Future Pokémon. (Pokémon ex, Pokémon V, etc. have Rule Boxes.) | Mega Rayquaza x1                |
| Team Rocket's Watchtower       | [C] Pokémon in play (both yours and your opponent's) have no Abilities.                                                                                                                                      | Mega Excadrill x3, N Zoroark x2 |

## Changes to turn and board rules (new hooks) (6)

| Card or effect               | Text                                                                                                                                                                                                                                                                                                                                                        | Decks (copies)  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Mega Lopunny ex: Gale Thrust | If this Pokémon moved from your Bench to the Active Spot this turn, this attack does 170 more damage.                                                                                                                                                                                                                                                       | Mega Lopunny x2 |
| Academy at Night             | Once during each player's turn, that player may put a card from their hand on top of their deck.                                                                                                                                                                                                                                                            | Slowking x4     |
| Area Zero Underdepths        | Each player who has any Tera Pokémon in play can have up to 8 Pokémon on their Bench. If a player no longer has any Tera Pokémon in play, that player discards Pokémon from their Bench until they have 5. When this card leaves play, both players discard Pokémon from their Bench until they have 5, and the player who played this card discards first. | Basic Box x4    |
| Forest of Vitality           | Each player's [G] Pokémon can evolve into [G] Pokémon during the turn they play those Pokémon, except during their first turn.                                                                                                                                                                                                                              | Hydrapple x3    |
| N's Castle                   | N's Pokémon in play (both yours and your opponent's) have no Retreat Cost.                                                                                                                                                                                                                                                                                  | N Zoroark x1    |
| Powerglass                   | At the end of your turn (after your attack), if the Pokémon this card is attached to is in the Active Spot, you may attach a Basic Energy card from your discard pile to it.                                                                                                                                                                                | Slowking x1     |

## Damage to chosen Pokemon, including the Bench (3)

| Card or effect          | Text                                                                                                                                                                         | Decks (copies)  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Cacturne: Linear Attack | This attack does 30 damage to 1 of your opponent's Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.)                                                       | Mega Lopunny x2 |
| Kyurem: Trifrost        | Discard all Energy from this Pokémon. This attack does 110 damage to 3 of your opponent's Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.)                | Slowking x2     |
| Zeraora: Thunder Raid   | Discard all Energy from this Pokémon, and this attack does 210 damage to 1 of your opponent's Benched Pokémon ex. (Don't apply Weakness and Resistance for Benched Pokémon.) | Slowking x1     |

## Triggers when played or evolved (existing prompt) (3)

| Card or effect                | Text                                                                                                                                                                                                          | Decks (copies)                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Chien-Pao: Snow Sink          | When you play this Pokémon from your hand onto your Bench during your turn, you may discard a Stadium in play.                                                                                                | Basic Box x1, Mega Lopunny x1 |
| Hariyama: Heave-Ho Catcher    | Once during your turn, when you play this Pokémon from your hand to evolve 1 of your Pokémon, you may use this Ability. Switch in 1 of your opponent's Benched Pokémon to the Active Spot.                    | Mega Lucario x2               |
| Iron Leaves ex: Rapid Vernier | When you play this Pokémon from your hand onto your Bench during your turn, you may switch it with your Active Pokémon. If you do, you may move any amount of Energy from your other Pokémon to this Pokémon. | Basic Box x1                  |

## Effects lasting into a later turn (engine/lasting.ts) (4)

| Card or effect              | Text                                                                                                                                 | Decks (copies)  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| Chikorita: Growl            | During your opponent's next turn, attacks used by the Defending Pokémon do 20 less damage (before applying Weakness and Resistance). | Hydrapple x2    |
| Iron Leaves ex: Prism Edge  | During your next turn, this Pokémon can't attack.                                                                                    | Basic Box x1    |
| Mega Lucario ex: Mega Brave | During your next turn, this Pokémon can't use Mega Brave.                                                                            | Mega Lucario x3 |
| Riolu: Accelerating Stab    | During your next turn, this Pokémon can't use Accelerating Stab.                                                                     | Mega Lucario x3 |

## Cannot trigger between these 10 decks (2)

| Card or effect      | Text                                                                                                                                    | Decks (copies)  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Kyurem: Plasma Bane | If your opponent has any cards in their discard pile that have "Colress" in the name, this Pokémon can use the Trifrost attack for [C]. | Slowking x2     |
| Psyduck: Damp       | Pokémon in play (both yours and your opponent's) lose any Ability that requires the Pokémon using it to Knock Out itself.               | Mega Lopunny x1 |
