# How card effects behave

How the engine and the board handle the effects that need more than one step. Where the code lives and how to add an effect:
`docs/effects-cookbook.md`. Rulings: `docs/rules/rulings.md`.

Every card in the pool has engine code (`src/engine/coverage.test.ts` fails when one doesn't), so there is no status list per
deck here any more; the old one is in git history. One stand-in: Psyduck ASC 39 (Mega Lopunny) is not in the card data, and
the MEP Psyduck (Damp) is played in its place.

## Missing features

Mechanisms a card needs that the engine doesn't have. None at the moment; add a row when a card needs one.

| Feature | Blocks |
| ------- | ------ |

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
nothing and does the same shuffle. The bot says yes unless the Ability would work against it.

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
same name, with no need for equal numbers of each half. The bot plays the pair when it has both.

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
