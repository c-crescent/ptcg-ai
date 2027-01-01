# Rulings

Every ruling the engine follows beyond the plain rulebook, in one place. Sources, in order of weight:
the project owner's decisions, official rulings (the Pokégym compendium, TPCi Rules Team), the rulebook
(`asc_rulebook_en.pdf`, summarised in `rulebook-summary.md`), and finally the card text read literally when no
ruling was found. Each entry says which one it rests on. Add new rulings here, not in the other docs; never delete one
without asking the owner.

## Setup

- A player's Prize cards are set aside when they confirm their Active and Bench, before the mulligan bonus draw, so bonus
  cards come from below the Prizes. (Rulebook order, p.8 and p.18.)
- When both players mulligan, the counts cancel and only the difference gives a bonus draw. The bonus draw may be declined.
  (Decision made while implementing.)

## Searching, drawing and revealing

- A search for a _specific_ kind of card may find nothing (minimum 0), even when matching cards exist. A search for
  "any card" needs at least 1 (rulebook p.21). Talon Hunt says "you _may_ search", so it also allows taking nothing.
  (Owner decision, unconfirmed.)
- "Reveal" is only the log: the cards taken are named in the History. There is no separate reveal popup. (Owner decision.)
- "In any way you like" (Aura Jab): one card at a time, and attaching none is allowed. (Owner decision, 2026-12-01.)
- Forced choices (one option, nothing to decide) are answered automatically. (Owner decision.)

## Card classes

- Mega Pokémon ex count as "Pokémon ex" (Cyrano) and as Evolution Pokémon when they evolve (Legendary Pyroduct).
  (Owner decision; matches rulebook p.23.)
- Every Pokémon named "Iron ..." counts as Future; Miraidon never does. The card data has no marker. (Owner decision,
  2026-12-01.)
- Prism Energy provides every type only on a Basic Pokémon, so it drops to Colorless on evolving. (Confirmed
  2026-12-01.)
- Pokémon Tools are not Item cards: an Item lock (Budew's Itchy Pollen) doesn't stop attaching a Tool. (Owner
  decision, 2026-12-09.)

## Cards

- Lillie's Determination draws 8 when the player has exactly 6 Prize cards left (so on the very first turns). (Owner
  decision.)
- Jumbo Ice Cream is only playable when it would do something (an Active Pokémon with 3+ Energy). (Owner decision.)
- Wild Growth: a doubled Grass Energy also counts as two toward a Retreat Cost, overpaying if need be. (Owner decision,
  2026-12-01.)
- Copied attacks (Night Joker, Seek Inspiration, Memory Helix): use the attack, then a prompt picks which one. "This
  Pokémon" in a copied attack is the one copying (Slowking copying Trifrost discards its own Energy, and Boomerang
  Energy comes back). Night Joker and Seek Inspiration need only their own cost; Memory Helix needs the borrowed
  attack's cost. (Owner decision, 2026-12-01.)
- Metallic Hammer's two halves are one choice, not a condition: a Pokémon without 3 Metal Energy (Slowking copying it)
  may still say Yes, gets the 150 more, and discards what Metal Energy it has, up to 3. Its discard also takes
  rainbow-like Energy: a Prism Energy that provides every type counts as Metal. Source:
  https://compendium.pokegym.net/category/3-attacks/metallic-hammer/ (TPCi Rules Team, 2026-05-21).
- Torrential Pump: do as much as you can. With fewer than 3 Energy it may still be used, shuffling in all of them, but
  some Energy must be shuffled in to get the Bench damage. The shuffle happens after the damage. Source:
  https://compendium.pokegym.net/ruling/2031/ (TPCi Rules Team, 2024-09-12).
- Boomerang Energy returns after the attack's effects and before Handheld Fan is checked. Source:
  https://compendium.pokegym.net/category/6-energy/boomerang-energy/ (TPCi Rules Team, 2025-03-27).
- Area Zero Underdepths: Knock Outs first, then the Bench is cut down, then the new Active is chosen; a Stadium change
  cuts the Bench before Knock Outs are checked. Source:
  https://compendium.pokegym.net/category/5-trainers/area-zero-underdepths/
- Gale Thrust: the opponent's turn and the Checkup don't count as moving into the Active Spot, nor a move made before
  evolving. Source: https://compendium.pokegym.net/ruling/2265/
- Forest of Vitality: evolving the same Pokémon twice in a turn is allowed. Source:
  https://compendium.pokegym.net/ruling/2229/
- Powerglass is asked as the turn ends, before the Checkup. (Card text; no ruling found.)
- Victory Cheer: two Victini add +20 (the same Ability on two Pokémon applies twice; there is no "you can't use more
  than 1" clause). Victory Cheer and Brave Bangle count only against the opponent's Active Pokémon, so Benched targets
  of a chosen-damage attack get neither. (Card text; the compendium could not be reached, 2026-12-02.)
- Transformation Tome: "You must play 2 at once" is paid by discarding the second copy from hand along with the played
  one. The Basic from the discard pile takes the place of a Basic in play that has no Evolution on it; the old Basic goes
  to the discard pile. The new Pokémon keeps the old one's turn played, so it can evolve at once if the old one could.
  (Card text; owner decision on Evolved targets, 2026-12-04.)

## Damage and Knock Outs

- Tera Pokémon ex on the Bench take no attack damage, from either player (rulebook p.27).
- Knock Outs are checked only once nothing is pending (no choice, search, attach or yes / no), so every Pokémon that
  fell to one effect is Knocked Out together and their Prizes are taken at the same time. (Rulebook p.14; see
  `card-effects.md`, "Knock Outs wait for the effect to finish".)
- Durable Body (Annihilape PBL): checked when an attack's damage would Knock the Pokémon Out, before the Knock Out is
  resolved. Heads leaves it at 10 HP left (damage counters = HP - 10). It is not asked for Knock Outs from other causes
  (an Ability, HP dropping, Pokémon-Checkup damage, damage counters an attack places). (Card text; the compendium was not checked, 2026-12-04.)
- Dopey Face (Slowpoke MEP): the Pokémon can't be Confused while the Ability works; its other Special Conditions and
  the rest of the attack are unaffected. (Card text.)

## Trainers that search

- Boxed Order and other "your turn ends" cards: the search is answered first, then the turn ends (Pokémon Checkup
  and all), even when nothing was found. (Card text.)
- Call Bell works only on the second player's first turn (turn 2). Team Rocket's Proton may be played on the first
  player's first turn (`firstTurnSupporter` on the Trainer effect). (Card text.)
- Colress's Tenacity (a Stadium and an Energy) and Larry's Skill (a Pokémon, a Supporter and a Basic Energy) are one
  search panel taking at most one card of each kind; any of them may be left out. Larry's Skill discards the hand
  first, even when the deck has nothing to find. (Card text.)
- Cassiopeia is playable only when it is the last card in hand. Canari's discard is a cost chosen before the search
  (a forced pick when only one other card is in hand). (Card text.)
- The bot never plays Brilliant Blender or Larry's Skill: it has no plan for discarding its own cards.
- No Technical Machine Tool is in the card pool yet; TM Machine's filter (Tool with "Technical Machine" in its name)
  is untested against a real card.
- Looking at the top cards (Roto-Stick, Drayton, Explorer's Guidance, Grimsley's Move, Hassel, Waitress, Deduction
  Kit): the player sees only the top N; cards not taken are shuffled back into the deck, discarded (Explorer's
  Guidance) or shuffled onto the bottom (Grimsley's Move). Drayton takes at most one Pokémon and one Trainer.
  Explorer's Guidance puts exactly 2 into the hand (all of them if fewer are left). (Card text.)
- Grimsley's Move can't be used on either player's first turn (turn 1 and 2). Only a Basic [D] Pokémon can go to the
  Bench. Hassel needs a Pokémon of yours Knocked Out during the opponent's last turn (`knockedOutTurn`).
- Waitress: the top 6 cards are held while the player picks one Basic Energy and a Pokémon (or stops with none); the
  other cards are shuffled back into the deck. Deduction Kit: one panel shows the 3 cards; taking all 3 puts them back,
  the first picked on top, and taking none shuffles them onto the bottom. (Card text.)

## Recovering cards

- Max Rod, Miracle Headset and Tarragon take at least 1 card (they can't be played with nothing to take) and up to
  their limit; "any combination" is one pick of mixed cards. (Card text.)
- Great Haul Net: only a half that has cards to move is offered, and the card can't be played when neither has any.
  With both chosen, the Pokémon half is done first, then the Energy half, each asking for 1 to 3 cards. (Card text.)
- Perrin returns 0 to 2 Pokémon from the hand ("if you do": returning none finds nothing); the Pokémon found can be
  the same ones just returned. It can't be played without a Pokémon in hand. The bot never plays Perrin.

## Attaching Energy from the discard pile or the deck

- Glass Trumpet (needs a Tera Pokémon in play), Reboot Pod and Philippe can't be played with no legal target or with
  no Basic Energy in the discard pile. Glass Trumpet and Reboot Pod ask for one Energy per Pokémon, in turn; if the
  discard pile runs out the rest get none. Reboot Pod's Future Pokémon are those named "Iron ..." (as for
  Initialization). Philippe's Pokémon is chosen first, then up to 2 Energy. (Card text.)
- Energy Coin flips both coins and searches only if both are heads; the Energy found is attached to a Pokémon the
  player picks. Misty's Vitality asks for the Pokémon before the search (the card text asks after); all the Energy found
  goes to it, and the turn ends even if none is found. (Card text; choosing the Pokémon first is a simplification.)

## Evolving and swapping with Trainers

- Salvatore searches for a card with no Abilities that evolves from one of the Pokémon it may use, then puts it on that
  Pokémon (asking which when two share the name). It may be used on a Pokémon put down in setup or this turn, on
  turn 1 or 2 too, but not on one that already evolved this turn (a Pokémon with Evolution cards under it and
  `turnPlayed` this turn). Energy, damage and Tools stay; Special Conditions end; "when you evolve" Abilities are
  offered. Finding nothing is allowed. (Card text.)
- Ogre's Mask switches an Ogerpon ex in the discard pile with one in play, Active or Benched, through the same swap as
  Transformation Tome: everything attached, damage, conditions and turns in play stay on the new Pokémon. It needs one
  Ogerpon ex in each place. (Card text.)

## Healing Items

- Poké Vital A heals up to 150 from one damaged Pokémon (Active or Benched) and can't be played with none damaged.
  "Can't be put into your hand or deck from the discard pile": `canReturnFromDiscard` (helpers.ts) must be used by any
  effect that returns Trainer cards; the Max Rod / Miracle Headset / Tarragon / Great Haul Net filters already do.
- Tasty Rice Ball heals the Active Pokémon 30, and 30 more for each other copy in the discard pile (the card being
  played is not there yet). It can't be played when the Active Pokémon has no damage. (Card text.)

## Batch B decisions (owner, 2026-12-04)

- Lt. Surge's Bargain: when the bot is the opponent it agrees to each player taking a Prize card only if it is not
  ahead (it has as many or more Prize cards left than the player). Owner decision.
- Scoop Up Cyclone is playable even when the Active Pokémon is the only Pokémon in play; the player then has no
  Pokémon in play and loses. Rules as written; owner decision.
- Disruption Supporters and Items (Harlequin, Lucian, Hand Trimmer, Meddling Memo): the bot plays them with a simple
  rule (small own hand or large opponent hand), not held in `BOT_HOLDS`. Owner decision.
- A card that would do nothing can't be played, including cards that only hit the opponent (Meddling Memo and Hand
  Trimmer when the opponent has nothing to lose). Owner decision.

## Batch B1: healing Items and Supporters

- A healing card can't be played when it would heal nothing (and, for Lumiose Galette and Pokémon Center Lady, remove
  nothing): no damaged Pokémon among the ones it may use. Grisham needs damage on any Pokémon of either player. (Card
  text; owner decision on do-nothing cards.)
