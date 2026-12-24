import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  applyAction,
  canEvolve,
  canPlayTrainer,
  retreatUnavailableReason,
} from '../engine/actions';
import { isBasicEnergy, isBasicEnergyOfType, other } from '../engine/helpers';
import { attackCostOf, energyFrom, energyOn, retreatCostOf } from '../engine/passives';
import type { EnergyType, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { matches } from './conditions';
import { reservations, shortfall } from './plan';
import { benchSnipers } from './matchup';
import { couldKnockOut, threatTo } from './threat';
import { remainingHp } from '../engine/damage';
import type { DeckStrategy } from './strategy/types';

/**
 * A deck's key attack (`keyAttack`: Dragapult ex's Phantom Dive): whether it can be used this turn, and what the
 * draws, the Energy acceleration and the evolutions do for it. All questions, no moves.
 */

const keyCard = (plan: DeckStrategy) =>
  plan.keyAttack ? CARD_LIST.find((card) => card.name === plan.keyAttack!.pokemon) : undefined;

/** The key attack's cost on this Pokemon (as the key attacker). */
function keyCost(
  state: GameState,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): EnergyType[] | null {
  const attack = pokemon.card.attacks?.find((found) => found.name === plan.keyAttack?.attack);
  return attack ? attackCostOf(state, pokemon, attack) : null;
}

/**
 * The key attacker this turn: the Active if it is one, or the Active as it would be evolved into one from the
 * hand. Null when neither.
 */
export function keyAttacker(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
): { pokemon: PokemonInPlay; evolve: string | null } | null {
  const card = keyCard(plan);
  const active = state.players[me].active;
  if (!card || !active) return null;
  if (active.card.name === card.name) return { pokemon: active, evolve: null };
  if (active.card.name !== card.evolvesFrom) return null;
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === card.name);
  if (!cardId || !canEvolve(state, me, cardId, 'active')) return null;
  return { pokemon: { ...active, card: CARD_DB[cardId] }, evolve: cardId };
}

/** How many Energy the key attacker is short of its key attack, with these Energy cards added (null: none). */
export function keyShort(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  extra: string[] = [],
  pokemon = keyAttacker(state, me, plan)?.pokemon,
): number | null {
  if (!pokemon) return null;
  const cost = keyCost(state, plan, pokemon);
  if (!cost) return null;
  const energy = [
    ...energyOn(state, pokemon),
    ...extra.flatMap((id) => energyFrom(state, pokemon, id)),
  ];
  return shortfall(energy, cost);
}

/** The Energy cards in hand that fit the turn's manual attachment toward the key attack. */
const manualHelp = (state: GameState, me: PlayerId, plan: DeckStrategy, pokemon: PokemonInPlay) => {
  if (state.turnFlags.energyAttached) return [];
  const now = keyShort(state, me, plan, [], pokemon) ?? 99;
  return state.players[me].hand.filter(
    (id) =>
      CARD_DB[id].supertype === 'Energy' && (keyShort(state, me, plan, [id], pokemon) ?? 99) < now,
  );
};

/** Whether this Pokemon (as the Active key attacker) can use the key attack this turn, the manual attachment included. */
export function keyAttackThisTurn(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  const short = keyShort(state, me, plan, [], pokemon);
  if (short === null) return false;
  return short === 0 || (short === 1 && manualHelp(state, me, plan, pokemon).length > 0);
}

/**
 * The key attack is out of reach this turn without help, and an acceleration Supporter (one Energy attached, one
 * to the hand for the manual attachment) would bring it: 1 short, or 2 with the manual attachment unused. And a
 * drawing Pokemon (`keepOne`) stays in play after the evolution, if there is one.
 */
export function accelerationAttacks(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const most = state.turnFlags.energyAttached ? 1 : 2;
  const found = keyAttacker(state, me, plan);
  if (found) {
    const short = keyShort(state, me, plan, [], found.pokemon) ?? 99;
    if (short === 0 || keyAttackThisTurn(state, me, plan, found.pokemon)) return false;
    if (short <= most) return drawerLeft(state, me, plan, found.evolve ? 'active' : null);
  }
  // A Benched one too, when the Active can retreat into it as things stand (paid with what is on it): Munkidori with
  // Darkness in front of a bare Dragapult ex played Lillie's instead of Crispin and a Phantom Dive (dpl-base 16).
  return state.players[me].bench.some((pokemon, slot) => {
    if (pokemon.card.name !== plan.keyAttack?.pokemon) return false;
    const short = keyShort(state, me, plan, [], pokemon) ?? 99;
    return short > 0 && short <= most && retreatUnavailableReason(state, me, slot) === null;
  });
}

