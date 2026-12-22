# Card effects cookbook

How to add a card effect with the pieces that already exist. If a card needs something that is not listed under a recipe, it
needs a new mechanism: say so in `docs/card-effects.md` (the "missing features" table) rather than bending an old one.

## Where things live

| What                                                                                                                                                                                                  | File                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Small shared functions (`other`, `log`, `inPlay`, `drawUpTo`, `flipCoinLogged`, `healDamage`, `shuffleHandIntoDeck`, `isBasicPokemon`, `isBasicEnergy(OfType)`, `pokemonAt`, `stadiumName`, `hasTag`) | `engine/helpers.ts` (imports nothing from the engine, so anything may use it) |
| Trainer cards, attack effects, choice handlers (`TRAINER_EFFECTS`, `ATTACK_EFFECTS`, `CHOICE_HANDLERS`)                                                                                               | `engine/effects.ts`                                                           |
| Activated / hand / on-play Abilities and activated Stadium effects (`IMPLEMENTATIONS`, `HAND_ABILITIES`, `ON_PLAY_ABILITIES`, `STADIUM_EFFECTS`)                                                      | `engine/abilities.ts`                                                         |
| Deck search (filters, scopes, modes)                                                                                                                                                                  | `engine/search.ts` (+ `DeckSearchPopup.tsx`)                                  |
| Picking Pokémon / hand cards / Energy / discard cards                                                                                                                                                 | `engine/choice.ts`                                                            |
| Passive modifiers (HP, retreat cost, damage / effect prevention, Abilities off)                                                                                                                       | `engine/passives.ts`                                                          |
| Effects that last until a later turn                                                                                                                                                                  | `engine/lasting.ts`                                                           |
| Pokémon Tool queries (HP, retreat, Prize reduction, Jamming Tower switch-off); damage triggers (Lucky Helmet, Handheld Fan) are `onActivePokemonDamaged` in `effects.ts`                              | `engine/tools.ts`                                                             |
| Legendary (two-half) Stadiums                                                                                                                                                                         | `engine/legendary.ts`                                                         |
| The rules and the `applyAction` reducer                                                                                                                                                               | `engine/actions.ts`                                                           |
| Test helpers (`cardNamed`, `mainState`, `makeMon`, `withActive`, `withBench`, `withHand`, `advanceTo`, `nextTurn`, ...)                                                                               | `engine/testUtils.ts`                                                         |

Effects are keyed by card **name** (`'Cyrano'`, `'Genesect ex|Protect Charge'`), so every printing shares them.

## Recipes

**"Search your deck for ..."**: `beginSearch(state, deckSearch(player, source, { filter, max, destination, reveal }))`. `filter` takes
`supertype`, `subtype`, `name`, `nameIncludes`, `type`, `tag`, `maxHp`, `evolution`, `anyOf` (either of several filters). Options: `min` (0 lets the player fail to find),
`destination` (`hand`, `bench`, `discard`, `top`, `hold`), `rest` (`shuffle`, `bottom`, `keep`), `distinct: 'type'`, `modes` ("2 Basic or 1
Evolution"), `then` (a second search after this one). "Look at the top N": `scope: { kind: 'top', count: N }` (build the `PendingSearch`
by hand). Examples: Cyrano, Poffin, Brock's Scouting, Adventure Lantern.

**"Draw / shuffle / heal"**: `drawUpTo`, `shuffleHandIntoDeck`, `healDamage(pokemon, 30)` from `helpers.ts`; `flipCoinLogged(state)` for a
logged coin flip.

**"Choose a Pokémon / a card from your hand / an attached Energy / a card in the discard pile"**: `startChoice(state, { player, source, prompt,
options, min, max, handler })` with options from `pokemonOptions`, `handOptions`, `energyOptions`, `toolOptions`, `stadiumOptions`, `discardOptions`, and a function in
`CHOICE_HANDLERS[handler]` that carries the effect out (it may start the next question, and may give `data` forward). A choice with exactly as
many options as must be picked is made for you. "You may" is `min: 0` (the handler must accept no pick; give the handler
a `bot` if the bot should still take it). For "in any way you like", ask once per card (see Aura Jab). Several clicks on one target ("up to 3 ... to 1 of ..."): after the first, offer only that target (see Adrena-Brain). The chooser can be either player (Bounce Back asks the defender). The UI needs no change.

