# Reference: TCG engine implementation hooks

Captured from analysis of `beta.tcgmasters.net`'s client bundle (React + Vite SPA,
minified, no sourcemap). This is a **reference of naming/architecture only** — not code
to copy and not a spec to reuse verbatim. We implement our own engine from the official
Pokémon TCG Comprehensive Rules.

## Architecture pattern observed

- Central game state mutated only through **dispatched actions** (undoable reducer).
- **Queries**: a hook/effect chain. Each card's ability registers handlers that may
  transform the value flowing through a named query. This is the key extensibility idea:
  rules like weakness/resistance/retreat cost aren't hardcoded, they are query results.

```
value = query(name, value, context)   // every effect gets a chance to modify it
```

## Action types observed

- `AttackAction`
- `PlayCardAction`
- `ActivateAbilityAction`
- `ActivateStadiumAction`
- `Evolve`
- `RetreatAction`
- `SpecialHandAction`
- `SpecialMoveAction`
- `SpecialDiscardAction`
- `SpecialBattlefieldAction`
- `FinishTurnAction`
- `ConcedeAction`
- `UndoAction`
- `CancelInteraction`
- `SetPlayerId`

## Query / hook names observed

Damage pipeline:
- `attackDamageBeforeWeakness`
- `weaknessFactor`
- `attackDamageAfterWeakness`
- `canDamageBePrevented`
- `preventedDamages`
- `preventedDamagesAsync`
- `damageFromAttackIgnoreEffects`

Attack / cost / capability:
- `canAttack`
- `canUseAttack`
- `canUseAttackOnFirstTurn`
- `nullifyAttack`
- `additionalAttacks`
- `attackTwice`
- `attackCost`
- `attackAlternativeCost`
- `attackCostReduction`
- `ignoreEnergyCostInAttack`
- `canAttackWhenAsleep`
- `canAttackWhenParalyzed`

Pokémon / retreat:
- `hp`
- `pokemonType`
- `weakness`
- `canHaveWeakness`
- `retreatCost`
- `hasRetreatCost`
- `canRetreat`

Status conditions:
- `canHaveSpecialCondition`
- `canRecoverFromSpecialConditionWhenEvolving`
- `asleepFlipCount`

Energy / abilities:
- `baseEnergyProduced`
- `hasOwnAbilities`
- `delegatedAbilities`
- `handActions`

## Status conditions

Asleep, Burned, Confused, Paralyzed, Poisoned.

## Damage model

Counter-based: `damage = damageCounters * 10`; KO when `hp - damage <= 0`.

Effective-damage pipeline (ordering matters):

```
dmg = base
dmg = query('attackDamageBeforeWeakness', dmg)
if defender has weakness && !ignoreWeakness:      dmg *= weaknessFactor   // usually 2
if defender has resistance && !ignoreResistance:  dmg += resistanceFactor // usually -30
if dmg > 0 && !ignoreEffects:
    dmg = query('attackDamageAfterWeakness', dmg)
    if canDamageBePrevented: dmg -= preventedDamages
```

## State areas modeled

deck, hand, active, bench, discard, prizes, stadium/battlefield, with per-Pokémon
associations (damage counters, attached energies, evolution stack, status).

## Sources for our own implementation

- Official Pokémon TCG Comprehensive Rules (authoritative mechanics).
- `github.com/PokemonTCG/pokemon-tcg-data` (open card JSON).
- Card images via Limitless TCG / pokemontcg.io (respect terms, non-commercial fan project).