/**
 * The user (2026-12-25): Phantom Dive is always better than Boss's Orders and Jet Headbutt, unless the gust takes the last
 * Prize. So while Crispin in hand brings the key attack to the Active this turn, no Boss's Orders takes its place as the
 * turn's Supporter (N Zoroark seed 52002, turns 5 and 7). Also when the Active has to evolve, the last Drakloak too.
 */
export function keyAttackOverGust(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const key = plan.keyAttack;
  const found = key?.accelerators ? keyAttacker(state, me, plan) : null;
  if (!key || !found || state.turnFlags.supporterPlayed) return false;
  const player = state.players[me];
  if (!player.hand.some((id) => key.accelerators!.includes(CARD_DB[id].name) && canPlayTrainer(state, me, id)))
    return false;
  // (With the Energy there already, or in hand, the gust and the key attack go together.)
  if (keyAttackThisTurn(state, me, plan, found.pokemon)) return false;
  // Crispin attaches one and puts one of another type in the hand, for the turn's attachment.
  const energy = [...new Set(player.deck.filter((id) => isBasicEnergy(id)))];
  const byHand = state.turnFlags.energyAttached
    ? []
    : player.hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  const dives = (extra: string[]) => keyShort(state, me, plan, extra, found.pokemon) === 0;
  return energy.some(
    (one) =>
      dives([one]) ||
      byHand.some((id) => dives([one, id])) ||
      (!state.turnFlags.energyAttached &&
        energy.some((two) => CARD_DB[two].name !== CARD_DB[one].name && dives([one, two]))),
  );
}

/**
 * Whether this Supporter in hand is what brings the key attack this turn: Crispin for the Active, Rosa's
 * Encouragement for the Active or a Benched key attacker that can come up.
 */
export function supporterAttacks(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const key = plan.keyAttack;
  if (!key || !canPlayTrainer(state, me, cardId)) return false;
  const name = CARD_DB[cardId].name;
  if (key.accelerators?.includes(name)) return accelerationAttacks(state, me, plan);
  if (!key.fromDiscard?.includes(name)) return false;
  const found = keyAttacker(state, me, plan)?.pokemon;
  const discard = state.players[me].discard.filter(isBasicEnergy);
  const reaches = (pokemon: PokemonInPlay, extra: string[] = []) =>
    keyShort(state, me, plan, [...discard, ...extra], pokemon) === 0;
  if (
    found &&
    !keyAttackThisTurn(state, me, plan, found) &&
    reaches(found, manualHelp(state, me, plan, found))
  )
    return true;
  // The user: a Benched one too, as the turn's attachment is then free to pay the Active's retreat.
  return state.players[me].bench.some((pokemon, slot) => {
    if (pokemon.card.name !== key.pokemon || keyShort(state, me, plan, [], pokemon) === 0)
      return false;
    if (retreatUnavailableReason(state, me, slot) === null)
      return reaches(pokemon, manualHelp(state, me, plan, pokemon));
    const paysRetreat = state.players[me].hand.some((id) => {
      const attach = { type: 'AttachEnergy', player: me, cardId: id, target: 'active' } as const;
      const next = applyAction(state, attach);
      return next !== state && retreatUnavailableReason(next, me, slot) === null;
    });
    return paysRetreat && reaches(pokemon);
  });
}

/**
 * The user: the acceleration Supporter goes before a draw of this many only when it brings the key attack this turn
 * and the draw could take the last of a missing type from the deck.
 */
export function accelerateBeforeDraw(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  draw: number,
): boolean {
  const found = keyAttacker(state, me, plan);
  if (!found || !accelerationAttacks(state, me, plan)) return false;
  const attached = energyOn(state, found.pokemon);
  return (keyCost(state, plan, found.pokemon) ?? []).some(
    (type) =>
      !attached.includes(type) &&
      state.players[me].deck.filter((id) => isBasicEnergyOfType(id, type)).length <= draw,
  );
}

/**
 * Whether the key attack can be used this turn with the hand as it is: by the Active, or by a Benched key attacker (or one
 * that evolves into it), when the Active can retreat for what is attached to it or for the turn's Energy.
 */