**"Look at the top N and attach / take cards"**: `state.pendingAttach = { cards, filter, count: 'one' | 'any', leftover: 'hand' | 'bottom', fixedTarget?,
optional? }` (see Metal Maker, Ruler's Roar, Crispin).

**"You may ..." (yes / no)**: when a Pokémon is played from the hand, add it to `ON_PLAY_ABILITIES`; for an attack's option use
`AttackEffect.addon` (`prompt`, `available`, `pay`) and read `ctx.addon` in `damage`.

**An attack's damage or side effect**: `ATTACK_EFFECTS['Name|Attack'] = { damage?, after?, addon? }`. `damage` returns the base number (before
Weakness / Resistance); `after` runs once the damage is done. For a search or choice started in `after`, the turn ends only after it is answered.

**An attack's question before it ("discard up to 2 Energy ... 120 damage for each", "attach any number of ... from
your hand")**: `AttackEffect.picks(ctx)` returns `{ prompt, options, min, max, bot }`, or null when there is nothing to
choose. The reducer asks it before the attack (after the add-on), declares the attack again with the answer, and the
picks reach `before` / `damage` / `after` as `ctx.picks` (indices into the same options, so build them the same way).
`ctx.picks` is undefined while the bot only estimates damage: count what `bot` would pick. Examples: `discardForDamage`
in `cards/energyDiscard.ts` and `cards/handAttacks.ts`, Gorebyss.

**More attack fields**: `before` (runs before the damage is worked out: discards, stripping Tools), `firstTurn` ("if you
go first, you can use this attack during your first turn"), `ignoreWeakness`, `ignoreWeaknessAndResistance`,
`ignoreDefenderEffects`, and for the bot's estimates `chosen` (damage to picked Pokémon) and `counters`. An add-on with
`free` is one the bot always takes. A WeakMap keyed by the attacker carries a count from `before` to `damage` (delete it
in `after`).

**Taking Pokémon out of play, Prize cards, Knock Outs by an effect**: `removeFromPlay` (helpers.ts) moves a Pokémon and
its cards to the deck or discard pile with no Prize cards; `knockOutByAttack` (cards/coinFlips.ts) Knocks Out the
Defending Pokémon by an attack's effect; `takePrizes` (helpers.ts) takes Prize cards (the win is checked after the
attack); `switchOutDefender` and `returnActiveToHand` (effects.ts). History on the state: `PokemonInPlay.healedTurn`,
`attackedTurn`, `extraPrizes`, and `GameState.prizeLog`.

**An effect on the Defending Pokémon during its owner's next turn**: `onDefenderNextTurn(context, effect)` (effects.ts) takes
any `PokemonEffect` kind (see "During your opponent's next turn ..." below), checks effect prevention, and starts it in the
owner's next turn; `inTurns: 2` in the effect makes it "during your next turn" (Screech). `discardAtEndOfTurn` discards it
at the end of that turn, `noEnergyFromHand` stops Energy from the hand being attached to it.