- Super Potion heals first; "if you do" means damage was healed, then one attached Energy of that Pokémon is discarded
  (the player picks; none attached means nothing is discarded).
- Dragon Elixir, Jacinthe and Clemont's Quick Wit read the Pokémon's printed type. Arven's Sandwich counts a Pokémon
  whose name starts with "Arven's ". Bianca's Devotion uses remaining HP with HP modifiers (Gravity Mountain, ...).
- Lumiose Galette removes "a" Special Condition: the player picks one when there are several. Pokémon Center Lady
  removes all of them.
- The bot holds Grisham (it heals the player too) and Super Potion (it throws an Energy away) for now.

## Batch B2: draw, discard and hand-shuffle Trainers

- The card being played has left the hand for its effect ("draw until you have 5" counts the other cards), but it is
  still in the hand when the game checks whether it can be played: every availability check counts the others.
- A card that would do nothing can't be played (owner decision): "draw until" cards with enough cards already, a
  draw with an empty deck, Hand Trimmer and Xerosic's Machinations when the opponent has no cards to discard (Hand
  Trimmer is checked on the opponent's hand only), Meddling Memo with an empty opponent hand, Awakening Drum with no
  Ancient Pokémon, Morty's Conviction with no opposing Bench, Gwynn with no Pokémon without a Rule Box.
- Ancient Pokémon: the data has no marker, so `isAncient` (helpers.ts) lists them by name: Great Tusk, Scream Tail,
  Brute Bonnet, Flutter Mane, Slither Wing, Sandy Shocks, Roaring Moon, Koraidon, Walking Wake, Gouging Fire and
  Raging Bolt, with their ex versions.
- Iris's Fighting Spirit and Morty's Conviction: the discard is the cost, chosen first; Iris can't be played with more
  than 6 other cards. Naveen: discarding is optional, but with 5 or more cards left in hand at least enough must go
  that something is drawn. Kofu: the cards go to the bottom in the order picked (the last picked lowest).
- Hand Trimmer: the opponent discards down to 5 first, then the player. Xerosic's Machinations and Hand Trimmer: the
  player who discards chooses the cards. Meddling Memo shuffles the opponent's hand under their deck, then they draw
  that many. Lucian: both hands go under the decks shuffled; if either had cards, the player flips first, then the
  opponent. Harlequin: the coin is flipped once, after both hands are shuffled in.
- Team Rocket's Archer reads `knockedOutNames`, which now records the turn: a Team Rocket's Pokémon of the player
  was Knocked Out in the turn number before this one. Team Rocket's Pokémon are the ones whose name starts with
  "Team Rocket's ".
- Lt. Surge's Bargain: the opponent answers a Yes / No choice; yes takes a Prize card for each player (the winner is
  decided as usual if one takes the last), no draws 4. The bot says yes when its Prize cards left are the player's or
  more.
- The bot plays the hand-disruption cards only by a hand-size rule (`BOT_PLAY_RULES` in bot.ts, e.g. Harlequin with 3
  or fewer cards of its own or 6 or more on the player's side) and holds Hole-Digging Shovel.

## Batch B4: switching, Energy moving and Special Condition Trainers

- Pokémon Catcher flips first and asks for the target on heads only. Prime Catcher gusts first; "if you do" then
  switches the player's own Active Pokémon (skipped with an empty Bench). Team Rocket's Giovanni switches first (only
  Team Rocket's Pokémon; a lone candidate is chosen without asking), then gusts. Repel: the opponent chooses their
  new Active Pokémon. (Card text.)
- Scramble Switch: after the switch the player may move any number of Energy (none included) from the old Active
  Pokémon, now on the Bench, to the new one. Zinnia's Trust moves exactly one Energy, when the old Active Pokémon has
  any. N's Plan moves 1 or 2 Energy from Benched Pokémon (several Pokémon allowed) to the Active Pokémon and can't be
  played without Energy on the Bench.
- Scoop Up Cyclone takes any Pokémon in play with everything attached to it (owner decision: playable with the Active
  Pokémon alone, and then the player has no Pokémon in play and loses). Taking the Active Pokémon makes the owner
  promote one from the Bench. Any effect that empties the board without a Knock Out is settled once the effect is
  over (`settleEmptiedBoard`).
- Dangerous Laser and Dark Bell can't be played when no Active Pokémon would change (already Burned and Confused;
  every Active Pokémon already Confused or [D]). Lisia's Appeal Confuses the new Active Pokémon, and needs a Benched
  Basic Pokémon on the opponent's side.
- Team Rocket's Venture Bomb: the counters are placed by a Trainer effect, so attack-only protections don't apply;
  Knock Outs they cause are settled when the card is done. Heads lets the player choose any opposing Pokémon.
- The bot holds all of these for now (BOT_HOLDS), except Dangerous Laser and N's Plan; it answers the choices they
  give it legally (Repel: its best new Active Pokémon).

## Batch B5: discarding Tools and Energy, lasting Trainer effects

- Enhanced Hammer and Rust Syndicate Grunt discard the one card the player picks (a Special Energy; any Energy). Tool
  Scrapper discards 1 or 2 Pokémon Tools from Pokémon of either side, each to its owner's discard pile. Megaton Blower
  strips every Tool and Special Energy from all of the opponent's Pokémon and discards a Stadium in play (whoever
  played it); it can't be played with nothing to discard. A card that would do nothing can't be played.
- Ruffian: the player picks 1 opposing Pokémon with a Tool or a Special Energy (owner decision on the unclear text:
  a Pokémon with only one of them is allowed), and the Pokémon loses its Tool and a Special Energy of the player's pick
  when it has them.
- Rust Syndicate Grunt: "during your opponent's last turn" is `knockedOutTurn[player] === turnNumber - 1`, as for
  Fezandipiti ex.
- Iron Defender and Roxie's Performance are effects on a side (`GameState.sideEffects`, lasting.ts), not on single
  Pokémon: they cover Pokémon that arrive later and end when the opponent's next turn is over. Iron Defender cuts 30
  from attacks on [M] Pokémon after Weakness and Resistance; Roxie's blocks retreat for Poisoned Pokémon. Neither
  card is blocked as "does nothing": what they protect against can still happen.
- Gladion's Final Battle can be played only when no other card is in the hand. Its +80 is a damage boost of the turn
  (`DamageBoost.noRuleBox`) for the player's Pokémon without a Rule Box.
- The bot holds Tool Scrapper and Roxie's Performance.

## Batch B3: the opponent's hand and deck, Dusk Ball

- Eri and Energy Swatter: the whole hand is named in the log ("reveals their hand"); the player then picks among
  the Items (up to 2) or Energy cards (1), shown as named options. Neither card can be played when the opponent's
  hand has no such card (owner decision on do-nothing cards). Energy Swatter's card goes to the bottom of the
  opponent's deck.
- Accompanying Flute looks at the top 5 of the opponent's deck (`PendingSearch.deckOwner`); any number of Basic
  Pokémon, up to the free spots on the opponent's Bench, go there; the rest is shuffled into the opponent's deck. It
  can't be played when the opponent's deck is empty or their Bench is full. The bot holds it.
- Dusk Ball: the 7 cards at the bottom are looked at; 1 Pokémon is revealed and taken; "put the remaining cards back
  on top ... shuffle your deck afterward" ends with the whole deck shuffled, so the remaining cards are simply
  shuffled in.

## Batch B6: the Antique Fossils (Items played as Pokémon)

- An Antique Fossil is an Item everywhere but in play: it is played from the hand during the player's turn only
  (Item locks stop it: Budew's Itchy Pollen today; Frillish, Galvantula ex, Jellicent ex and Tyranitar, still to be
  built, must lock Items through `trainerUnavailableReason` too, so they cover fossils), onto the Bench, never during setup, and it doesn't count as a Basic Pokémon for the mulligan
  check (owner decision). In play it is a 60-HP Basic [C] Pokémon with no attacks, no Weakness or Resistance, worth
  1 Prize card; Stage 1 Pokémon evolve from it by name. Knocked Out or discarded, the Item card goes to the discard
  pile.
- The named effect of each fossil (Protective Armor, Primal Root, ...) is an Ability (owner decision): Ability locks
  such as Team Rocket's Watchtower turn it off. "Can't be affected by any Special Conditions and can't retreat" is
  rules text and always applies. "At any time during your turn, you may discard this card from play" is a button
  (`Discard from Play`) that no lock stops; it gives no Prize cards, and discarding the Active Pokémon asks for a
  new one (or loses the game with an empty Bench).
- Protective Armor: 10 less damage after Weakness and Resistance to every Pokémon of its player, from the opponent's
  attacks, Benched ones included. Intimidating Jaw: 30 less from attacks by the opponent's Active Pokémon, before
  Weakness and Resistance, whatever they hit. Plume Protection: damage from the opponent's attacks to it on the Bench
  is prevented. Primal Root: the opponent's Basic Pokémon's attacks cost [C] more. Spiny Skull: 3 damage counters on
  the Attacking Pokémon after the attack damaged it in the Active Spot, even if it was Knocked Out (counters from an
  Ability). Protective Cover: the effects of the opponent's attacks on it are prevented (damage is not).
- Protective Sail (owner decision): an opponent's Supporter may still choose the Sail Fossil, but does nothing to it
  while the Supporter is being played: it isn't switched in or out, no damage counters are placed on it, and none
  of its Energy or Tools are discarded. Healing is not blocked.
- The bot holds the fossils.

## Batch B7: Strange Timepiece (devolving)

- Strange Timepiece picks 1 of the player's evolved [P] Pokémon (the type of its top card), then how many Evolution
  cards go to the hand (1 up to all of them, down to the Basic). Damage, Energy and Tools stay; Special Conditions
  and attack effects end, as when a Pokémon evolves. A Pokémon left with damage at least its HP is Knocked Out once
  the card is done. "Can't evolve this turn": the Pokémon counts as put into play this turn (`turnPlayed`), the same
  mark evolving leaves. (Card text.) `devolve` in `src/engine/cards/devolve.ts` is the shared step for later devolve
  effects; a fossil at the bottom of the stack becomes its Pokémon form again.
- The bot holds Strange Timepiece.

## Batch C: Pokémon Tools

- Tool effects that change damage or costs sit with the other passives (`src/engine/tools.ts`): Hop's Choice Band (+30,
  [C] less), Light Ball, Maximum Belt (+50 against an ex) add to the damage before Weakness and Resistance; Sacred
  Charm, Custom Vest, Thick Scale and the Berries take damage off after it. They are not Abilities or lasting effects,
  so an attack that ignores the Defending Pokémon's effects still pays them. Jamming Tower switches all of them off.