function keyReach(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const card = keyCard(plan);
  const { active, bench, hand } = state.players[me];
  if (!card || !active) return false;
  const found = keyAttacker(state, me, plan);
  if (found && keyAttackThisTurn(state, me, plan, found.pokemon)) return true;
  if (state.turnFlags.retreated) return false;
  const unpaid = retreatCostOf(state, me, active).cost - energyOn(state, active).length;
  const pays =
    unpaid === 1 &&
    !state.turnFlags.energyAttached &&
    hand.some((id) => CARD_DB[id].supertype === 'Energy');
  if (unpaid > 0 && !pays) return false;
  // (The turn's Energy goes on the attacker only when the retreat doesn't take it.)
  const ready = (pokemon: PokemonInPlay) =>
    unpaid > 0
      ? keyShort(state, me, plan, [], pokemon) === 0
      : keyAttackThisTurn(state, me, plan, pokemon);
  const evolveId = hand.find((id) => CARD_DB[id].name === card.name);
  return bench.some((pokemon, index) =>
    pokemon.card.name === card.name
      ? ready(pokemon)
      : !!evolveId &&
        pokemon.card.name === card.evolvesFrom &&
        canEvolve(state, me, evolveId, index) &&
        ready({ ...pokemon, card: CARD_DB[evolveId] }),
  );
}

/** The key attack can be used this turn, the acceleration Supporter in hand included. */
export function keyAttackInReach(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  if (!plan.keyAttack) return false;
  return (
    keyReach(state, me, plan) ||
    state.players[me].hand.some((id) => supporterAttacks(state, me, plan, id))
  );
}

/** The state with this card added to the hand. */
const withCard = (state: GameState, me: PlayerId, id: string): GameState => {
  const side = state.players[me];
  return { ...state, players: { ...state.players, [me]: { ...side, hand: [...side.hand, id] } } };
};

/**
 * The key attacker itself, taken from the deck now, brings the key attack this turn, which is out of reach without it. Read
 * as if the search were over: nothing may evolve or retreat while it is open.
 */
export function keyAttackerFetched(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const copy = state.players[me].deck.find((id) => CARD_DB[id].name === plan.keyAttack?.pokemon);
  if (!copy) return false;
  const open = { ...state, pendingSearch: null, playZone: null };
  return !keyReach(open, me, plan) && keyReach(withCard(open, me, copy), me, plan);
}

/**
 * The card in the discard pile that, taken back to the hand (Night Stretcher), brings the key attack this turn
 * when it is out of reach without it: an Energy for the turn's attachment, or the key attacker itself to evolve
 * into (a Dragapult ex just Knocked Out, onto a Drakloak that has the Energy). See `keyReach` for who attacks. (vs Mega
 * Excadrill seed 52002, turn 9: Crispin had put Psychic on a Benched Dragapult ex, the Fire was in the discard pile, Budew
 * retreats for free, and Night Stretcher stayed in hand.) Null when there is none.
 */
export function keyRecovery(state: GameState, me: PlayerId, plan: DeckStrategy): string | null {
  const card = keyCard(plan);
  if (!card || keyReach(state, me, plan)) return null;
  const tried = new Set<string>();
  for (const id of state.players[me].discard) {
    const found = CARD_DB[id];
    if (tried.has(found.name)) continue;
    tried.add(found.name);
    const basicEnergy = found.supertype === 'Energy' && !!found.subtypes?.includes('Basic');
    if (!basicEnergy && found.name !== card.name) continue;
    if (keyReach(withCard(state, me, id), me, plan)) return id;
  }
  return null;
}

/**
 * At least one of the plan's drawing Pokemon (`keepOne`) is left in play after evolving the one at `slot`; with nothing to
 * evolve (null) none is given up.
 */
function drawerLeft(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  slot: 'active' | number | null,
): boolean {
  const keep = plan.keyAttack?.keepOne;
  if (!keep || slot === null) return true;
  const side = state.players[me];
  const spots: ['active' | number, PokemonInPlay | null][] = [
    ['active', side.active],
    ...side.bench.map((p, i): [number, PokemonInPlay] => [i, p]),
  ];
  return spots.some(([at, p]) => p?.card.name === keep && at !== slot);
}

/**
 * Whether this Energy on the Active, evolved into the key attacker first if it can be, wins the game with an attack
 * this turn (the user: Darkness for a Jet Headbutt that takes the last Prize).
 */