**"During your opponent's next turn, they can't play any Item / Supporter / Stadium cards" (or evolve from the hand, or
Quaking Fist's coin)**: `addSideEffect(state, { kind: 'handLock', lock, player: opponent, source, inTurns: 1 })`;
`handLockReason` (lasting.ts) is what the rules check.

**"You can use this attack only if ..."**: `AttackEffect.unavailable(state, player)` returns the reason, shown like
any other reason the attack can't be used.

**The opponent's hand**: `revealHand` and `chooseFromHand` (cards/opponentHand.ts) for "reveals their hand ... you
choose"; a choice whose `player` is the opponent over `handOptions(state, opponent)` for "your opponent chooses".
`newPokemon` (cards/discardPile.ts) makes a Pokémon put into play by an effect.

**What a search does after its cards are placed**: `PendingSearch.hook` names a function in `SEARCH_HOOKS` (an
`EffectModule` can add `searchHooks`). `PendingAttach.targetType` / `targetRule` limit which Pokémon may get the card.

**"During this turn, attacks ... do N more damage"**: `addDamageBoost` (effects.ts); a standing bonus (Binding Mochi) goes
in `damageBonus` (passives.ts). Attacks that damage the Active Pokemon outside `performAttack` call `noteActiveHit`.

**"Choose 1:"**: a choice with `{ kind: 'mode', label }` options; the choice bar shows them as buttons.

**"During your opponent's next turn ..." / "can't attack next turn"**: `addEffect(state, pokemon, { kind, source, inTurns, lastsTurns?, keeps? })`. Kinds:
`damageReduction`, `cantAttack`, `cantUseAttack`, `weakened`, `cantRetreat`, `preventFromEx`, `preventAll` (damage and effects),
and (Batch O, part 2, all in `lasting.ts`, read by the rules where they apply):

- `preventDamageFrom { by: 'basic' | 'evolution' | 'ex' | 'ability' | 'basicNonColorless', futureOnly?, whileActive? }`:
  "prevent all damage done to this Pokémon by attacks from ..." (damage only, effects still land). `futureOnly` protects
  each of the owner's Future Pokémon instead of the carrier, `whileActive` only while the carrier is Active
  (`lastingDamagePrevention`, used by `damage.ts` and `damagePreventedReason`). `preventDamage` is the same for any attacker.
- `extraDamageTaken { amount }`: "takes N more damage from attacks (after Weakness and Resistance)", added in `damage.ts`.
- `noWeakness`: "has no Weakness" (`weaknessOf` in passives.ts reads it).
- `attackCoinGate`: "if the Defending Pokémon tries to use an attack, flip a coin; tails and it doesn't happen". The `Attack`
  reducer flips it, and on tails the turn ends as after an attack, with nothing done.
- `attackCostUp { amount }` / `retreatCostUp { amount }`: "attacks cost [C] more" / "Retreat Cost is [C] more", read by
  `attackCostOf` and `retreatCostOf` (passives.ts), which the rules and the bot both use.
- `attackBoost { amount, attack? }`: "during your next turn, this Pokémon's (named) attack does N more damage (before
  Weakness and Resistance)": put it on the attacker with `inTurns: 2`; it is added in `damage.ts`.
- "Can't use <attack> until it leaves the Active Spot" (Blaze Blitz): `cantUseAttack` with `lastsTurns: UNTIL_IT_LEAVES`.
  Moving to the Bench clears every effect that isn't `keeps` (`clearBenchStatus` runs after every action).

They end with their turn and when the Pokémon moves to the Bench or evolves, unless `keeps` (Trainer effects).

**"Choose 1 of your opponent's Active Pokémon's attacks. That Pokémon can't use that attack"**: handler `lockAttack`
(cards/lastingAttacks.ts), started with `attackOptions([defender.card.id])`; the bot takes the highest printed damage
(the same `bot` as `copyAttack`). Klefki, Team Rocket's Murkrow.

**"If any of your Pokémon were Knocked Out by damage from an attack during your opponent's last turn"**: `knockedOutByAttackLastTurn(state,
player, namePrefix?)` (lasting.ts) reads `GameState.knockedOutNames` (`byAttack`, `turn`); no reset is needed, the turn
number is compared. **"If this Pokémon was damaged by an attack during your opponent's last turn, ... that much more"**:
`damageTakenLastTurn` reads `PokemonInPlay.attackDamageTaken`, which `dealAttackDamage` keeps (damage from attacks
must be put on a Pokémon through it). **"If 1 of your Pokémon used <attack> during your last turn"**:
`usedAttackLastTurn` reads `GameState.attackLog` (the attacks of the last few turns, written by the `Attack` reducer).

**An attack that uses another attack**: set it from a choice (`copyAttackChoice`, handler `copyAttack`); the reducer
then runs the chosen attack with the copier as "this Pokemon", add-on question included. An Ability that lends attacks
(Memory Helix) goes through `borrowedAttacks` / `declaredAttack` (passives.ts). In attack effects, use `ctx.attacker`
and `ctx.attack`, never the printed card's name, so a copy behaves.

