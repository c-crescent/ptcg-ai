# Unimplemented effects in the opponent decks

Scanned 2026-12-01 against the 10 decks in `src/opponents/decks/`: 78 effects had no engine code; all are built.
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

- Area Zero Underdepths (`benchLimitOf` in passives.ts, `trimBenches` in actions.ts). Order, from the rulings at
  https://compendium.pokegym.net/category/5-trainers/area-zero-underdepths/ : Knock Outs first, then the Bench is cut
  down, then the new Active is chosen; a Stadium change cuts the Bench before Knock Outs are checked. Crowded Bench
  cards are drawn smaller so all 8 fit.

- Damage to chosen Pokémon: Linear Attack, Trifrost, Thunder Raid. Tools triggered by damage to a chosen Active wait
  until the attack is done. The bot never picks Linear Attack or Thunder Raid over an attack with printed damage.

- Energy: Prism (`'Any'` from `energyFrom`; only on a Basic, so it drops to Colorless on evolving, confirmed
  2026-12-01), Growing Grass (+20 HP, each one attached) and Boomerang. Boomerang returns after the attack's effects and
  before Handheld Fan is checked: https://compendium.pokegym.net/category/6-energy/boomerang-energy/ (TPCi Rules Team,
  2025-03-27). An attack effect that discards its user's Energy must call `noteAttackDiscard`.

- Turn-long boosts: Premium Power Pro, Black Belt's Training, Kieran, Briar (`turnFlags`), Binding Mochi
  (`damageBonus` in passives.ts, added before Weakness). Copies of a boost add up.

- Turn and board rules: Gale Thrust (`movedActiveTurn`; the opponent's turn and Checkup don't count, nor a move made
  before evolving: https://compendium.pokegym.net/ruling/2265/), Forest of Vitality (evolving twice in a turn is
  allowed: https://compendium.pokegym.net/ruling/2229/), N's Castle, Academy at Night (the bot doesn't use it) and
  Powerglass (asked as the turn ends, before the Checkup; no ruling found, so by its text).

- Lasting effects: Growl (`weakened`, also lowers damage to the Bench), Prism Edge (`cantAttack`), Mega Brave and
  Accelerating Stab (`cantUseAttack`). All end when the Pokémon leaves the Active Spot or evolves.

- On-play Abilities: Snow Sink, Heave-Ho Catcher, Rapid Vernier. The bot declines Rapid Vernier and never discards its
  own Stadium with Snow Sink.

- Switching off Abilities: Initialization and Team Rocket's Watchtower (`abilitiesOffReason` in passives.ts). Every
  Pokémon named "Iron ..." counts as Future; Miraidon never does (decided 2026-12-01; the card data has no marker).

- Plasma Bane (`attackCostOf`) and Damp (`abilityOffReason`), which can't trigger between these 10 decks. Mew ex
  borrowing Trifrost doesn't get Plasma Bane. No Ability that Knocks Out its user (Cursed Blast, Overvolt Discharge)
  is built yet, so for now Damp only changes the reason shown for it.