export function winsWith(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const found = keyAttacker(state, me, plan);
  if (!found) return false;
  let next = found.evolve
    ? applyAction(state, { type: 'Evolve', player: me, cardId: found.evolve, target: 'active' })
    : state;
  next = applyAction(next, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
  return (found.pokemon.card.attacks ?? []).some(
    (_, attackIndex) =>
      applyAction(next, { type: 'Attack', player: me, attackIndex }).winner === me,
  );
}

/** An opposing Pokemon in play named in `keyAttack.noExposeTo`: it Knocks Out the Active without being seen coming. */
export function unseenKiller(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const foe = state.players[other(me)];
  return !!plan.keyAttack?.noExposeTo?.some((name) =>
    [foe.active, ...foe.bench].some((p) => p?.card.name === name),
  );
}

/**
 * Whether to evolve into the key attacker (`evolveOnlyToAttack`): freely while another drawing Pokemon (`keepOne`)
 * stays in play; the last one only when the evolved Pokemon can use the key attack this turn (the Active, with the
 * manual attachment), otherwise it would lose the last draw for nothing.
 */
export function keyEvolutionAllowed(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  target: 'active' | number,
): boolean {
  if (!plan.keyAttack?.evolveOnlyToAttack || CARD_DB[cardId].name !== plan.keyAttack.pokemon)
    return true;
  if (plan.keyAttack.evolveWhenSniped && target !== 'active' && benchSnipers(state, me))
    return true;
  const { active, bench, hand } = state.players[me];
  if (
    target === 'active' &&
    active &&
    unseenKiller(state, me, plan) &&
    !keyAttackThisTurn(state, me, plan, { ...active, card: CARD_DB[cardId] })
  )
    return false;
  // The Active drawer falls next turn anyway, and evolved it would not: it evolves (+0.7 against Mega Lucario; the
  // last Drakloak, alone in play, held Dragapult ex in hand and lost the game to Bench-out).
  const evolved = active && { ...active, card: CARD_DB[cardId] };
  // (The user: with a Drakloak left on the Bench, the Active one may be sacrificed instead.)
  const another = drawerLeft(state, me, plan, target);
  const saved =
    !another &&
    target === 'active' &&
    !!evolved &&
    threatTo(state, me, active) >= remainingHp(active, state) &&
    threatTo(state, me, evolved) < remainingHp(evolved, state);
  // The user: one that would need the reserved Energy (Darkness) for Jet Headbutt stays a Drakloak, to draw.
  const attached = (target === 'active' ? active : bench[target])?.energyCards ?? [];
  const inHand = target === 'active' && !state.turnFlags.energyAttached ? hand : [];
  const reserved = (id: string) => reservations(plan).some((rule) => matches(plan, rule.card!, id));
  const needsReserved =
    ![...attached, ...inHand].some((id) => keyEnergy(plan, id)) &&
    [...attached, ...inHand].some(reserved);
  if (needsReserved && !saved) {
    return (
      target === 'active' && inHand.some((id) => reserved(id) && winsWith(state, me, plan, id))
    );
  }
  // Option 2 (the user's): only the last drawing Pokemon (Drakloak) is held back; with another left, evolve.
  if (another) return true;
  if (target !== 'active') {
    // The Benched one too, when the Active can retreat into it (and isn't a key attacker itself).
    if (
      active?.card.name === plan.keyAttack.pokemon ||
      retreatUnavailableReason(state, me, target) !== null
    )
      return false;
    const evolvedThere = { ...bench[target], card: CARD_DB[cardId] };
    if (keyAttackThisTurn(state, me, plan, evolvedThere)) return true;
    // Or with the Supporter in hand that puts Energy from the discard on it once evolved (Rosa's Encouragement).
    const side = state.players[me];
    const after: GameState = {
      ...state,
      players: {
        ...state.players,
        [me]: { ...side, bench: [evolvedThere] },
      },
    };
    return hand.some(
      (id) =>
        !!plan.keyAttack!.fromDiscard?.includes(CARD_DB[id].name) &&
        supporterAttacks(after, me, plan, id),
    );
  }
  if (!active) return false;
  if (saved) return true;
  return keyAttackThisTurn(state, me, plan, { ...active, card: CARD_DB[cardId] });
}

/**
 * How an Energy-acceleration search (Crispin) ranks an Energy, lower first: what the key attacker is missing;
 * then, if the opponent can Knock Out a new key attacker, the key attack's types (for the next one) before the
 * reserved Energy (Darkness for Munkidori); otherwise the reserved Energy first when another acceleration card is
 * in hand for next turn, else the key attack's types. Null when this isn't such a search or card.
 */
export function accelerationScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  source: string,
): number | null {
  const key = plan.keyAttack;
  if (!key || !(key.accelerators ?? []).includes(source)) return null;
  if (CARD_DB[cardId].supertype !== 'Energy') return null;
  // (Without one Active, a Benched key attacker the Active can retreat into, as `accelerationAttacks` counts it: vs Mega
  // Lucario seed 52000, turn 9, Crispin was played for the Fire a Benched Dragapult ex lacked and took Darkness.)
  const attacker =
    keyAttacker(state, me, plan)?.pokemon ??
    state.players[me].bench.find(
      (pokemon, slot) =>
        pokemon.card.name === key.pokemon &&
        (keyShort(state, me, plan, [], pokemon) ?? 0) > 0 &&
        // (Read while the search is open, when nothing may retreat.)
        retreatUnavailableReason({ ...state, pendingSearch: null, playZone: null }, me, slot) === null,
    );
  if (attacker) {
    const now = keyShort(state, me, plan, [], attacker) ?? 0;
    if ((keyShort(state, me, plan, [cardId], attacker) ?? 0) < now) return 0;
  }
  const card = keyCard(plan);
  const attack = card?.attacks?.find((found) => found.name === key.attack);
  const type = CARD_DB[cardId].provides ?? CARD_DB[cardId].type;
  const forAttack = !!attack?.cost.includes(type as EnergyType);
  const reserved = reservations(plan).some((rule) => matches(plan, rule.card!, cardId));
  const knocked = !!card && couldKnockOut(state, me, card);
  const another = state.players[me].hand.some((id) =>
    (key.accelerators ?? []).includes(CARD_DB[id].name),
  );
  if (knocked) return forAttack ? 1 : reserved ? 3 : 4;
  if (another) return reserved ? 1 : forAttack ? 2 : 4;
  return forAttack ? 1 : reserved ? 2 : 4;
}

