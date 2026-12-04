# Card effects: status of the opponent decks

Effects live in `src/engine/effects.ts` (Trainers and attacks, keyed by card name / `card|attack`) and
`src/engine/abilities.ts` (activated Abilities). Searches use the deck search framework
(`src/engine/search.ts`, `src/views/DeckSearchPopup.tsx`). Tests: `src/engine/effects.test.ts`.

How to add an effect with what exists: `docs/effects-cookbook.md`.

Legend: ✅ done · ⛔ blocked by a feature that isn't built (named below) · ❓ rule or intent unclear.

## Missing features that block cards

| #   | Feature                                                                                                                                                                                                                                                                              | Blocks              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| A   | **Choose-a-target / choose-a-card prompt** (a Pokémon in play, a hand card, an attached Energy). **Built** (`engine/choice.ts`): Ultra Ball, Boss's Orders, Switch, Energy Switch, Rare Candy, Golden Flame, Sonic Ripper, Cruel Arrow, Crispin, Metal Maker and Ruler's Roar use it | none left           |
| B   | **Search with alternative limits** ("up to 2 Basic Pokémon or 1 Evolution Pokémon"). **Built**: `PendingSearch.modes`; Brock's Scouting uses it                                                                                                                                      | none left           |
| C   | **Search of other zones.** The discard pile is built as a _choice_ (opens the pile, click cards; Energy Recycler uses it). Searching other zones (Lost Zone, Prizes) is not                                                                                                          | none in these decks |
| D   | **On-play triggers and Abilities used from hand.** Built: `UseAbilityFromHand` (Excited Dive) and the yes / no prompt for on-play Abilities (`pendingConfirm`: Last-Ditch Catch, Ruler's Roar)                                                                                       | none left           |
| E   | **Effects that last until a later turn** ("during your opponent's next turn ...", "can't attack next turn"). **Built** (`engine/lasting.ts`)                                                                                                                                         | none left           |
| F   | **Passive modifiers** (HP, retreat cost, damage and effect prevention). **Built** (`engine/passives.ts`)                                                                                                                                                                             | none left           |
| G   | **Pokémon Tool effects.** **Built** (`engine/tools.ts`): Hero's Cape, Air Balloon, Lillie's Pearl, Handheld Fan, Lucky Helmet; Jamming Tower switches them off                                                                                                                       | none left           |
| H   | **Activated Stadium effects.** **Built** (`UseStadium`, `STADIUM_EFFECTS` in `abilities.ts`); Community Center uses it                                                                                                                                                               | none left           |
| I   | **The opponent chooses (their new Active) in the middle of an attack.** **Built**: a choice can belong to either player (`PendingChoice.player`), and the turn passes only after it is answered                                                                                      | none left           |
| J   | **Optional attack add-on (yes / no prompt).** **Built**: `AttackEffect.addon`; Metallic Hammer uses it                                                                                                                                                                               | none left           |

## Mega Excadrill

| Card                                                | Status                                                                            |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| Team Rocket's Petrel, Team Rocket's Transceiver     | ✅                                                                                |
| Buddy-Buddy Poffin, Precious Trolley                | ✅                                                                                |
| Jumbo Ice Cream                                     | ✅ (❓ playable only with an Active Pokémon holding 3+ Energy)                    |
| Jamming Tower / Gravity Mountain / Community Center | Gravity Mountain ✅, Community Center ✅; Jamming Tower ✅                        |
| Brock's Scouting                                    | ✅                                                                                |
| Energy Recycler                                     | ✅                                                                                |
| Rare Candy                                          | ✅                                                                                |
| Beldum: Iron Tackle                                 | ✅                                                                                |
| Metang: Metal Maker                                 | ✅                                                                                |
| Metagross: Bounce Back / Metallic Hammer            | ✅ / ✅                                                                           |
| Drilbur: Call for Family                            | ✅                                                                                |
| Mega Excadrill ex: Undermine, Maximum Drilling      | ✅                                                                                |
| Genesect ex: Metallic Signal                        | ✅ · Protect Charge ✅                                                            |
| Piplup: Call for Support                            | ✅                                                                                |
| Empoleon ex: Emperor's Stance                       | ✅ (nothing hits it with an effect yet; the check is in place) · Iron Feathers ✅ |
| Shaymin: Flower Curtain                             | ✅                                                                                |
| Fezandipiti ex: Flip the Script                     | ✅ (was already done) · Cruel Arrow ✅                                            |
| Mega Skarmory ex: Sonic Ripper                      | ✅                                                                                |

## Mega Rayquaza

| Card                                                          | Status                             |
| ------------------------------------------------------------- | ---------------------------------- |
| Cyrano, Adventure Lantern                                     | ✅                                 |
| Lillie's Determination, Judge, Unfair Stamp, Special Red Card | ✅                                 |
| Legendary Pyroduct                                            | ✅                                 |
| Boss's Orders, Switch, Energy Switch, Ultra Ball              | ✅                                 |
| Crispin                                                       | ✅                                 |
| Mega Kangaskhan ex: Run Errand                                | ✅ (already) · Rapid-Fire Combo ✅ |
| Talonflame ex: Talon Hunt                                     | ✅ · Excited Dive ✅               |
| Ethan's Ho-Oh ex: Shining Feathers                            | ✅ · Golden Flame ✅               |
| Meowth ex: Tuck Tail                                          | ✅ · Last-Ditch Catch ✅           |
| Latias ex: Skyliner                                           | ✅ · Eon Blade ✅                  |
| Mega Rayquaza ex: Storm Emerald                               | ✅ · Ruler's Roar ✅               |

## Alakazam Dudunsparce

| Card                                                            | Status                                                                                                |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Boss's Orders, Rare Candy, Buddy-Buddy Poffin, Special Red Card | ✅ (already)                                                                                          |
| Lillie's Pearl, Handheld Fan                                    | ✅ (Tool effects)                                                                                     |
| Fezandipiti ex, Shaymin: Flower Curtain                         | ✅ (already)                                                                                          |
| Poké Pad, Dawn, Hilda                                           | ✅ (new `noRuleBox` search filter; Dawn / Hilda are chained searches)                                 |
| Night Stretcher, Sacred Ash, Wondrous Patch                     | ✅ (discard-pile choices)                                                                             |
| Abra (MEG): Teleportation Attack, Dunsparce: Trading Places     | ✅ (switch own Active); Ram, Beam, Smash Kick, Land Crush, etc. are plain damage                      |
| Kadabra / Alakazam: Psychic Draw                                | ✅ **K** evolve trigger (`trigger: 'evolve'` on-play Ability; also fires after Rare Candy)            |
| Alakazam: Powerful Hand                                         | ✅ **L** `placeDamageCounters` (effect of the attack: Emperor's Stance stops it; no Weakness)         |
| Battle Cage                                                     | ✅ **L** `countersPreventedReason` (no counters on Benched Pokémon from the opponent's effects)       |
| Dudunsparce: Run Away Draw, Abra (TWM): Teleporter              | ✅ shuffle itself and its cards into the deck (the owner promotes if it was Active)                   |
| Elgyem: Slight Shift                                            | ✅ two chained choices; effect prevention protects Pokémon                                            |
| Lillie's Clefairy ex: Fairy Zone, Full Moon Rondo               | ✅ `weaknessOf` (passives.ts) · +20 per Benched Pokémon                                               |
| Genesect: ACE Nullifier                                         | ✅ `aceSpecLocked`: blocks playing and attaching ACE SPEC cards                                       |
| Nighttime Mine                                                  | ✅ `attackCostOf` (passives.ts), used by the attack check, the bot and the popup                      |
| Telepathic Psychic, Enriching, Mist Energy                      | ✅ **M** `ENERGY_ATTACH_EFFECTS` (on attach from hand); Mist Energy in `attackEffectsPreventedReason` |

New features: **K** evolve trigger (built), **L** damage counters (built), **M** Special Energy effects (all built).
Every card in this deck is now implemented.

## Mega Lopunny

Scanned 2026-12-03 against the new list. Every other card was already built (shared with Alakazam Dudunsparce and others).

| Card                                | Status                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Mega Froslass ex: Resentful Refrain | ✅ 50× the cards in the opponent's hand (`damage`)                                          |
| Mega Froslass ex: Absolute Snow     | ✅ 150, then Asleep (`inflictStatus`)                                                       |
| Bubbly Water Energy                 | ✅ `conditionShield` (status.ts), shared with Festival Grounds; only on a [W] Pokémon       |
| Psyduck ASC 39                      | ⚠️ not in the card data: the MEP Psyduck (Damp) stands in until the ASC printing is fetched |

## Dragapult

| Card                                                      | Status                                                                                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dreepy, Drakloak (attack), Dragapult ex: Jet Headbutt     | ✅ plain damage                                                                                                                                                                                                      |
| Drakloak: Recon Directive                                 | ✅ top-2 search, 1 to hand, the other to the bottom                                                                                                                                                                  |
| Dragapult ex: Phantom Dive                                | ✅ 6 counters placed one at a time (`placeCounter`); Battle Cage and effect prevention respected                                                                                                                     |
| Munkidori: Adrena-Brain, Mind Bend                        | ✅ pick your damaged Pokémon, then click opposing Pokémon: each click moves 10 (max 30, Done stops early; Battle Cage stops it landing on the Bench but the damage is still healed) · Confuses the Defending Pokémon |
| Budew: Itchy Pollen                                       | ✅ `itemLockTurn`: no Items next turn                                                                                                                                                                                |
| Dunsparce (TEF): Dig                                      | ✅ new lasting effect `preventAll` (damage and effects)                                                                                                                                                              |
| Dudunsparce ex: Tenacious Tail, Destructive Drill         | ✅ 60 per opposing ex · `ignoreDefenderEffects` (Weakness still applies)                                                                                                                                             |
| Crushing Hammer, Rosa's Encouragement                     | ✅                                                                                                                                                                                                                   |
| Risky Ruins                                               | ✅ `onPutOnBench` (passives.ts), called for every way a Pokémon reaches the Bench in the main phase                                                                                                                  |
| Everything else (Crispin, Poké Pad, Night Stretcher, ...) | ✅ already built                                                                                                                                                                                                     |

## Ethan's Typhlosion

| Card                                                  | Status                                                                                                                        |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Ethan's Cyndaquil: Ember                              | ✅ 30, then its player picks an Energy on it to discard (`discardOwnEnergy`; asked only when there is a choice)               |
| Ethan's Quilava: Bonded by the Journey                | ✅ deck search for 1 Ethan's Adventure (once per turn for each Quilava); Combustion is plain damage                           |
| Ethan's Typhlosion: Buddy Blast, Steam Artillery      | ✅ 40 + 60 for each Ethan's Adventure in your discard pile · plain damage                                                     |
| Ethan's Pichu: Zapping Draw                           | ✅ 30, draw a card                                                                                                            |
| Victini: Victory Cheer                                | ✅ `damageBonus` (passives.ts): +10 to your Evolution [R] Pokémon's attacks on the opposing Active, from each working Victini |
| Ethan's Adventure                                     | ✅ up to 3 of Ethan's Pokémon and Basic Fire Energy, any mix (`anyOf` filter)                                                 |
| Redeemable Ticket                                     | ✅ Prize cards shuffled onto the bottom of the deck, as many taken from the top                                               |
| Brave Bangle                                          | ✅ `damageBonus`: +30 against an Active Pokémon ex when its holder has no Rule Box; off under Jamming Tower                   |
| Dreepy, Drakloak, Shaymin, Fezandipiti ex, all others | ✅ already built                                                                                                              |

Rulings for Victory Cheer and Brave Bangle: see `docs/rules/rulings.md`. The generic bot attaches no Tools without a deck plan, so it keeps Brave Bangle in hand until this deck gets
its own AI.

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

## Excited Dive: an Ability that is a condition on a hand card

Talonflame ex's Excited Dive works from the hand: when the condition is met (a Colorless Mega Evolution Pokémon ex in
play, and room on the Bench) clicking the card in the hand, or dropping it on the Bench, plays it onto the Bench at once,
with no prompt, and the log says the Ability was used (`UseAbilityFromHand`, `HAND_ABILITIES` in `abilities.ts`). When the
condition is met the click uses the Ability, so evolving Fletchinder with that card is done by dragging it onto Fletchinder.
In play, the Ability shows "Can only be used from your hand". The bot uses it as soon as it can.

## On-play Abilities: yes / no, then the effect

When a Pokémon with an on-play Ability is put on the Bench from the hand during the main phase (not during setup, and not
when it is searched onto the Bench), the prompt bar asks "Use <Ability>?" with Yes and No (`pendingConfirm`,
`ResolveConfirm`). No does nothing and keeps the use available. Last-Ditch Catch (Meowth ex) yes opens the deck search for a
Supporter; "Take nothing" fails it, and only one Last-Ditch Ability can be used a turn. Ruler's Roar (Mega Rayquaza ex) yes
shows the top 4 cards in the Metal Maker style bar: clicking a Basic Energy attaches it to that Mega Rayquaza ex at once
(no target to choose), then the other cards are shuffled and put on the bottom of the deck, as the card says. Done takes
nothing and does the same shuffle. The bot always says yes.

## Brock's Scouting: alternative limits

The deck search takes alternatives (`modes`: up to 2 Basic Pokémon, or up to 1 Evolution Pokémon). While nothing is selected
every Pokémon of either kind is valid; selecting a Basic Pokémon greys out the Evolution Pokémon and the counter reads
`n / 2`, selecting an Evolution greys out the Basic Pokémon (`n / 1`). Clicking a selected card again unselects it and the
other kind comes back; nothing is taken until you press Take (Take nothing fails the search).

## Passive modifiers

`src/engine/passives.ts` computes modifiers from the game state when they are needed, so they stop when the card leaves
play. Gravity Mountain: Stage 2 Pokémon have -30 HP (`effectiveHp`; the popup shows e.g. "HP 100/150 (Gravity Mountain −30)").
Skyliner: your Basic Pokémon have no Retreat Cost (`retreatCostOf`, used by the retreat rules, the Retreat panel, the popup and
the bot). Flower Curtain: the opponent's attack damage to your Benched Pokémon without a Rule Box is prevented. Tera rule:
attack damage to a Tera Pokémon on the Bench is prevented (rulebook p.27). Emperor's Stance: effects of the opponent's attacks
on that Pokémon are prevented (`attackEffectsPreventedReason`; `inflictStatus` already asks it). Legendary Pyroduct turns off
the passive Abilities of Evolution Pokémon too (`abilitiesActive`). Knock Outs are checked after every action
(`settleKnockOuts`), so a Pokémon whose HP drops to its damage (a Stadium arriving) is Knocked Out at once: the opponent takes
the Prizes, a replacement Active is chosen and the turn goes on (`promotionResume: 'continue'`).

## Effects that last until a later turn

An attack effect is stored on the Pokémon (`PokemonInPlay.effects`) with the turn numbers it is in force for (`from` to
`until`; every player's turn counts). Protect Charge and Iron Feathers: 30 / 60 less damage, applied after Weakness and
Resistance, during the opponent's next turn. Eon Blade: the Pokémon can't attack during its player's next turn (the attack and
the retreat rules read it: `attackBlock`, `retreatBlock`). Fletchinder's Clutch puts "can't retreat" on the Defending Pokémon
for the opponent's next turn, and Emperor's Stance prevents it. Effects are dropped when their last turn is over (`pruneEffects`
as a turn starts) and, like Special Conditions, as soon as the Pokémon moves to the Bench or evolves (a retreat, Switch,
Boss's Orders, Rare Candy; `clearStatus`, plus the after-every-action check that Benched Pokémon keep none). Effects of Trainer cards are the exception (`keeps`): Acerola's Mischief (not in these decks, but in the card database) protects a
chosen Pokémon from the opponent's Pokémon ex for the opponent's next turn (no damage, no attack effects) and the protection
stays on that Pokémon if it moves to the Bench or evolves. The popup lists the
active effects, e.g. "Can't attack until the end of your turn (Eon Blade)", and disables the attack with the reason.

## The opponent chooses mid-turn (Bounce Back)

A choice belongs to whoever has to make it, not to whoever is attacking. Bounce Back does its 60 damage, then asks the
opponent (`PendingChoice.player` is the defender's owner) to pick their new Active from their Bench; the old Active goes to the
Bench with its conditions and attack effects cleared. The attacker's turn ends only after that answer. When the bot attacks, the
player gets the usual prompt bar and clicks a Benched Pokémon; the bot's turn loop waits and does not poll (`actingPlayer`).
When the bot is the one asked it picks the Bench Pokémon with the best attack, Energy and HP. With one Benched Pokémon the
choice is automatic, with none nothing happens, if the damage already Knocked the Defending Pokémon Out it is a normal Knock
Out replacement, and Emperor's Stance / Acerola's Mischief prevent the switch.

## Legendary Stadiums (two halves)

Legendary Pyroduct, Legendary Summit and Legendary Trench are two cards each, a left and a right half, played together as ONE
Stadium (`engine/legendary.ts`). The data does not mark the halves, so of the two printings of a name in a set the lower
collector number is the left half (DLR-94 left, DLR-95 right). To play one you need both halves in your hand; clicking or
dragging either half plays both at once (`GameState.stadium` is the left half, `stadiumPartner` the right). The pair counts as
one Stadium for the once-per-turn limit and the same-name rule, and when it is replaced both halves go to the owner's discard
pile. On the board the two halves are placed side by side (left half on the left) as one wide card, and that whole card is turned 90° counter-clockwise, so the left half ends up below and the right half above; the box around it has the turned size, so the pair stays vertically centred in the Stadium zone (checked against the gap between the two Actives). It is shown at 0.8 scale; hovering a half previews it. Deck building counts both halves together toward 4 of the
same name, with no need for equal numbers of each half. The bot plays the pair when it has both. Only Pyroduct's effect exists:
Summit and Trench play and display correctly but do nothing yet.

## Optional attack add-ons (Metallic Hammer)

An attack can carry an optional add-on (`AttackEffect.addon`: its text, whether the player can afford it, and how it is paid).
Using the attack asks first, before anything happens (`pendingConfirm` with `attack`; nothing else can be done meanwhile): the
prompt bar reads "Metallic Hammer: take the add-on?" with Yes and No. Yes pays (discards 3 Metal Energy from the Pokémon), then
the attack is carried out with its bonus (150 + 150 = 300); No does the printed 150 and discards nothing.

The ruling on paying the add-on is in `docs/rules/rulings.md`. The bot takes an add-on when it is what Knocks the Defending Pokémon Out, or when it costs
nothing (`free`).

## Evolve triggers (Psychic Draw)

An on-play Ability (`ON_PLAY_ABILITIES`, yes / no prompt) can now be triggered by evolving from the hand instead of
benching: set `trigger: 'evolve'`. `offerOnPlayAbility(state, player, slot, 'evolve')` runs after an `Evolve` action,
and after Rare Candy through `setEvolveHook`. "Once during your turn" limits each Pokémon, so Psychic Draw has no shared
limit; add a `limitKey` only when the text says "you can't use more than 1 <name> Ability".

## Activated Stadium effects (Community Center)

Like an activated Ability: click the Stadium on the board, its popup shows the card with a "Use <effect>" button (muted with the
reason when it can't be used), and using it does not end the turn (`UseStadium`; effects live in `STADIUM_EFFECTS`,
`abilities.ts`). Either player may use the Stadium in play, whoever played it, once during each of their own turns (tracked in
the turn's `abilitiesUsed`). Community Center: after you played a Supporter from your hand this turn, heal 10 damage from each of
your Pokémon; it is only offered while at least one of your Pokémon is damaged. The bot uses it right after playing a Supporter.

## Pokémon Tool effects

`engine/tools.ts` holds pure queries (`toolsActive`, `workingTools`, `hpToolBonus`, `retreatToolReduction`, `prizeReduction`), so
they are computed on demand like passives. Hero's Cape (+100 HP) feeds `hpModifiers`; Air Balloon (-2 Retreat Cost) feeds
`retreatCostOf`; Lillie's Pearl takes one fewer Prize when a Lillie's Pokémon is Knocked Out by an attack (`byAttack` flag on
`resolveKnockOut`). Lucky Helmet (draw 2) and Handheld Fan (move an Energy from the attacker to its Bench, chosen by the
defender's owner) fire from `onActivePokemonDamaged` in `effects.ts` after attack damage to the Active Pokémon, once the
attack's own effects are done (`state.damagedByAttack`, `concludeAttack` in `actions.ts`): Icicle Loop takes its Energy
first, then the Fan asks about what is left. Jamming Tower makes
`toolsActive` false, so every Tool has no effect (the Pokémon popup says so); Hero's Cape's HP bonus vanishing can Knock Out at once.

## Knock Outs wait for the effect to finish

Damage counters from one effect may exceed a Pokémon's HP (Phantom Dive can put all 6 on a 30 HP Pokémon). Knock Outs are
only checked once nothing is pending any more (no choice, search, attach or yes / no): `applyAction` skips
`settleKnockOuts` while one is, and an attack that is still asking questions resolves its Knock Outs in `continueAfter`. So
the Active Pokémon (from the attack's damage) and every Benched Pokémon that fell are Knocked Out together and their Prize
cards are taken at the same time.

## Tatsugiri, N's Darumaka, N's Darmanitan, Transformation Tome

Not in any opponent deck yet; engine only. Tests: `src/engine/tatsugiriTome.test.ts`.

| Card                                     | Status                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Tatsugiri (TWM): Attract Customers, Surf | ✅ Active only, once per turn; top 6, take 1 Supporter, shuffle the rest                                                 |
| N's Darumaka                             | ✅ (plain damage attacks)                                                                                                |
| N's Darmanitan: Back Draft               | ✅ 30 × Basic Energy cards in the opponent's discard pile                                                                |
| N's Darmanitan: Flamebody Cannon         | ✅ discards its Energy, 90 to a Benched Pokémon (no Weakness / Resistance)                                               |
| Transformation Tome                      | ✅ second copy discarded as a cost; the bot never plays it (`BOT_HOLDS`). Tatsugiri ex (SSP-142) is not implemented yet. |

## Decisions made (please confirm or correct)

Rules decisions moved to `docs/rules/rulings.md`. Bot behaviour:

- The bot no longer plays Items or Supporters that have no implemented effect (they were just thrown away). It also
  keeps Switch and Energy Switch (no plan for them yet) and picks the weakest Pokémon for Boss's Orders and
  target-choosing attacks.