- Berries (owner decision): the Berry is discarded only when the attack's damage was still above 0 at the moment it took
  its 60 off (an attack from another type, or one that did no damage, leaves it attached). It works against damage to
  a Benched Pokémon as well.
- Survival Brace (owner decision): it also works on a Benched Pokémon that damage from an attack would Knock Out, as the
  card text only asks for full HP. The Pokémon is left with 10 HP and the Brace is discarded. Not for damage from its
  own player's attack (2026-12-23, see "Card interactions").
- Deluxe Bomb and Punk Helmet: counters go on the Attacking Pokémon after the attack, even if the holder was Knocked
  Out; Deluxe Bomb is discarded only if counters were placed (not when they were prevented).
- Amulet of Hope and Heavy Baton wait for the attack to finish (`koTriggers`), then the holder's owner is asked. Heavy
  Baton takes the Basic Energy off the Knocked Out Pokémon before it is discarded; those not moved (3 at most, only to
  Benched Pokémon) go to the discard pile.
- Tools that give an attack (owner decision): the holder can use it from the Pokémon's attack list, after its printed
  attacks, and the bot may too. Core Memory only works on Mega Zygarde ex. Mega Rayquaza Cap's Delta Gift searches
  once for each of your Pokémon that has a Cap.
- Backtrack Badge (owner decision): after a [C] Pokémon's attack has flipped coins, its player is asked once per turn
  whether to ignore them and flip again. The attack is played again from the state before it, with the flips carried
  on. The bot flips again when there were more tails than heads. A Confusion flip is not one of the attack's coins.

## Batch D: Stadiums

- Stadiums that say "both yours and your opponent's" apply to both players' Pokémon, whoever played the Stadium. Full
  Metal Lab, Granite Cave (after Weakness and Resistance, Benched Pokémon too) and Neutralization Zone work like
  Protective Armor: they are not effects on the Defending Pokémon, so an attack that ignores those effects is still
  reduced or stopped by them.
- Legendary Trench doubles every heal, including Trainer cards and Abilities (`healDamage` takes the game state for
  this). Moving damage counters is not healing. Legendary Summit and Lillie's Pearl add up (a [C] Lillie's Pokémon
  with a Pearl gives 2 fewer Prize cards, never below 0).
- Neutralization Zone is left out of every discard-pile choice, so nothing can put it into the hand or deck from there.
  Damage counters placed by an Ability are not attack damage and are not prevented.
- Dizzying Valley: only Confusion stays when a Pokémon evolves or devolves; other Special Conditions end as usual.
- Lumiose City (owner decision): the turn ends once the search is made, even when no Basic Pokémon is found or taken.
- Grand Tree (owner decision): the Stage 1 is searched first, then, only if one was put on, the Stage 2. If the Stage 1
  search finds nothing the Pokémon stays a Basic and no Stage 2 search follows. Not on the player's first turn, and not
  for a Pokémon put into play this turn.
- Fossil Quarry puts the Items on the Bench as the Pokémon they are in play (see Batch B6); it is not "playing" them, so
  an Item lock does not stop it. Team Rocket's Factory looks at the Supporter played from the hand this turn
  (`turnFlags.supporterName`).
- The bot uses the draw, search and heal Stadium effects, and never Prism Tower, Mystery Garden, Lumiose City or
  Surfing Beach.

## Batch E: Special Energy

- What an Energy provides is worked out in `energyFrom` (passives.ts): Ignition Energy [C] ([C][C][C] on an Evolution
  Pokémon, a card with an "evolves from"), Legacy Energy every type (1), Neo Upper Energy [C] (2 of every type on a
  Stage 2). Team Rocket's Energy provides two `PsychicOrDarkness` units: each pays one [P] or one [D] (or a [C]), and
  counts as [P] and [D] for "for each Energy" text.
- Ignition Energy is discarded at the end of its player's turn, after Powerglass and before Pokémon Checkup, whichever
  turn it was attached.
- Legacy Energy (card text): 1 fewer Prize card when its Pokémon is Knocked Out by attack damage, once per game for each
  player (`legacyUsed`). A second Legacy Energy does not add to it, and it adds to Lillie's Pearl and Legendary Summit.
- Team Rocket's Energy can't be attached from the hand to anything but a Team Rocket's Pokémon; one put on another
  Pokémon by an effect is discarded as soon as the action is done.
- Nitro Fire Energy discarded from its [R] Pokémon by that Pokémon's attack goes to its player's hand after the attack's
  damage and effects (even if the Pokémon was Knocked Out), by the same step that returns Boomerang Energy.