/**
 * How a draw that takes one of the top cards (Recon Directive) ranks a card, before the usual order: the Energy
 * that lets the key attack happen this turn first of all; the key attacker only if it can attack this turn
 * (else it waits behind a Supporter). Null to leave the card to the usual order.
 */
export function drawScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  source: string,
): number | null {
  const key = plan.keyAttack;
  if (!key || !(key.draws ?? []).includes(source)) return null;
  const card = CARD_DB[cardId];
  const attacker = keyAttacker(state, me, plan)?.pokemon;
  if (card.supertype === 'Energy' && attacker && !state.turnFlags.energyAttached) {
    const short = keyShort(state, me, plan, [], attacker) ?? 99;
    if (short === 1 && manualHelp(state, me, plan, attacker).length === 0) {
      if (keyShort(state, me, plan, [cardId], attacker) === 0) return -500;
    }
  }
  const side = state.players[me];
  // Ultra Ball, when the key attacker it finds makes the key attack this turn (vs N Zoroark seed 52000, turn 7: a Benched
  // Drakloak had Fire and Psychic, and Recon Directive took a Munkidori over the Ultra Ball).
  if (card.name === 'Ultra Ball' && side.hand.length >= 2 && keyAttackerFetched(state, me, plan)) return -440;
  const supporterWanted =
    !state.turnFlags.supporterPlayed &&
    !side.hand.some((id) => CARD_DB[id].subtypes?.includes('Supporter'));
  if (card.name === key.pokemon) {
    const active = side.active;
    const evolves = active && active.card.name === card.evolvesFrom;
    const attacks = evolves && keyAttackThisTurn(state, me, plan, { ...active, card });
    if (attacks) return -450;
    if (supporterWanted) return 150;
    return null;
  }
  if (supporterWanted && card.subtypes?.includes('Supporter')) return -140;
  return null;
}

/**
 * Who goes Active for a deck with a key attack (the plan's `keyAttack.walls`), as a score (higher first), or null
 * to leave it to the usual promotion: a key attacker that can use the key attack on its turn first of all; while
 * none can, a wall from `walls` (cheap, single-Prize: Lucario Knocks Out whatever is Active), in their order; the
 * drawing Pokemon (`keepOne`) and a key attacker that can't attack yet last of all (they give up the engine or 2
 * Prizes for nothing; a Benched Dragapult ex can't even be damaged).
 */
export function keyPromotionScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): number | null {
  const key = plan.keyAttack;
  if (!key?.walls) return null;
  const name = pokemon.card.name;
  if (name === key.pokemon)
    return keyAttackThisTurn(state, me, plan, pokemon) ? 3_000_000 : -1_000_000;
  if (name === key.keepOne) return -500_000;
  const wall = key.walls.indexOf(name);
  if (wall >= 0) return 1_000_000 - wall * 10_000;
  return null;
}