**A passive ("... has no Retreat Cost", "-30 HP", "prevent all damage ...")**: add a function to `passives.ts` and call it where the rule is applied. Existing hooks:
`effectiveHp`, `retreatCostOf`, `damagePreventedReason`, `attackEffectsPreventedReason`, `abilitiesOffReason` (anything that switches all of a Pokémon's Abilities off goes there; one Ability only: `abilityOffReason`). A rule with no hook yet needs a new one.

**An Ability the player uses**: `IMPLEMENTATIONS['Pokémon|Ability']` (`unavailable`, `use`); from the hand: `HAND_ABILITIES`; when played: `ON_PLAY_ABILITIES`.

**A Stadium**: passive: `passives.ts` (it reads `stadiumName(state)`). Used by the player: `STADIUM_EFFECTS`. Two halves (Legendary): automatic by name.

**"Discard / shuffle N Energy from this Pokemon" with the player choosing**: a choice over its Energy with `energyCost: N`
(Torrential Pump): the picks must pay it as a Retreat Cost does, so a doubled Energy counts as two.

**Returning cards from the discard pile to the hand or the deck**: filter with `canReturnFromDiscard(cardId)` (helpers.ts): Poké Vital A "can't be put into your hand or deck from the discard pile". Pokémon, Energy and Supporter filters never meet it, but an effect that takes Items or any Trainer must.

**Counting attached Energy**: use `energyOn(state, pokemon)` (passives.ts), never `energyCards.length`: one card can
provide two (Wild Growth). `energyCards` is for moving or discarding cards. Test for a type with
`hasEnergyType` / `isEnergyType`, never `provides` or `===`: Prism Energy is `'Any'`.

**A Trainer**: `TRAINER_EFFECTS['Name'] = { unavailable?, play }`. `unavailable` is for "you can use this card only if ..." and for a card that could do nothing (`needsDeck`,
`needsBenchRoom`); `play` runs after the
card is paid for. The card waits in the play zone until its searches / choices are answered.

**Batch P2 mechanisms** (one line each):

- Damage to chosen or all Pokémon: `dealChosenDamage` (effects.ts: prevention, Weakness only on the opponent's Active, armor only against the opponent) and the `hitEach(damage, scope, opts)` attack builder (targets.ts; scopes `theirs`, `theirBench`, `ownBench`, `bothBenches`; sets `chosen` for the bot).
- Gusting by an attack: `gustByAttack(damage)` (switching.ts); Pokémon protected from the attack's effects are not offered.
- Moving Energy between your Pokémon: `moveEnergy(ctx, owner, from, { count, type, optional, to })` (switching.ts).
- "During your opponent's next turn, if this Pokémon is damaged by an attack, put N counters on the Attacker": PokemonEffect `retaliate` (`retaliates(n)` in lastingAttacks.ts; `'damageDone'` counts the damage taken); runs from `onActivePokemonDamaged`.
- Poison with more than 1 counter: `PokemonInPlay.poisonCounters` (optional), set by `poisonWith(n)` (conditions.ts), read at Checkup; a new Poison replaces it.
- Devolve to the deck or each Pokémon: `devolve(..., to)` and `devolveEach` (devolve.ts).
- The deck is private: never refuse, narrow or skip an effect because of what is in a deck; only an empty deck (`needsDeck`) stops it. The player finds nothing in the search itself. The bot may check its own deck before playing the card.
- One search per Benched Pokémon and attach-to-Bench: `forEachBenched` and `PendingSearch.attachBench` (drawSearch.ts).
- Discard Energy from your Bench for damage: `discardForDamage` with `from: 'bench'`, `more: true` for "you may discard more" (energyDiscard.ts).
- Knock Out by an effect (no attack damage): `knockOutByEffect` (coinFlips.ts).
- Counters: `counterDownTo`, `multiplyCounters`, `doubleEach`, `countersTo` and the move-counters choices `hackFrom` / `hackTo`, `counterSource` / `counterDest` (targets.ts); neither damage nor placing, but effect prevention applies to the Pokémon touched.
- Shuffle a Pokémon and its cards into the deck: `shuffleAway` / `shuffleChosen` (targets.ts); the opponent keeps N (`keepThree`).

**Batch T mechanisms** (one line each):

- Attach Energy from the hand or discard pile with an Ability: `attachAbility` / `attachOnPlay` with an `AttachSpec` (energyAbilities.ts); it holds the cards in a `PendingAttach` (`fromHand` so Auto Heal and Gnawing Curse see them, `targetType` / `targetTypes` / `targetPrefix` / `benchOnly` / `fixedTarget` / `limit` limit where and how many; `heldTargetFits` in passives.ts is the one rule both the reducer and the bot use). Searches take `attachTypes`, `attachPrefix` and `attachTool` (a Tool onto the Pokémon in `attachTo`).
- "As often as you like during your turn" needs no code: `abilityUnavailableReason` skips the once-a-turn limit for it.
- "When this Pokémon moves from the Active Spot to the Bench / from the Bench to the Active Spot": an `onPlayAbilities` entry with `trigger: 'toBench' | 'toActive'` (offered by `offerMoveAbilities`, once a turn per Pokémon).
- A search whose cards go only to its hook: `destination: 'swap'` with `hook` (the hook also gets the search, so `attachTo` tells it which Pokémon): Palafin.
- "When your Pokémon is Knocked Out by damage from an attack, its cards go to the hand": `queueKoTriggers` (actions.ts), which runs before the cards are discarded. "Put into the hand" effects of any kind check `handReturnBlocked(state, pokemon)` (Mentally Calm).

**Batch U mechanisms** (one line each):

- "During Pokémon Checkup, ...": `checkup.ts` (`poisonBonus` / `burnBonus` as the condition's damage is dealt, `checkupCounters` for the rest).
- "Can't be healed": the blocker `healDamage` calls (set in passives.ts); heal only through `healDamage`. "Counters can't be moved": check `countersLocked(state)` before moving any.
- Counters from an Ability on chosen opponent Pokémon: `counterChoice` and the `abilityCounters` handler (counterAbilities.ts). A Pokémon that Knocks itself Out with an Ability: `knockOutSelf` (energyAbilities.ts).
- "If this Pokémon is damaged by an attack ... counters on the Attacker": a name and a count in `onActivePokemonDamaged` (effects.ts).

**Batch V mechanisms** (one line each):

- "Prevent all damage (and effects) from attacks by ...": a branch in `abilityDamagePrevention` / `abilityBothPrevention` / `abilityEffectPrevention` (passives.ts); they are read by `damagePreventedReason`, `attackEffectsPreventedReason` and the Active Pokémon's damage in `damage.ts`.
- "Takes N less damage (after Weakness and Resistance)": a branch in `abilityReduction` (passives.ts), added by `armorReduction`.
- "If damage is done, flip a coin; heads prevents it": `dealAttackDamage` (damage.ts).

## Adding a card, step by step

1. Add the entry in the right registry (above), in a module under `src/engine/cards/` (see `cards/registry.ts`: `EffectModule` has `attacks`, `trainers`, `choices`, `abilities`, `handAbilities`, `onPlayAbilities` and `stadiums`). Passive hooks still go in `passives.ts`. Afterwards run `node scripts/missing-effects.mjs --write` so the card leaves the allowlist. Reuse a recipe; do not copy rule logic into the reducer.
2. Write a test next to the others (`effects.test.ts`, `choice.test.ts`, ...): the normal case, the "can't use it now" case, and what the bot does.
   Use `cardNamed('Name', 'Attack')` to get the card (a printing that has that attack). Keep the test count low: `describe` / `it` from
   `src/testGroup.ts`, card tables through `eachRow`. For several cards at once, group them by
   shape: a table of keys sharing one effect, then the odd ones (as `cards/energyDiscard.ts` does).
3. If it adds UI (a prompt, a popup line), check it in the browser once; the generic bars and popups usually already cover it.
4. If the card is in an opponent deck, update its row in `docs/card-effects.md`. Record rulings in `docs/rules/rulings.md`.

## Items played as Pokémon

An Item that is played "as if it were a Basic Pokémon" (the Antique Fossils) is a `TrainerEffect` whose `play` clears
`state.playZone` (so the card isn't discarded) and puts a `PokemonInPlay` on the Bench whose card is a Pokémon form
of the Item, tagged `ITEM_POKEMON` (helpers.ts): see `fossilForm` in `src/engine/cards/fossils.ts`. Its named effect is
listed as an Ability on that form, so `abilityWorking` checks find it. `isItemPokemon` marks the rules every such card
shares (no Special Conditions, no retreat).

## Batch W: passive modifiers (HP, Retreat Cost, attack cost, damage, locks)

- **Where:** rules in `passives.ts`, computed from the board and never stored: `hpModifiers` (Scale Up, Resilient Soul, Vibrant
  Dance, Adrena-Power, Tyrannically Gutsy), `retreatCostOf` (`freeRetreatAbility`: Cottony Carrier, Metal Bridge, Agile, Melt
  Away, Punk Out; `retreatAbilityIncrease`: Big Net, Binding Flame, for the opponent's Active only), `attackCostOf`
  (`abilityAttackCost`: Seasoned Skill, Food Prep, Sniper's Eye, Incarnate Solidarity) and `damageBonus`
  (`abilityDamageBonus`, before Weakness). `weaknessFactorOf` is the Weakness multiplier (Illumise's x3, read by `damage.ts`).
- **Locks:** `attackLockReason` (Restricted Activation, Born to Slack, Power Saver) is read by `attackUnavailableReason` and
  `canAttack`; `playLockReason` (Oceanic Curse, Daunting Gaze, Potent Glare, on the opponent's Active Pokémon) is read by
  `trainerUnavailableReason`, `canAttachTool`, `canPlayBasicToBench` and `canEvolve`.
- **Stacking:** a bonus from each Pokémon with the Ability adds up, except Vibrant Dance and Extra Helpings ("doesn't stack").
- **Memory Dive (Relicanth):** `toolAttacks` also lists the attacks of the previous Evolutions (from `evolvedFrom`), after the
  printed and Tool attacks; each one's effect is looked up under the name of the card it is printed on.
- **Used Abilities** (`cards/passiveAbilities.ts`): Feraligatr's Torrential Heart (`turnFlags.torrentialHeart`, read by
  `abilityDamageBonus`) and Phantump's Spiteful Evolution (choice `spitefulEvolution`). The bot never uses Torrential Heart.
- **Simplifications:** "[G] Energy attached" and the like count the Energy it provides (Wild Growth's doubling counts twice).
  Food Prep and Seasoned Skill reduce only [C] of the cost. An attack that costs [C] more is applied before them.

## Batch X: the Abilities that were left

- **Rules** (no module): Double Type (`typesOf` in `passives.ts`, read by Weakness, Resistance and the type-based damage bonuses),
  Midnight Fluttering and Sticky Bind (`abilitiesLockedByAbility`, called by `abilitiesOffReason`), Glistening Bubbles
  (`attackCostOf`), Boosted Evolution, Fighting Roar and Rainbow DNA (`evolvesEarly`, `rainbowDna`, read by `canEvolve`),
  Debut Performance (`attacksFirstTurn`, read by `isFirstTurnAttack`), Swirling Prose (`swirlingProse` in `effects.ts`, called by
  `swapWithActive` and the Retreat action), Hero's Spirit and Explosiveness (`canPlayBasicToBench`, `canSetActive`).
- **Used Abilities** (`cards/otherAbilities.ts`): the Energy movers (`moveEnergyAbility`: Bubble Gathering to itself, Wash Out
  to the Active, Happy Switch and Solar Transfer to a chosen Pokémon; choice `abilityMoveEnergy`), Scalding Steam, Torrid Scales,
  Selective Slime, Sky Hunt, Destructive Headbutting, Ancient Wing, Look for Prey, Emergency Rotation (a hand Ability) and
  Lustrous Assist (an on-play Ability with the new trigger `allyToActive`, offered by `offerMoveAbilities`).
- **The bot** never uses the Energy movers, Torrid Scales or Look for Prey (`BOT_HOLDS_ABILITIES`).
- **Simplifications:** Explosiveness puts Cinderace in the Active Spot face up (it may be chosen like a Basic during setup, so
  the opponent sees it). Double Type changes types for damage only; other type checks (Energy attachment limits, "[G] Pokémon"
  Tools) read the printed type. The bot doesn't pick Cinderace or Palafin ex's rules into its setup plan.