- Rocky Fighting Energy stops effects of the opponent's attacks (Special Conditions, switching, counters) on its [F]
  Pokémon, like Mist Energy; damage still applies. Shadowy Darkness Energy prevents attack damage to its [D] Pokémon on
  the Bench. Spiky Energy puts 2 counters on the Attacking Pokémon (each Spiky Energy), even if the holder was Knocked
  Out. Voltaic Lightning Energy adds +20 for each one on the attacking [L] Pokémon, also when that attack discards it
  (Riotous Blasting, Disaster Shock): the Energy to discard is chosen first, then the damage is done, then it is
  discarded. Source: TPCi Rules Team, 2024-07-11, on Mirage Barrage discarding a Double Turbo Energy (still 20 less),
  [compendium](https://compendium.pokegym.net/category/6-energy/double-turbo-energy). Magnetic Metal Energy: no Retreat
  Cost for its [M] Pokémon.
- The bot has none of these in its decks, so it has no rules for them.

## Batch F: Special Condition attacks

- "Your opponent's Active Pokémon is now ..." is an effect of the attack: effect prevention (Mist Energy, Emperor's
  Stance) and condition shields (Festival Grounds, Bubbly Water Energy) stop it, as do the other condition attacks.
  Damage is dealt either way. "This Pokémon is now ..." (Conkeldurr, Wailord ex) can't be prevented.
- A coin flip attack that gives a condition flips once, after the damage. The Pokémon Checkup after the attack then
  flips for Sleep and Burn as usual, so a condition given by the attack can be gone before the next turn.
- Pawmot's Voltaic Fist is an optional add-on: the player says yes or no before the attack, yes costs 60 damage to Pawmot
  and gives Paralysis. The bot decides it like the other add-ons.
- N's Joltik's Tool discard comes before damage (the new `before` step of an attack effect), so a Berry or Survival
  Brace on the Defending Pokémon is gone when the damage is worked out. It is an effect, so effect prevention stops it,
  and then the Defending Pokémon is not Paralyzed either.

## Batch G: coin flip attacks

- Coins are flipped one at a time when the attack's damage is worked out, so Backtrack Badge can offer to flip them
  again. "Flip a coin. If tails, this attack does nothing" removes the damage only: the cards in this group have no
  other effect.
- "Knock Out" by Iono's Electrode and Alolan Exeggutor ex is an effect, not damage: it is stopped by effect prevention
  (not by damage prevention), the Prize cards are the Pokémon's normal value, and Lillie's Pearl, Amulet of Hope and
  Heavy Baton do not trigger. Iono's Electrode has exactly 100 HP, so its own 100 damage Knocks it Out, as the card
  intends; both players take their Prize cards, and if that decides the game it is a tie by the usual rules.
- Swinging Sphene on tails Knocks Out a Benched Basic Pokémon the attacker chooses; with none, nothing happens. On heads
  the Defending Pokémon must be a Basic Pokémon.
- Try to Imitate (Ethan's Sudowoodo): on heads the player picks 1 of the Defending Pokémon's attacks, with no Energy
  needed, and it is used as this attack. With a single attack the choice is made at once.

## Batch H: damage that depends on the board

- "Prize cards taken" is counted as 6 minus the Prize cards left, and "Prize cards your opponent took during their
  last turn" (Okidogi) comes from a log of Prize cards taken by turn (`state.prizeLog`): the turn before the current one.
- "Used an attack during your last turn" (Koraidon, Unrelenting Onslaught) is the Pokémon's own record of the turn it
  last attacked (`attackedTurn`), compared with the player's previous turn (two turns back). The attacker itself does not
  count: "1 of your other Ancient Pokémon". A Pokémon that was Benched since then still counts.
- "Was healed during this turn" (Lurantis ex) is set whenever damage is actually removed (`healedTurn`); healing a
  Pokémon with no damage does not count. Legendary Trench's doubling does not change that.
- "Moved from your Bench to the Active Spot this turn" uses the existing `movedActiveTurn`; "evolved from Gimmighoul
  during this turn" is the Pokémon's last evolution card and the turn it was played.
- Stadium attacks (Chi-Yu, Mamoswine, Mega Hawlucha ex) add the damage first, then discard the Stadium. Eternatus's
  World Ender does nothing without a Stadium in play. Cetitan ex's discard is an add-on: the player says yes, and the
  bot says yes only when it makes a Knock Out.
- Gutsy Swing (Conkeldurr) costs nothing while Conkeldurr is affected by a Special Condition, so it can be used with no
  Energy attached.
- Haxorus's Axe Blast and Mega Darkrai ex's Abyss Eye Knock Out by an effect (see Batch G): effect prevention stops them,
  and no Lillie's Pearl or Amulet of Hope triggers.
- N's Sigilyph wins the game the moment the attack is used with exactly 1 Prize card left, before any Knock Out.
- Unown's extra Prize card applies only when the Defending Pokémon is Knocked Out by the attack's damage (effect
  Knock Outs do not count); it is added to the Pokémon's usual value after Lillie's Pearl.
- Bug Out reveals the bottom 7 cards, counts every Pokémon among them that has an attack named Bug Out (the attacker's
  own name included), shuffles the revealed Pokémon back into the deck and discards the other cards.
- "Pokémon V" is matched by name (V, VMAX, VSTAR); the card data has no V Pokémon yet.
- Sandy Shocks ignores Weakness only; Resistance still applies.

## Batch I: self-damage, healing and switching

- "This Pokémon also does N damage to itself" is not damage from an attack: Weakness, Resistance and damage-reducing
  effects do not apply, and it can Knock Out the attacker (both players then take Prize cards as usual).
- "Heal N damage from this Pokémon" heals after the attack's damage; Legendary Trench doubles it. Healing a Pokémon with no
  damage is allowed and heals nothing.
- "Heal from 1 of your Pokémon" (Dolliv, Spritzee) is a choice among the damaged Pokémon; with none damaged, nothing
  happens. The bot picks the most damaged one.
- Push Down and Whirlwind switch out the Defending Pokémon after the damage; the opponent chooses the new Active Pokémon.
  Nothing happens with an empty Bench or when the damage already Knocked the Defending Pokémon Out.

## Batch J: the discard pile

- Counts read the discard pile as it is when the damage is worked out. Kyogre's Riptide counts the Basic [W] Energy
  cards first and shuffles those cards into the deck after the attack's damage.
- "Ancient card" (Roaring Moon, Vengeance Fletching) counts the Pokémon with the Ancient trait (the list in
  `helpers.ts`) and cards whose name starts with "Ancient". The card data has no Ancient marker, so Ancient Tools and
  Items not named that way are not counted.
- "Put up to 3 Pokémon from your discard pile onto your Bench" asks for the cards (a Pokémon of any Stage, as the card
  says), is limited by the room on the Bench, and does nothing with a full Bench. Neutralization Zone cannot be taken.
- Attaching Energy from the discard pile "in any way you like" (Morpeko, Dedenne) holds the cards chosen and attaches
  them one by one; the player may stop, and what is left goes back to the discard pile. Dedenne's Tail Generator takes at
  most as many cards as there are Energy cards attached to all of the opponent's Pokémon (counting cards, not what
  they provide), and the cards may only go on [L] Pokémon (new `targetType` of a held attach).
- Regi Charge attaches straight to the attacking Pokémon.

## Batch K: draw, search and the hand

- "If you go first, you can use this attack during your first turn" (Delibird, Exeggcute, Raikou ex, Tapu Koko,
  Volbeat) is a flag on the attack (`firstTurn`): only that attack is allowed on turn 1, the others still are not.
- "You may draw cards until you have N cards" is asked before the attack as an add-on; the bot always says yes. "Draw
  until you have N" draws nothing when the hand already has N or more.
- Deck searches can always find nothing (the deck is hidden), so "you may search" and "search" play the same.
  "Search ... and put them onto your Bench" takes Basic Pokémon only (Charjabug and Lampent are Stage 1, so their own
  attacks find nothing to bench).
- "Attach them to 1 of your Pokémon" (Flareon ex, Shaymin) asks for the Pokémon first, then searches; "in any way you
  like" holds the cards and places them one by one. Peak Acceleration and Prism Charge only place on Future and Tera
  Pokémon (new `attachRule`), and do not search when there is none in play. Jolting Charge is two searches, [G] then [L].
  Kaleidowaltz is one search for up to 2 cards for each heads.
- Okidogi ex is Poisoned only when the search attached at least 1 Energy (a search hook, `SEARCH_HOOKS`).
- "Discard N cards from your hand. If you can't, this attack does nothing" (Ceruledge, Decidueye, Hydrapple) discards
  before the damage; Basic Energy cards of a type are all alike, so no choice is asked.
- "You may discard any number / up to 4 cards ... for N damage each" (Mega Clefable ex, Team Rocket's Honchkrow) and
  "you may attach any number of Basic [W] Energy cards from your hand" (Gorebyss) ask before the attack which cards
  (`AttackEffect.picks`, added in Batch M), any number from none up to the limit. Mega Clefable ex's bot discards the fewest that
  Knock Out the Defending Pokémon, else none. Honchkrow's discards what Knocks Out, else what Knocks Out in two attacks,
  else none, and more than 3 on a 1-Prize Pokémon only to win. With no two-attack Knock Out on a multi-Prize Pokémon,
  and an Ariana in hand or still in the deck, it dumps the other Supporters so she draws more, keeping one Ariana,
  and one Giovanni late or when it is the last (owner decision, 2026-12-07). The bot's Gorebyss attaches every Basic [W]
  Energy. Doublade reveals every Honedge, Doublade and Aegislash in the hand, since revealing costs nothing.
- Mega Greninja ex puts the first [W] Energy attached into the hand; Zarude puts all of them.
- Team Rocket's Crobat ex: yes is asked before the attack; afterwards its Energy and Tools are discarded and the
  Pokémon (with the cards it evolved from) goes to the hand.
- Wicked Impact checks the name of the Supporter played from the hand this turn.

## Batch L: counting Energy, and leaving play

- "For each Energy attached" counts the Energy provided (`energyOn`), so an Energy card that provides 2 counts 2 and
  Team Rocket's Energy counts for both [P] and [D]. "For each Special Energy", "Basic Energy" and "each type of Basic
  Energy" (Sylveon ex) count Energy cards. "At least 2 extra Energy (in addition to this attack's cost)" is the Energy
  provided minus the number of symbols in the cost.
- "For each Energy attached to all Pokémon" (Delphox) counts both players' Pokémon, the attacker included.
- Windup Swing can't do less than 0 damage.
- A coin for each Energy (Brambleghast, Volcanion) flips as many coins as the Energy counted when the attack is used.
- Leaving play by an attack's effect (Lokix, Revavroom ex, Gholdengo, Poliwrath, Team Rocket's Moltres ex) is not a
  Knock Out: no Prize cards are taken. The player whose Active Pokémon left chooses a new one; with no Pokémon left they
  lose. Team Rocket's Moltres ex discards the Defending Pokémon after the damage, so a Defending Pokémon that the damage
  would Knock Out is discarded instead, and no Prize card is taken for it. Effect prevention stops that discard.
- Intense Kiss and Corrosive Sludge put an effect on the Defending Pokémon (`discardAtEndOfTurn`): at the end of its
  owner's next turn, after "end of turn" Energy and before Pokémon Checkup, it is discarded with all attached cards (no
  Prize cards). Like other effects on the Defending Pokémon, it ends when that Pokémon leaves the Active Spot or evolves.

## Batch M: discarding Energy

- "Discard N Energy from this Pokémon" discards N Energy cards, which its player picks. A card that provides 2 Energy
  still counts as 1 card. This is a simplification: by the rules it could count for 2. With N or fewer cards attached,
  all of them are discarded without a question.
- "Discard an Energy from your opponent's Active Pokémon": the attacking player picks the card. When an effect prevents
  the attack's effects on that Pokémon, nothing is discarded. Hydreigon discards one card for each heads and Lugia ex
  one for each heads before tails, never more than are attached. Fully Singe does nothing unless the Defending Pokémon
  is a Pokémon ex.
- Cursed Edge and Corrosive Liquid skip any of the opponent's Pokémon that an effect protects from attack effects.
  Reaping Dash strips the Defending Pokémon before the damage is worked out, so a Tool that would reduce the damage no
  longer does.
- "Discard up to N ... this attack does X damage for each card you discarded": the attack asks before it is carried
  out (`AttackEffect.picks`). The player picks the cards; none is allowed. The attack is then declared again with the
  picks, and the cards are discarded just before the damage. A failed Confusion flip discards nothing. "Any amount"
  (Mega Charizard X ex, Raging Bolt ex) offers every matching card. Steel Burst has no choice: it discards all [M]
  Energy.
- Dynamic Blaze checks the Defending Pokémon when the attack starts, for both the 140 more damage and the discard.
- Onyx takes the Prize card after discarding the Energy. Taking the last Prize card wins once the attack is over.
- Disaster Shock's yes discards 2 [L] Energy cards (Basic Energy first) and is offered only when 2 are attached.
  Riotous Blasting's yes discards everything, which may be nothing.

## Batch N: the opponent's hand and deck

- "During your opponent's next turn, they can't play any Item / Supporter / Stadium cards from their hand", "can't play
  any Pokémon from their hand to evolve" and Quaking Fist are side effects on the opponent (`handLock`). They are not
  effects on the Defending Pokémon, so nothing that protects a Pokémon from attack effects stops them. Budew's Itchy
  Pollen uses the same lock now.
- Quaking Fist: each Trainer card the opponent tries to use from their hand (Items, Supporters, Stadiums and Tools
  attached from the hand) needs heads. On tails the card is discarded instead, and still counts as the turn's Supporter
  or Stadium. Only the half that was played of a Legendary Stadium is discarded. (Our reading; no ruling found.)
- Cursed Roots stops Energy cards attached from the hand with the turn's attachment. Abilities that attach from the hand
  are not stopped yet.
- Scorching Earth discards only a Stadium the opponent played, and the lock follows only when it did.
- Scream (Scream Tail ex) can be used only on turn 2, the first turn of the player going second.
- Milling and hand discards are not effects on a Pokémon, so they can't be prevented. "Random" cards are drawn with the
  game's seeded random numbers.
- Land Collapse looks at the Supporter played this turn. The card data marks no card as Ancient or Future: the Ancient
  Supporters are listed by name (Explorer's Guidance, Professor Sada's Vitality), Future Pokémon are the "Iron ..."
  ones, and the Future Trainers in the data are Prime Catcher and Reboot Pod.
- Revealing a hand writes every card in it to the log. Mega Absol ex, Luxray ex and N's Purrloin choose any card there.
  Lickitung chooses up to 2 Basic Pokémon, no more than the opponent's Bench has room for.
- Look-Alike Show offers only Supporters whose conditions the attacking player meets. The Supporter's effect is used by
  the attacking player, and the card stays in the opponent's hand.
- Haughty Order shuffles the opponent's deck before the chosen attack is used. The attack is used without its Energy
  cost, as with other attacks used as this attack. Choosing none is allowed.
- Banette, Salazzle and the second half of Hacking ask the opponent to choose from their own hand. Salazzle's "evolved
  from Salandit during this turn" means the Salazzle was evolved this turn and the card under it is Salandit.
- Upthrusting Horns takes 2 Energy cards (both or none, or all of them when fewer are attached). Effect prevention stops
  it.
- Mystical Eyes devolves the chosen evolved Pokémon by one Stage, as Strange Timepiece does. Effect prevention protects a
  Pokémon from being chosen.
- Hammer-lanche discards the top 6 before the damage and counts the Basic [W] Energy cards among them. The bot can't see
  the deck, so its estimate is 0.

## Batch O: Lasting effects (next turn), part 1

Source for all of these: the card texts in `src/cards/cards.json`; no ruling beyond the rulebook was needed.

- "During your next turn, this Pokémon can't attack" and "can't use attacks" are the same effect (`cantAttack`, 2 turns from now). "Can't use <this attack>" is `cantUseAttack` for that attack only.
- The effects on this Pokémon (damage reduction, preventing damage from Basic Pokémon, preventing all damage and effects) go away if it moves to the Bench or evolves, as every lasting effect does (`lasting.ts`).
- Effects on the Defending Pokémon (can't retreat, weakened) are stopped by effect prevention (Mist Energy, Emperor's Stance), as `onDefenderNextTurn` does.
- Raikou ex, Power Rush: the lock applies only on tails (its text); the 200 damage is done either way.
- Trumbeak, Fly: one coin. Tails: the attack does nothing (no damage, no protection). Heads: the damage, and the protection for the opponent's next turn.
- Slakoth, Take It Easy: "During your next turn, this Pokémon can't retreat" is read as lasting through the owner's next turn (2 turns from now), so it also blocks retreating then, not on the opponent's turn in between.
- Tyrogue, Pow-Pow Punching: flip until tails, 30 more damage for each heads (10 + 30 per heads).
- "Takes N less damage" is applied after Weakness and Resistance; "do N less damage" (Growl and the like) before them, as the card texts say.

## Batch O: Lasting effects (next turn), part 2

Source for all of these: the card texts in `src/cards/cards.json`; no ruling beyond the rulebook was needed. All 27 cards are built.

- "During your opponent's next turn, the Defending Pokémon can't use attacks" (Aurorus, Cubchoo, Masquerain, N's Vanillish) is the same `cantAttack` effect as "can't attack"; effect prevention (Mist Energy, Emperor's Stance) stops it.
- Klefki, Team Rocket's Murkrow: the attacking player chooses from the Defending Pokémon's own attacks (the card's printed ones; attacks lent by an Ability or Tool are not offered). The lock is by attack name, so it covers a same-named attack too. Effect prevention stops it. The bot locks the attack with the most printed damage (simplification: it does not look at what the opponent can pay for).
- Sandygast, Sand Attack: the coin is flipped when the Defending Pokémon's attack is declared, after any question the attack asks first (an add-on, a pick) and after a Confusion flip (a Confused Pokémon that fails its own flip does not flip again). Tails: nothing of the attack happens, no Energy is discarded, the add-on isn't paid, and the turn ends as it does after an attack (it counts as having attacked, but not as having used the attack for "used X last turn"). Flagged: the question the attack asks first is still asked before the flip.
- Vibrava, Screech and Stunfisk, Pouncing Trap: "During your next turn, the Defending Pokémon takes N more damage from attacks (after applying Weakness and Resistance)" is `extraDamageTaken` on the Pokémon that was Defending, starting on the attacker's next turn. It is added after Weakness and Resistance and before Tools and other reductions, only when the attack still does damage (an attack that does 0 gets nothing), and is ignored by an attack that isn't affected by effects on the Defending Pokémon. If that Pokémon leaves the Active Spot the effect is gone (every lasting effect is). Pouncing Trap's "can't retreat" is the usual effect for the opponent's next turn.
- Archaludon ex, Metal Defender: `noWeakness` through `weaknessOf`, so the bot's and the engine's damage agree. An attack that isn't affected by effects on the Defending Pokémon (Crustle, Demolish) still counts Weakness.
- Manectric (Evolution Pokémon: anything with an "Evolves from" or a Stage 1 / Stage 2 / MEGA subtype), Terapagos ex (Basic, not [C]), Deoxys (the attacker has an Ability printed on it, working or not): `preventDamageFrom`. Only damage is prevented; the attack's effects still happen (the text says "damage").
- Miraidon, C.O.D.E.: Protect: the effect sits on Miraidon, protects each of its owner's Future Pokémon (Miraidon too) from damage by Pokémon ex, and is gone as soon as Miraidon is not Active (it moves to the Bench). Flagged: the engine's `isFuture` is only the "Iron ..." Pokémon; this card also counts Miraidon (name starts with "Miraidon") as Future, locally, so Miraidon protects itself. Other Future checks (Techno Radar and the like) still don't count Miraidon.
- Shelmet, Shell Smack (coin) and Giratina, Chaos Crawler: `preventDamage`, damage only, any attacker. Chaos Crawler can't be used if one of the player's Pokémon used Chaos Crawler during that player's last turn (`GameState.attackLog`, kept for the last few turns). A Chaos Crawler used by copying another attack is not recorded (copied attacks are not logged); not built.
- Rillaboom, Drum Beating: the Defending Pokémon's attacks and Retreat Cost cost one [C] more. The attack cost is added before Tools change it; the retreat cost is added next to Gravity Gemstone (printed + additions), then Air Balloon and Rescue Board reduce it. A Pokémon whose Retreat Cost is "none" by a rule (N's Castle, Skyliner, Magnetic Metal Energy) stays at none, as for Gravity Gemstone (simplification).
- Gouging Fire ex, Blaze Blitz: `cantUseAttack` with no end, cleared when the Pokémon moves to the Bench (retreat, a switch effect, Scoop Up), which clears every attack effect. If it returns to the Active Spot it can use the attack again. While it stays Active the lock never ends.
- Meloetta ex, Pecharunt: only the named attack gets the boost, on the owner's next turn. Rampardos ex: every attack of that Pokémon gets +150, but only against the opponent's Active Pokémon (the engine's attack damage is worked out for the Active Pokémon only; damage to the Bench is not boosted). All before Weakness and Resistance. The boost is lost if the Pokémon leaves the Active Spot or evolves.
- Ethan's Pinsir, Hop's Trevenant: "Ethan's Pokémon" / "Hop's Pokémon" are the Pokémon whose name starts with "Ethan's " / "Hop's ". Iron Leaves, Koraidon ex, Terrakion: any Pokémon of the player. All read `knockedOutNames` for a Pokémon of the player that was Knocked Out in the previous turn by damage from an attack (`byAttack`: not by an effect such as Destined Fight, not by a Pokémon's own damage counters). The Benched Pokémon count too. They are not reset at the start of a turn; the turn number is compared instead, which gives the same answer.
- Mega Heracross ex, Juggernaut Horn: the damage is the total that attacks put on this Pokémon in the previous turn (several attacks add up; it is what was actually put on it, after Survival Brace). Damage counters placed by an effect are not damage from an attack. The record is kept by `dealAttackDamage`, so any attack damage to a Benched Pokémon must go through it to count (the Batch P attacks should).

## Batch P1: Chosen-target and Bench damage

Source for all of these: the card texts in `src/cards/cards.json`; no ruling beyond the rulebook was needed. 96 attacks are built; the rest of the group (57) is Batch P2.

- Damage to a Pokémon the attacker's player picks ("also does 30 damage to 1 of your opponent's Benched Pokémon", "does 60 damage to each of 2 of your opponent's Pokémon") goes through `attackTarget` and so `dealAttackDamage`: Weakness and Resistance only on the Active Pokémon (as the card says), Tools and Survival Brace as for any attack damage, and the Pokémon's damage-taken record (Juggernaut Horn) counts it. Effect prevention that stops damage (Protective Cover and the like) is checked per target.
- "Each of 2" / "2 of": the player picks 2 different Pokémon; when there are fewer than 2 to pick, all of them are hit (Kyurem, Trifrost does the same).
- Oil Salvo: six separate picks of 20 damage, asked one at a time; the same Pokémon can be picked again. "Isn't affected by Weakness or Resistance" is passed to the Active Pokémon's damage (`noWeakness` in the choice data).
- Excadrill ex, Piercing Drill and Meowscarada ex, Magical Bullet: only a Benched Pokémon that has damage counters can be picked; with none, nothing happens (not even the Active Pokémon is a choice: the text says Benched).
- Deoxys, Psyspear: "at least 2 extra Energy (in addition to this attack's cost)" is read as 5 Energy provided, the cost being [P][P][P] (Energy counted as provided, so a Double Turbo Energy counts 2). Wo-Chien, Hazardous Greed: the deck is checked when the effect is carried out (after the damage to the Defending Pokémon).
- Greninja ex, Stealthy Slash and Team Rocket's Sneasel, Strike the Sleeper: the Pokémon is picked first, then the damage is worked out from its damage counters (30 / 20 each). A Pokémon with no counters can be picked and takes 0. Weakness applies to a picked Active Pokémon, not to a Benched one.
- Cynthia's Spiritomb: Raging Curse counts the damage counters on all Benched Pokémon whose name starts with "Cynthia's ", not the Active one. Raticate counts Benched Rattata the same way; Marowak, Bone Vengeance checks the Benched Cubone (by name).
- Everyone Explode Now (Drifblim): the damage counts the Drifloon and Drifblim in play (including this one) before the 30 to each of them. The 30 is dealt by `dealAttackDamage` to this Pokémon too, with no Weakness or Resistance; the Benched ones take the reductions that apply to them (see Batch P2), this Pokémon none. It can Knock Out one of them.
- Igglybuff, Bouncy Circle: "maximum HP of 30" uses the HP the Pokémon has now (`effectiveHp`). Relicanth: any Benched Pokémon with "Antique" in its name. Zoroark, Illusory Hijacking: Pokémon ex (tag) and Pokémon V (name ends in V, VMAX or VSTAR).
- Terapagos ex, Unified Beatdown: unavailable on turn 2, which is always the second player's first turn.
- Mega Mawile ex, Huge Bite: "base damage is 30" replaces the printed 260 when the Defending Pokémon has damage counters before the attack (Weakness and the rest still apply to the 30). Mega Pyroar ex, Fiery Big Bang: 290 less 10 per counter, never below 0.
- "You may switch this Pokémon with 1 of your Benched Pokémon" (Flygon ex, Mega Latias ex, Noivern ex): asked after the damage; no pick keeps it Active. The bot always declines (the same simplification as Mew ex, Teleportation Burst). Accelgor and Salazzle ex give their Special Conditions before the switch, so the attacker's own Special Conditions are not an issue; a Pokémon that moves to the Bench loses its conditions as usual.
- Damage counters are not damage: no Weakness or Resistance, no Tools; effects that stop the attack's effects (Mist Energy, Emperor's Stance, Battle Cage for the Bench) stop them on the opponent's Pokémon, and they are placed on the player's own Pokémon whatever protects them from the opponent (Cofagrigus, Law of the Underworld). "A Pokémon that has an Ability" counts only a Pokémon with an Ability that works right now; one whose Abilities are turned off (Legendary Pyroduct, Team Rocket's Watchtower, Initialization, Damp for its own Ability) doesn't count (owner decision, 2026-12-04).
- "In any way you like" (Sinistcha, Cursed Drop): one counter at a time. Flutter Mane, Hex Hurl uses the Benched-only version of the same question as Phantom Dive.
- Sinistcha ex, Re-Brew: the number of counters is counted before the Energy goes back; the Basic [G] Energy in the discard pile is shuffled into the deck even when the counters are prevented, and nothing happens at all with none.
- Discarding first (Dual Tail, Inferno Kick Flurry, Mirage Barrage, Explosion Y: "Discard N Energy ... damage" and the all-Energy ones): the Energy is discarded, then the targets are asked. With "Discard all [R] Energy" (Armarouge, Crimson Blaster) only Energy that provides [R] goes. Damage that depends on Energy attached (Raging Bolt, Seaking) is counted before anything is discarded (neither discards).
- Leafeon ex, Moss Agate: heals 100 from each Benched Pokémon after its 230 damage; the Active Pokémon is not healed.
- Skipped on purpose: Sinistcha, Matcha Spin ("Hide 'n' Sneak" Pokémon in the discard pile needs a ruling on what counts). Every other card of this batch's list is built.

## Batch P2: Chosen-target, Bench and counters damage (the other 57)

Source: the card texts in `src/cards/cards.json`. All 57 are built (B 2, E 11, F 3, L 3, N 2, O 4, P 6, Q 7, S 4, T 2, U 2, V 3, W 3, X 3, Z 1, Sinistcha 1). Attack damage to any Pokémon goes through `dealAttackDamage` (Weakness and Resistance only on the opponent's Active Pokémon). Readings that need the owner's confirmation are marked **Doubt**.

- Spread attacks (Emolga, Flygon ex, Frosmoth, Hippowdon, Kyurem ex, Vanilluxe, Salamence ex, Arbok, Ting-Lu, Vaporeon ex): `hitEach` hits every Pokémon in the scope, with prevention checked per target. A Tera Pokemon on the own Bench still prevents it (**Doubt**). The bot estimate (`chosen`) for the no-Weakness spreads (Flygon ex, Vaporeon ex) passes "no Weakness" on (owner decision, 2026-12-04). Nullifying Zero is a coin flip and is not described to the bot.
- Gusting (Clefairy, Follow Me; Primeape, Drag Off): a Benched Pokémon protected from the attack's effects (Mist Energy and the like) can't be picked. Drag Off's 30 is dealt to the new Active Pokémon with Weakness (**Doubt**).
- Retaliation (Bouffalant, Iron Boulder ex, Mega Slowbro ex, Zamazenta): an effect of the defender's attack, so attack-effect prevention on the Attacker (Mist Energy) stops it (owner decision, 2026-12-04). The counters are placed with the retaliator as the source. It fires only for the damaged Active Pokémon. Strong Bash counts the damage done.
- Moving damage counters (Alakazam, Cofagrigus, Ninetales, Wobbuffet): it is not damage, so damage prevention doesn't apply; attack-effect prevention applies to each Pokémon touched (source and destination) (owner decision, 2026-12-04). Battle Cage does stop counters moved onto the opponent's Bench (changed 2026-12-23, see "Card interactions").
- Evo-Powder (Vivillon): only Pokémon that could evolve normally are evolved (not played or evolved this turn; never on turn 1 or 2) (owner decision, 2026-12-04). Forest of Vitality is not applied.
- Bench damage reductions (owner decision, 2026-12-04): attack damage to a Benched Pokémon, the opponent's or the player's own (spread, picked, self-damage of Centiskorch, Diggersby, Girafarig, Drifblim; **for the player's own Bench this changed on 2026-12-23, see "Card interactions"**), takes every reduction that applies to that Pokémon except Weakness and Resistance: lasting effects (`damageReduction`, side `typeReduction`), Protective Armor, Full Metal Lab, Granite Cave, Berries (discarded when they reduced it), Sacred Charm, Custom Vest and Thick Scale. Both sides go through `chosenHitDamage` (`damage.ts`), which `dealChosenDamage`, the bot's estimate (`rankTargets`) and `hurtOwn` use. An Active Pokémon hurting itself (Palafin, Vanguard Punch; the Drifblim itself) takes none of them. Extra damage taken (Screech) is not a reduction and still doesn't apply to Bench damage.
- Azurill (DLR-80), Bouncy-Bounce Charge is only an attack, not an Ability (owner decision, 2026-12-04). The TCGdex data lists it as an Ability too; `scripts/build-card-data.mjs` drops an extra Ability with the name of one of the card's attacks.
- Search-and-attach to 1 Pokémon (Azurill, Smoochum, Shaymin, Flareon ex): the deck is searched first, then the player picks the Pokémon, and every card found goes on it (owner decision, 2026-12-04; held cards with `allToOne`). With no Pokémon that could take them (no Benched Pokémon, no Benched [G] Pokémon for Shaymin) there is no search. The bot picks the Pokémon whose attack the Energy brings closest to being paid (the plan's own pick when the deck has one), else the one with the most Energy. Mega Gardevoir ex and Vivillon use one search per Benched Pokémon, chained.
- Expelling Tornado (Shiftry) with 3 or fewer Benched Pokémon does nothing. Sylveon ex, Illumise: with fewer Pokémon than picks, all are chosen. Illumise, Slowing Perfume is usable only on turn 2 (all checked against the card texts).
- Undulating Slice (Walking Wake): the player picks 0 to 9 counters ("up to 9", not capped by HP); the bot places them only to Knock Out.
- **Doubt** Matcha Spin and Spiritual End count Hide 'n' Sneak cards in the discard pile by Ability name (as Dhelmise does). This replaces the P1 note that skipped Matcha Spin.
- **Doubt** Poison with N counters (Crobat 2, Mega Dragalge ex 16): a later ordinary Poison replaces the amount.
- **Doubt** Devolving (Espeon ex, Espeon): each evolved Pokémon, Active and Bench, loses its top Evolution card (to the deck for Amazez, to the hand for Miraculous Shine); a Pokémon protected from the attack's effects is skipped; damage left on it may Knock it Out afterwards.
- Palafin, Vanguard Punch: the self-damage counters are counted when the effect resolves.
- Bench discard (Jolteon ex, Team Rocket's Mewtwo ex): the Energy is discarded first, the optional extra only when the bot sees a Knock Out.

## Batch Q: other attacks

- **"Isn't affected by any effects on your opponent's Active Pokémon"** (Sonic Edge, Shred, Superb Scissors, ...): the
  existing `ignoreDefenderEffects`, as for Destructive Drill. Lasting effects on the Defending Pokémon (damage reduction,
  "takes more damage", prevention from `preventAll` / `preventDamageFrom`) are skipped; Weakness and Resistance still
  apply unless the card says so (Demolish, Swift, Nebula Beam), and Abilities and Tools no longer reduce the damage
  (2026-12-23, see "Card interactions").
  **Abilities that prevent the damage are skipped too** (owner decision, 2026-12-23: Crustle's Mysterious Rock Inn, Sylveon,
  Cornerstone Mask Ogerpon ex, Milotic ex, ...). Before, they still stopped these attacks. The owner: "Shred effects
  like Lopunny's 2nd attack is specifically made to ignore abilities like Crustle's." Also players on
  [PokéBeach](https://www.pokebeach.com/forums/threads/rules-regarding-shred-attacks.154521/) and the
  [official forum](https://community.pokemon.com/en-us/discussion/12406/can-walking-wakes-ability-be-used-against-cornerstone-mask-ogerpon-ex-112-167-scarlet-violet);
  no official ruling names these Abilities. Not changed: the coin-flip Abilities (Smooth Coat) and Twin Shotels.
- **Twin Shotels**: the same flag for both targets. On a Benched target it skips the lasting reductions; damage
  prevention that applies to Benched Pokémon (Tera rule, Abilities, Stadiums) is still checked. Simplification: Tools
  that reduce damage are also skipped for the Benched target.
- **Discard a Stadium in play** (Blazing Destruction, Gaia Crush, Trimming Mower): the Stadium goes to the pile of the
  player who played it, whoever uses the attack. Nothing happens with no Stadium in play.
- **"Before doing damage, discard all Pokémon Tools"** (Gnaw Through, Scrape Off): stopped by effect prevention
  (Mist Energy), like N's Joltik.
- **Cleaning Up**: "up to 2", so the player may take 0, 1 or 2, from any of the opponent's Pokémon (Active or Benched).
  Effect prevention is not checked for Benched Pokémon.
- **Aroma Shot**: recovers after the damage, including Poison counters beyond 1.
- **Metronome, Foul Play, Gemstone Mimicry**: the options are the Defending Pokémon's attacks, except one with the
  copying attack's own name (it would only ask again). Gemstone Mimicry does nothing unless the Defending Pokémon is Tera.

## Batch R: triggers (on play, on evolve, Knocked Out, damaged)

- **Where they live:** the on-play ones are `onPlayAbilities` in `cards/triggerAbilities.ts`. The Knock Out and
  damage ones are rules, in `koAbilities.ts` (called from `resolveKnockOut` / `resolveBenchKnockOuts`), `damage.ts`
  (Resolute Heart) and `onActivePokemonDamaged` (Heatran, Scolipede).
- **Fewer Prize cards** (Shadowy Concealment, Oh No You Don't, Fragile Husk) are added to `knockOutPrizes`, so the bot's
  estimates see them. "An ex attacked" means the Attacking Pokémon has the `ex` tag (Mega ex too). Shadowy
  Concealment is applied once however many Mega Gengar ex are in play. Fragile Husk takes all the Prize cards away.
- **Resolute Heart:** works in `putAttackDamage` like Survival Brace: the Pokémon had no damage counters and the attack's
  damage would Knock it Out. Damage that isn't from an attack (counters put on it) doesn't trigger it.
- **Tenacious Body:** the same coin flip as Durable Body (heads: not Knocked Out, 10 HP left).
- **Greedy Eater:** 1 more Prize card when the damage of the Active Hydreigon ex's attack Knocks Out a Basic Pokémon (Active
  or Benched).
- **Wonder Kiss:** only when the opponent's _Active_ Pokémon is Knocked Out, whatever the cause; one coin flip however
  many Togekiss are in play.
- **Fainting Spell:** after Gengar ex is Knocked Out by attack damage (Active or Benched), heads Knocks Out the opponent's
  Attacking Pokémon, also when it switched itself out. Gengar's owner takes the Prize cards for it. A Knock Out by an effect, so Durable Body
  and the like don't save it.
- **"Knocked Out by damage from an attack"** (all cards that say it: Fainting Spell, Infinite Shadow, Final Chain,
  Exploding Needles, Durable Body, Amulet of Hope, Heavy Baton, Lillie's Pearl, Legacy Energy, Retaliate, ...): only when
  the attack's damage takes the last HP (`PokemonInPlay.fatalDamage`). Damage counters an attack places (Powerful Hand,
  Phantom Dive's on the Bench) are not damage, also when the same attack did damage first. (Card text; owner's report,
  2026-12-22.) "Knocked Out during your opponent's last turn" without "by damage" (Flip the Script, Unfair Stamp, Hassel)
  still counts them.
- **Knocked Out in Pokémon Checkup** (Poison, Burn, Freezing Shroud, Sand Stream): the Checkup is between turns (rulebook
  p.15), so it is in neither player's turn and never counts as "Knocked Out during your opponent's last turn" (Flip the
  Script, Unfair Stamp, Hassel, Rust Syndicate Grunt, Team Rocket's Archer). Benched Pokémon that fall there are Knocked
  Out in the Checkup too, before the next player draws. (Owner decision, 2026-12-22. The Rules
  Compendium says the same of Teammates, worded alike: Poison damage is between turns. Read in a web search's summary, not
  on the page itself.)
- **Incandescent Body, Poison Point:** the Attacking Pokémon is made Burned / Poisoned if it is still the Active Pokémon,
  even when the Ability's Pokémon was Knocked Out. An Ability's effect, so Emperor's Stance and Mist Energy don't stop it.
- **Inviting Wink:** the player may take 0 or more of the Basic Pokémon in the revealed hand, up to the opponent's free Bench
  spaces. **Haphazard Hammer:** the player picks the Energy; heads only. **Sudden Shearing:** nothing if their deck is empty.

## Batch S: Abilities that search, draw or look at the deck

- **Where:** activated ones are `abilities` and "when you play / evolve" ones `onPlayAbilities` in
  `cards/drawSearchAbilities.ts`. Final Chain (Pecharunt) is a Knock Out trigger (`KoTrigger` `finalChain`, queued in
  `queueKoTriggers` like Amulet of Hope): the search happens once the attack has resolved, and the turn goes on after.
- **New mechanism:** `PendingSearch.benchAny` / `deckSearch(..., { benchAny: true })`: a search to the Bench that takes
  any Pokémon, not only a Basic (Ninjask puts a Shedinja, a Stage 1, onto the Bench).
- **"Draw cards until you have N"** draws nothing when the hand already has N or more; the Ability is still used (and
  its cost paid). Costs (Delphox's Fire Energy from the hand, Kilowattrel's Lightning Energy from itself, Porygon-Z's 2
  cards) are paid on use; Delphox and Kilowattrel take the first matching Basic Energy (all are alike).
- **Alluring Light, Alluring Wings:** each player draws, the opponent too. The bot leaves them alone (`BOT_HOLDS_ABILITIES`)
  since they help the opponent as much.
- **Shadowy Envoy** needs Janine's Secret Art to have been played from the hand this turn (`turnFlags.supporterName`).
- **Deep Sea Draw:** the card put on the bottom is the player's choice and may be none; the bot never puts one back.
- **Snack Seek:** the top card is named in the prompt (only its owner sees it); the bot discards it when it is an Energy card.
- **Gentle Fin** needs room on the Bench and a Basic Pokémon with 70 HP or less in the discard pile, and the Active Spot.
- **Nighttime Maneuvers:** the deck is shuffled, then the chosen card goes on top (the search's `top` destination).
- **Grand Wing:** the opponent's hand is shuffled (with the game's seeded generator), then put on the bottom of their
  deck, so cards that look at the bottom of the deck see a random order. They draw 4 only if they had cards.
  **Distorted Future:** shuffle the hand into the deck, then draw 3 (also with an empty hand).
- **Jewel Seeker, Boom Boom Groove, Call a Buddy, Alluring Wings, Gentle Fin, Distorted Future, Nighttime Maneuvers and
  Mammoth Hauler:** "once during your turn" conditions (Active Spot, Tera Pokémon in play, Festival Lead on the Active
  Pokémon, an empty hand) are checked when the Ability is used and shown as the reason it can't be.

## Batch T: Abilities that attach Energy

- **Where:** `cards/energyAbilities.ts` (activated, on-play and move Abilities, the Palafin swap hook, the Toxtricity
  choice). The passive ones are rules: Needly Armor and Pummeling Payback in `onActivePokemonDamaged`, Gnawing Curse and
  Auto Heal in `onEnergyAttachedFromHand` (all `effects.ts`), Infinite Shadow and Diver's Catch in `queueKoTriggers`
  (`actions.ts`), Mentally Calm as `handReturnBlocked` (`passives.ts`).
- **Energy from the hand or discard pile** is held in a `PendingAttach` (taken out of its zone, the rest go back when the
  player stops) and placed one card at a time. Basic Energy of one type are alike, so at most as many cards of a name as can
  be attached are held (`perName`). Pyro Dance holds one [R] and one [F], which is exactly "a [R], a [F] or 1 of each".
- **"As often as you like during your turn"** has no once-per-turn limit (`AS_OFTEN` in `abilities.ts`); what the Ability
  needs (an Energy card of the type in the hand) is its only limit.
- **"When this Pokémon moves from the Active Spot to the Bench / from the Bench to the Active Spot"** (Clawitzer,
  Palafin, Yanmega ex): `offerMoveAbilities` compares the board before and after each action during its owner's turn
  and asks yes / no (`trigger: 'toBench' | 'toActive'`). Each Pokémon gets one per turn. **Simplification:** if one swap
  triggers two of them (a Clawitzer retreating for a Yanmega ex) only the first is offered.
- **Attached from the hand:** Magearna's Auto Heal and Gengar ex's Gnawing Curse react to every Energy card attached from
  the hand, including by Hydrapple ex, Teal Mask Ogerpon ex and the new Abilities, not only the manual attachment. Auto
  Heal is checked on the player's Active Pokémon (it must be Active); several Gengar ex each put 2 counters.
- **Needly Armor, Pummeling Payback:** counters, not damage, on the Attacking Pokémon, even if the holder was Knocked
  Out (like Spiky Energy). **Simplification:** only when the holder was the Defending Pokémon (Orthworm ex on the Bench
  does nothing: bench hits don't call `onActivePokemonDamaged`). The Energy counted is Energy provided (`energyOn`).
- **Diver's Catch:** "you may" is always taken (the Energy in hand is never worse than in the discard pile for the bot's
  decks); a Huntail anywhere in play is enough, and a [W] Pokémon's own Huntail works as it is Knocked Out.
- **Infinite Shadow:** the Gengar card (not the Pokémon it evolved from) goes to the hand; its other cards are discarded.
- **Mentally Calm (Milotic):** the opponent's Pokémon in play and their attached cards can't be put into their hand:
  scooping up, Energy to the hand (Dustox, Wally's Compassion, Zarude, Greninja, ...), devolving to the hand, and the
  two Knock Out Abilities above. Effects that move cards from the hand's other zones are not affected.
- **Magneton, Overvolt Discharge:** the Knock Out happens even if no Energy is attached; it is marked at once and
  carried out when the attaching is done (it isn't Knocked Out by an attack, so no Lillie's Pearl or Amulet of Hope). The
  bot never uses it (`BOT_HOLDS_ABILITIES`): it gives the opponent a Prize card.
- **Toxtricity, Sinister Surge:** in the card's order: the deck is searched first (the player sees it and may find
  nothing), then the Benched [D] Pokémon is picked and gets the 2 damage counters. With no Energy taken none are placed.
  The counters are an Ability's, not an attack's.
- **Janine's Secret Art:** the Pokémon are chosen first, then one search finds an Energy for each of them, in the order
  they were chosen. The Active Pokémon is Poisoned only if it got one. (Card text.) It can be played with no Basic [D]
  Energy left in the deck (see "The deck is private" below).
- **The deck is private** (owner decision, 2026-12-22): a card, Ability, attack or Stadium that searches a deck is never
  refused, narrowed or skipped because of what the deck holds; only an empty deck stops it. Grand Tree offers every Basic
  that may evolve this turn. Overflowing Wishes and Evo-Powder always open the first search; after it, a search for
  another Benched Pokémon with nothing to find is left out, since the player has just seen the deck.
- **Steven's Metagross ex, X-Boot:** a search for up to 2 different types, placed on any [P] or [M] Pokémon in any way
  (`PendingSearch.attachTypes`). **Marnie's Grimmsnarl ex, Punk Up:** `attachPrefix` limits it to Marnie's Pokémon.
- **Farfetch'd, Impromptu Carrier:** the Tool found goes on Farfetch'd (`attachTool`); it was just played, so it has no Tool
  yet.
- **Palafin, Zero to Hero:** the search hands the Palafin ex to the hook `zeroToHero`, which puts it on the Pokémon in
  place of the Palafin (the Pokémon in play keeps everything) and shuffles the old card into the deck. Palafin ex's own
  rule, that it can only be put into play this way (Hero's Spirit), is in Batch X.
- **Grumpig, Kommo-o:** the cards looked at that are not attached are shuffled back into the deck; Kommo-o's go on [N]
  Pokémon only.

## Batch U: Abilities that place damage counters, heal and switch

- **Where:** activated and on-evolve ones in `cards/counterAbilities.ts`. The rest are rules: Pokémon Checkup Abilities in
  `checkup.ts` (called from `pokemonCheckup`), damage reactions in `onActivePokemonDamaged`, Exploding Needles in
  `koAbilities.ts`, Darkest Impulse in the `Evolve` action, Life-Locked (a `healDamage` blocker registered from
  `passives.ts`, so every heal meets it) and Watchful Eye (`countersLocked`).
- **Counters, not damage:** every counter placed here goes through `placeDamageCounters` with no attacker: no Weakness,
  Resistance or damage prevention, and only what stops an Ability's effects on the Pokémon applies.
- **Cursed Blast (Dusclops, Dusknoir):** the user is marked Knocked Out when the Ability is used and goes when the target
  is chosen (the opponent takes its Prize card; no attack, so no Lillie's Pearl). The bot never uses it
  (`BOT_HOLDS_ABILITIES`), nor Evidence Gathering, Sky Transport or Torrential Whirlpool (no plan for them yet).
- **Mortal Shuriken:** the Energy is discarded when it is used (the cost), the target is chosen after. Active Spot only.
- **Biting Spree:** 2 different Pokémon (all of them if the opponent has fewer), 2 counters on each.
- **Torrential Whirlpool:** the opponent chooses their new Active Pokémon only if your own switch happened.
- **Evidence Gathering:** the card goes on top of the deck and the old top card into the hand.
- **Wafting Heal:** offered only when the Active Pokémon is a damaged [G] one; with Life-Locked nothing heals, so
  nothing is discarded. The bot always says no (it keeps its Energy).
- **Needly Armor style reactions** (Counterattack Quills, Automated Combat, Counterattacking Crest) work only while the
  holder is the Defending Pokémon, even if it is Knocked Out. **Exploding Needles** needs the Active Maractus to be Knocked
  Out by damage. **Spiteful Swirl** works from anywhere in play, once for each Spiritomb, when the Active [D] Pokémon
  is damaged.
- **Pokémon Checkup:** Magma Surge (+3, each Magmortar, anywhere) and Toxic Subjugation (+5, Active Pecharunt) are added
  as the Burn / Poison damage is dealt. Freezing Shroud (1 counter on each Pokémon that has an Ability, except Froslass)
  and Sand Stream (2 on each of the opponent's Basic Pokémon) come after the conditions and before the Knock Outs.
  The texts don't say they don't stack, so each Froslass / Magmortar counts. "Has an Ability" is the printed Ability, even
  if it is switched off.
- **Darkest Impulse:** counted when a Pokémon is played from the hand to evolve, with Rare Candy or Spiteful Evolution too
  (owner decision, 2026-12-23). An evolution out of the deck is not counted.
- **Life-Locked:** only the Pokémon in the Active Spot at that moment; a Pokémon that moves to the Bench can be healed.
- **Watchful Eye:** stops every move of damage counters (Adrena-Brain, Strange Hacking and the other attacks that move
  counters). Counters placed, healed or dealt are unaffected.

## Batch V: Abilities that prevent damage and effects, or take less damage

- **Where:** all rules in `passives.ts`: `abilityDamagePrevention` (read by `damagePreventedReason` and by the Active
  Pokémon's damage in `damage.ts`), `abilityEffectPrevention` (read by `attackEffectsPreventedReason`), `abilityReduction`
  (added to `armorReduction`, so the Bench and chosen-target hits get it too), `countersPreventedReason` (Luminous Wing),
  `sailShielded` (Snow Camouflage), `inflictStatus` (Insomnia), `dealAttackDamage` (the coin flips) and
  `attackDamageDetail` (Azure Seas). There is no module in `cards/`: nothing here is chosen by a player.
- **Prevent damage:** Crustle, Sylveon (ex attackers), Farigiraf ex (Basic ex), Cornerstone Mask Ogerpon ex (attackers with
  an Ability: the printed one, even if switched off), Bastiodon (on the Bench: attackers with 2 or less Energy, counted as
  Energy provided, for all its player's Pokémon). **Prevent damage and effects:** Carracosta (attackers with a Special Energy
  card attached), Milotic ex (Tera attackers), Misty's Magikarp and Poltchageist (on the Bench, itself), Rabsca (every
  Benched Pokémon of its player, while Rabsca is in play anywhere).
- **Prevent effects only:** Skeledirge (itself), Team Rocket's Articuno (its player's Basic Team Rocket's Pokémon).
  Existing effects are not removed.
- **Luminous Wing (Mega Clefable ex):** the same code as the Abilities half of Hide 'n' Sneak (2026-12-23, see "Card
  interactions").
- **Snow Camouflage (Cetitan ex):** an Item or Supporter's effects on it are prevented where the Protective Sail check
  already is: placing damage counters and switching. **Simplification:** other Trainer effects on it (devolving, Energy
  discards by an Item) are not.
- **Less damage (after Weakness and Resistance):** Kakuna 20, Mega Diancie ex 30, Aurorus 50 (its player's Pokémon with
  [W] Energy attached, not stacking), Bouffalant 60 (its player's Basic [C] Pokémon, needs 2 Bouffalant in play, "at least
  1 other"; not stacking), Steven's Carbink 30 (Steven's Pokémon, while it is on the Bench; not stacking). They add to
  each other and to Protective Armor, Full Metal Lab and Granite Cave.
- **Smooth Coat (Cinccino ex), Adrena-Pheromone (Fezandipiti, with [D] Energy attached):** the coin is flipped when damage
  is put on the Pokémon (`dealAttackDamage`), so a Berry or Survival Brace is used only if it isn't prevented. The bot's
  damage estimates don't count the flip.
- **Insomnia (Hoothoot):** no Asleep, from any source; the other conditions are unaffected.
- **Azure Seas (Walking Wake ex):** its attacks ignore effects on the Defending Pokémon like "ignores the Defending
  Pokémon's effects" attacks do: lasting effects, and Abilities that prevent the damage (see Batch Q) or, since 2026-12-23, reduce it.

## Batch W: passive modifier Abilities

- **Bonuses stack by Pokémon:** each Pokémon with a damage-boosting passive Ability adds its bonus (two Serperior ex give +40),
  unless the card says it doesn't stack (Vibrant Dance, Extra Helpings). Source: the compendium's rule for same-named effects.
- **Illumise (Supereffective Pheromones):** applies to both Active Pokémon, whichever player has Illumise and Volbeat in play.
- **Locks follow the Active Spot:** Oceanic Curse, Daunting Gaze and Potent Glare stop when the Pokémon leaves the Active Spot or
  its Abilities are switched off. They stop playing the card from the hand, not effects that put a Pokémon or Tool into play.
- **Spiteful Evolution:** the evolution follows the usual rules (not the first turn, not a Pokémon played this turn).

## Batch X: leftover Abilities

- **Midnight Fluttering:** only the opponent's Active Pokémon loses its Abilities, and not Midnight Fluttering itself, so two
  Flutter Mane keep theirs.
- **Sticky Bind:** works only while Gastrodon is on a Bench (either player's); an Active Stage 2 Pokémon keeps its Abilities.
- **Boosted Evolution, Fighting Roar:** the Pokémon may evolve on the first turn and the turn it was played; it still can't
  evolve twice in one turn if it is a different card each time (the evolved card has its own Abilities).
- **Swirling Prose:** only for a Pokémon that moves to the Bench during its owner's turn (their retreat or their own switch).
- **Hero's Spirit:** Palafin ex can't be played from the hand, even during setup.


## Special Energy outside play

- **Eelektrik (Dynamotor):** a Special Energy provides its type only while attached, so Voltaic Lightning Energy in the
  discard pile is not a "[L] Energy card" and only Basic [L] Energy can be attached. Source: owner decision (2026-12-07).

## "From your hand to evolve" Abilities

- An evolution out of the deck (Grand Tree, Salvatore) offers no such Ability (Heave-Ho Catcher, Psychic Draw);
  Rare Candy plays the card from the hand, so it does. Source: the Abilities' card text.

## Unreleased Japanese cards (M7 Aura Seeker)

- Vibrava M7 63, Trembling Wings ("if you have this card in your hand, you may use this Ability once during your turn; discard this card, then look at the top card of your deck and put it back"): each copy in hand is its own use, so several Vibrava can be discarded in one turn. The top card is shown to the player in the search panel, with nothing to take (since 2026-12-22). Owner decision 2026-12-11; text from limitlesstcg.com/cards/jp/M7/63.

## Best of 3: who goes first

- In a best-of-3 match the first game starts with a coin flip; in each later game the loser of the previous game
  chooses whether to go first or second (no coin flip). Source: Play! Pokémon Tournament Rules Handbook (matches of
  several games), owner request 2026-12-16. A tiebreaker game after a tie still flips a coin.

## Swiss events

- Rounds and top cut by size (8: 3 rounds, no cut; 16: 5 and top 4; 32: 5 and top 8), 3 points for a win, no rematch in the Swiss
  rounds, and tiebreakers in this order: opponents' win percentage (each counted as at least 25%), their opponents' win percentage,
  head to head. The top cut is always best of 3; Swiss rounds may be single games. Source: Play! Pokémon Tournament Rules Handbook
  (https://play.pokemon.com/en-us/resources/documents/play-pokemon-tournament-rules-handbook, read 2026-12-24).
- No match ends in a tie: a tied game is followed by a tiebreaker game, and there is no shared round clock.
- The player's clock works like Pokémon TCG Live's (it runs only during their own decisions; zero loses): 20 minutes for a single
  game, 25 minutes for a whole best of 3. At zero the match is lost, whatever its score. Owner decision, 2026-12-24.
- Giving up an unfinished Swiss game is a loss; there is no second try as in the 8-deck knockout. Owner decision, 2026-12-24.

## Card interactions (scan of 2026-12-23)

Found by a scan of all cards against each other; the owner approved every fix and suggested reading below on 2026-12-23.
Tests: `src/engine/interactions.test.ts`.

- **Shadowy Concealment (Mega Gengar ex)** counts for Mega Gengar ex itself, also when it is the only one. Source: TPCi Rules
  Team, 2025-11-13, [compendium](https://compendium.pokegym.net/category/4-abilities/shadowy-concealment/).
- **Hide 'n' Sneak (Banette, Shuppet, Sinistcha, Poltchageist)** prevents the effects of the opponent's attacks and Abilities on
  that Pokémon, and works against Midnight Fluttering whatever the order. Source: TPCi Rules Team, 2026-07-16,
  [compendium](https://compendium.pokegym.net/ruling/2426/). Luminous Wing has the same wording for Abilities, so it is
  treated alike (our reading). Covered: damage counters, Special Conditions, being switched, Energy taken off, devolving,
  a higher Retreat Cost, Life-Locked, Fainting Spell. Counters from Tools, Energy cards and Items are not Abilities' and
  still land. **Simplification:** a higher attack cost (Primal Root) and less attack damage (Intimidating Jaw) still apply.
- **Battle Cage and moved counters:** counters an attack moves onto the opponent's Bench (Extended Damagriiigus, Strange
  Hacking) leave the Pokémon they were on and are lost, as for Adrena-Brain. Source: TPCi Rules Team, 2025-11-13, on
  Adrena-Brain, [compendium](https://compendium.pokegym.net/ruling/2257/); applying it to attacks is an owner decision
  (it replaces the one of 2026-12-04).
- **Battle Cage and other counters:** those from a Tool, an Energy card or an Item (Spiky Energy, Deluxe Bomb, Punk Helmet,
  Team Rocket's Venture Bomb) land on the Bench: the card names only attacks and Abilities. Owner decision, 2026-12-23.
- **An attack's damage to its own player's Bench** is reduced only by cards that don't say "from your opponent's Pokémon":
  Exoskeleton, Diamond Coat and lasting effects. Full Metal Lab, Granite Cave, Protective Armor, Tundra Wall, Curly Wall,
  Stone Palace, Berries, Sacred Charm, Custom Vest, Thick Scale and Survival Brace don't help. Owner decision (it replaces
  the one of 2026-12-04), from the card texts.
- **Rare Candy** plays the Stage 2 from the hand: Evolution Jammer and Potent Glare stop it. Owner decision; no official
  ruling was found.
- **Initialization (Iron Thorns ex)** stops while Midnight Fluttering switches it off. Owner decision; no official ruling found.
- **Boom Boom Groove (Thwackey)** needs a Festival Lead that works, not just a printed one. Owner decision.
- **"Isn't affected by any effects on your opponent's Active Pokémon"** also ignores Abilities that reduce the damage
  (Diamond Coat, Exoskeleton, Tundra Wall, Curly Wall, Stone Palace, Protective Armor). Owner decision. Tools that
  reduce it (Berries, Sacred Charm, Custom Vest, Thick Scale) are ignored too, and a Berry isn't used up. Source: TPCi Rules Team,
  2022-09-29, on Shred into the Tool Big Parasol, [compendium](https://compendium.pokegym.net/category/3-attacks/shred/),
  which the owner chose to follow. (Big Parasol prevents effects of attacks and doesn't reduce damage; the ruling names no
  Tool that does. It says a Tool's effect on the Defending Pokémon is ignored.) Stadiums still count. Survival Brace still works: it changes the Knock Out, not the
  damage (our reading; the ruling doesn't cover it).
- **Energy counts:** "Psychic" (Alakazam, Beheeyem, Rabsca) and Magnetic Burst count the Energy provided, like Batch L.
- **Energy of every type** (Prism Energy on a Basic Pokémon, Legacy, Neo Upper on a Stage 2) counts for Adrena-Power, Metal
  Bridge and Scale Up.
- **The Attacking Pokémon** is the one that used the attack, also after it switched itself out (Exploding Needles, Fainting
  Spell, Fragile Husk, Shadowy Concealment, Greedy Eater).
- **Knock Out Abilities** are judged as the Pokémon leaves play: one that is switched off then stays off.
- **Risky Ruins** also counts Basic Pokémon put onto the Bench from the discard pile.
- **Energy attached from the hand by an effect** sets off Gnawing Curse and Auto Heal (Golden Flame, Tropical Frenzy, Lucky
  Attachment, Crescendo Wave, Leaflet Blessings).
- **Attacks borrowed** with Memory Helix keep their "you can't use this attack" conditions.
- **Cleaning Up and Slight Shift** don't touch a Pokémon that is protected from the attack's effects.
- **Assassin's Return into Mentally Calm:** Crobat ex stays in play with its cards (our reading of the card text).

## Journey Mode: Scarlet & Violet (SVI)

Our readings of the card texts, unless a source is named. No official ruling was looked up for these.

- **Mischievous Lock (Klefki)** against **Midnight Fluttering**: Mischievous Lock wins. A simplification, for two Abilities that
  would each switch the other off.
- **Psychic Embrace (Gardevoir ex)** can't be used on a Pokémon that the 2 damage counters would Knock Out, as the card says: one
  with 20 HP left can't take the Energy.
- **Poison Sacs** and **Dizzying Valley** keep a Special Condition when the Pokémon evolves or devolves. The others go away as usual.
- **Exp. Share**: each holder on the Bench may move one Basic Energy from the same Knocked Out Pokémon.
- **Expert Nurturer** evolves the same Pokémon as Salvatore can.
- **Katy** ends the turn, also when it is the last thing in the hand.

## ASC format cards

Our readings of the card texts. No official ruling was looked up for these.

- **Technical Machine: Evolution** evolves Pokémon that were just put into play, and works on a player's first turn: the card names no
  limit, and the attack does the evolving.
- **Technical Machines** are discarded at the end of the turn of the player they are attached for, used or not. While Jamming Tower
  switches Tools off, they stay.
- **Professor Turo's Scenario** returns the Pokémon with the cards it evolved from to the hand, and discards everything attached.
- **Luminous Energy** provides Colorless only while any other Special Energy is attached, a second Luminous Energy included.
- **Bravery Charm** stops counting when the Basic Pokémon evolves.