/** Whether `wantedSwap` may bring this Pokemon up: not the drawing Pokemon, nor a key attacker that can't attack. */
export function keySwapAllowed(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): boolean {
  const key = plan.keyAttack;
  if (!key?.walls) return true;
  if (pokemon.card.name === key.keepOne) return false;
  if (pokemon.card.name === key.pokemon) return keyAttackThisTurn(state, me, plan, pokemon);
  return true;
}

/**
 * The order to try evolution targets in: for the key attacker, the Pokemon closest to its key attack first (the
 * Drakloak that carries the Fire and the Psychic), otherwise as given.
 */
export function keyTargetOrder(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
  targets: ('active' | number)[],
): ('active' | number)[] {
  if (!plan?.keyAttack || CARD_DB[cardId].name !== plan.keyAttack.pokemon) return targets;
  const side = state.players[me];
  const short = (target: 'active' | number) => {
    const pokemon = target === 'active' ? side.active : side.bench[target];
    if (!pokemon) return 99;
    return keyShort(state, me, plan, [], { ...pokemon, card: CARD_DB[cardId] }) ?? 99;
  };
  return targets.slice().sort((a, b) => short(a) - short(b));
}

/** Whether a Benched key attacker could use the key attack once it is Active this turn. */
export function keyReady(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
) {
  return (
    !!plan.keyAttack &&
    pokemon.card.name === plan.keyAttack.pokemon &&
    keyAttackThisTurn(state, me, plan, pokemon)
  );
}

/** Whether this Energy card provides a type the key attack's cost names (Fire or Psychic for Phantom Dive). */
export function keyEnergy(plan: DeckStrategy, cardId: string): boolean {
  const attack = keyCard(plan)?.attacks?.find((found) => found.name === plan.keyAttack?.attack);
  const type = CARD_DB[cardId].provides ?? CARD_DB[cardId].type;
  return !!attack && attack.cost.includes(type as EnergyType);
}

/**
 * The turn's attachment waits for a draw: a key attacker in play (or a Pokemon that can evolve into one this
 * turn, with one left in hand or deck) is one Energy short of the key attack, none in hand gives it, and the deck still holds one. Attached ahead
 * of Lillie's Determination, Darkness went on Munkidori and the Fire Lillie's drew had to wait a turn (dpl-base 0,
 * 5, 16, 56: Jet Headbutt instead of Phantom Dive).
 */
export function attachAfterDraw(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  if (!plan.keyAttack || state.turnFlags.energyAttached) return false;
  const { hand, deck, bench, active } = state.players[me];
  const card = keyCard(plan);
  if (!card) return false;
  // (A Drakloak that can evolve this turn counts as the Dragapult ex in hand or deck: the draw may find both.)
  const evolves = [...hand, ...deck].some((id) => CARD_DB[id].name === card.name)
    ? card.evolvesFrom
    : undefined;
  const candidates = [active, ...bench]
    .filter((pokemon): pokemon is PokemonInPlay => !!pokemon)
    .flatMap((pokemon) =>
      pokemon.card.name === card.name
        ? [pokemon]
        : pokemon.card.name === evolves && pokemon.turnPlayed < state.turnNumber
          ? [{ ...pokemon, card }]
          : [],
    );
  const isEnergy = (id: string) => CARD_DB[id].supertype === 'Energy';
  // A stuck Active one short of its retreat, with a key attacker paid for behind it: the attachment waits to pay the
  // retreat once the draw has found the rest (seed 6001: Fire went on a second Drakloak, then Unfair Stamp drew two
  // Dragapult ex and no Energy was left to bring one up).
  const stuck =
    !!active &&
    retreatCostOf(state, me, active).cost - energyOn(state, active).length === 1 &&
    deck.some(isEnergy) &&
    candidates.some(
      (pokemon) =>
        pokemon.instanceId !== active.instanceId && keyShort(state, me, plan, [], pokemon) === 0,
    );
  if (stuck) return true;
  return candidates.some(
    (pokemon) =>
      keyShort(state, me, plan, [], pokemon) === 1 &&
      !hand.some((id) => isEnergy(id) && keyShort(state, me, plan, [id], pokemon) === 0) &&
      deck.some((id) => isEnergy(id) && keyShort(state, me, plan, [id], pokemon) === 0),
  );
}
