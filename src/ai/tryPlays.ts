import { CARD_DB } from '../cards/data';
import { type Action, applyAction, canAttachTool, canPlayTrainer } from '../engine/actions';
import { abilityUnavailableReason } from '../engine/abilities';
import { remainingHp } from '../engine/damage';
import { isBasicEnergyOfType, other } from '../engine/helpers';
import { retreatCostOf } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { bestLine } from './koPlan';
import { attackOutcome, compareOutcomes } from './outcome';
import { attackerRank, hasEnergyToAttack, planFor } from './plan';
import { settingUp, usableAttacks } from './situation';
import type { DeckStrategy } from './strategy/types';
import { threatTo } from './threat';

/**
 * Cards and Abilities the Knock Out search doesn't know, for the decks whose plan lists them in `tries`: each is played on a
 * copy, every way it can be aimed, and made when the turn then takes more Prizes than it would without. Also Gardevoir ex's
 * Psychic Embrace and the Technical Machines, which have their own steps below. Written for the ASC format's decks.
 */

type Slot = 'active' | number;
/** Plays the other side's answers, and our own to anything that isn't being tried. */
type Answer = (state: GameState) => Action | null;

const at = (state: GameState, me: PlayerId, slot: Slot): PokemonInPlay | null =>
  slot === 'active' ? state.players[me].active : (state.players[me].bench[slot] ?? null);
const slotsOf = (state: GameState, me: PlayerId): Slot[] => [
  'active',
  ...state.players[me].bench.map((_, index) => index),
];
const same = (a: Action, b: Action): boolean => JSON.stringify(a) === JSON.stringify(b);
const tries = (plan: DeckStrategy | null, name: string): boolean => !!plan?.tries?.includes(name);

/** The turn's worth from here, in Prizes: taken since `start` and still to take, less those given up. A win is worth them all. */
function worth(start: GameState, state: GameState, me: PlayerId): number {
  const them = other(me);
  if (state.winner) return state.winner === me ? 100 : -100;
  const taken = start.players[me].prizes.length - state.players[me].prizes.length;
  const given = start.players[them].prizes.length - state.players[them].prizes.length;
  if (state.phase !== 'main' || state.turn !== me) return taken - given;
  const line = bestLine(state, me);
  return line?.wins ? 100 : taken - given + (line?.prizes ?? 0);
}

const resting = (state: GameState, me: PlayerId): boolean =>
  !!state.winner ||
  (state.phase === 'main' &&
    state.turn === me &&
    !state.pendingChoice &&
    !state.pendingSearch &&
    !state.pendingAttach &&
    !state.pendingConfirm);

/** The best worth this position can come to, trying each target of a question of ours from `source`. */
function explore(
  start: GameState,
  state: GameState,
  me: PlayerId,
  source: string,
  answer: Answer,
  depth = 6,
): number {
  if (depth === 0 || resting(state, me)) return worth(start, state, me);
  const choice = state.pendingChoice;
  const next = (action: Action | null): number => {
    const after = action && applyAction(state, action);
    return !after || after === state ? -100 : explore(start, after, me, source, answer, depth - 1);
  };
  if (choice?.player === me && choice.source === source && choice.max === 1) {
    return Math.max(
      ...choice.options.map((_, index) =>
        next({ type: 'ResolveChoice', player: me, picks: [index] }),
      ),
    );
  }
  return next(answer(state));
}

/** The plays of `tries` that can be made now, with the name its questions carry. */
function candidates(state: GameState, me: PlayerId, plan: DeckStrategy) {
  const found: { action: Action; source: string }[] = [];
  for (const cardId of new Set(state.players[me].hand)) {
    const { name, supertype } = CARD_DB[cardId];
    if (supertype !== 'Trainer' || !tries(plan, name) || !canPlayTrainer(state, me, cardId))
      continue;
    found.push({ action: { type: 'UseTrainer', player: me, cardId }, source: name });
  }
  for (const target of slotsOf(state, me)) {
    at(state, me, target)?.card.abilities?.forEach(({ name }, abilityIndex) => {
      if (!tries(plan, name) || name === EMBRACE) return;
      if (abilityUnavailableReason(state, me, target, abilityIndex) !== null) return;
      found.push({
        action: { type: 'UseAbility', player: me, target, abilityIndex },
        source: name,
      });
    });
  }
  return found;
}

/** The one of `tries` that adds the most Prizes to the turn, or null when none adds a whole one. */
export function tryForPrizes(state: GameState, me: PlayerId, answer: Answer): Action | null {
  const plan = planFor(state, me);
  if (!plan?.tries || state.turnNumber === 1) return null;
  const now = worth(state, state, me);
  if (now >= 100) return null;
  let best: { action: Action; value: number } | null = null;
  for (const { action, source } of candidates(state, me, plan)) {
    const after = applyAction(state, action);
    if (after === state) continue;
    const value = explore(state, after, me, source, answer);
    // (Counter Catcher before a Boss's Orders that takes as much: the Supporter of the turn stays free.)
    const enough =
      source === 'Counter Catcher' && bestLine(state, me)?.source === 'boss' ? now : now + 1;
    if (value >= enough && (!best || value > best.value)) best = { action, value };
  }
  return best?.action ?? embraceForPrizes(state, me, plan, now);
}

/** Our answer to a question of a card in `tries`: the target the turn takes most with. Null when they are all worth as much. */
export function tryChoice(state: GameState, me: PlayerId, answer: Answer): number[] | null {
  const plan = planFor(state, me);
  const choice = state.pendingChoice;
  if (!plan?.tries || !choice || choice.player !== me || state.phase !== 'main') return null;
  if (choice.source === EMBRACE) {
    const slot = embraceSlot({ ...state, pendingChoice: null }, me, plan);
    const index = choice.options.findIndex((one) => one.kind === 'pokemon' && one.slot === slot);
    return index >= 0 ? [index] : null;
  }
  if (!tries(plan, choice.source) || choice.max !== 1) return null;
  const values = choice.options.map((_, index) => {
    const after = applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] });
    return after === state ? -100 : explore(state, after, me, choice.source, answer);
  });
  const most = Math.max(...values);
  return values.every((value) => value === most) ? null : [values.indexOf(most)];
}

// ---- Psychic Embrace ----

const EMBRACE = 'Psychic Embrace';

function embraceUse(state: GameState, me: PlayerId): Action | null {
  for (const target of slotsOf(state, me)) {
    const abilityIndex = at(state, me, target)?.card.abilities?.findIndex(
      (a) => a.name === EMBRACE,
    );
    if (abilityIndex === undefined || abilityIndex < 0) continue;
    if (abilityUnavailableReason(state, me, target, abilityIndex) === null)
      return { type: 'UseAbility', player: me, target, abilityIndex };
  }
  return null;
}

/** The board after one Psychic Embrace onto this Pokémon, or null. */
function embraced(state: GameState, me: PlayerId, slot: Slot): GameState | null {
  const use = embraceUse(state, me);
  if (!use) return null;
  const asked = applyAction(state, use);
  const choice = asked.pendingChoice;
  // (With one Pokémon to choose, there is no question.)
  if (!choice)
    return asked === state ? null : at(asked, me, slot) !== at(state, me, slot) ? asked : null;
  const index = choice.options.findIndex((one) => one.kind === 'pokemon' && one.slot === slot);
  if (index < 0) return null;
  const next = applyAction(asked, { type: 'ResolveChoice', player: me, picks: [index] });
  return next === asked ? null : next;
}

/** Most times one Pokémon is embraced in a plan: Scream Tail counts the damage on itself. */
const EMBRACES = 6;

/** The fewest Psychic Embraces onto one Pokémon that bring the most Prizes, when they bring more than the turn has. */
function embraceWin(state: GameState, me: PlayerId, now: number): Slot | null {
  let best: { slot: Slot; value: number; count: number } | null = null;
  for (const slot of slotsOf(state, me)) {
    let board: GameState | null = state;
    for (let count = 1; count <= EMBRACES; count += 1) {
      board = embraced(board, me, slot);
      if (!board) break;
      const value = worth(state, board, me);
      if (value < now + 1) continue;
      if (!best || value > best.value || (value === best.value && count < best.count))
        best = { slot, value, count };
    }
  }
  return best?.slot ?? null;
}

/** With no Knock Out in reach: the attacker that Psychic Embrace readies this turn (the Active first), or its way to the front. */
function embracePower(state: GameState, me: PlayerId, plan: DeckStrategy): Slot | null {
  if (state.turnNumber === 1) return null;
  const { active, bench, discard } = state.players[me];
  const psychic = discard.filter((id) => isBasicEnergyOfType(id, 'Psychic')).length;
  if (!active || psychic === 0 || !embraceUse(state, me)) return null;
  const room = (pokemon: PokemonInPlay) => Math.floor((remainingHp(pokemon, state) - 10) / 20);
  /** Psychic Energy missing for its cheapest attack, or null when other Energy is missing or it can't take that many. */
  const missing = (pokemon: PokemonInPlay): number | null => {
    const psychicId = discard.find((id) => isBasicEnergyOfType(id, 'Psychic'))!;
    for (let count = 1; count <= Math.min(psychic, room(pokemon), 4); count += 1) {
      const energyCards = [...pokemon.energyCards, ...Array<string>(count).fill(psychicId)];
      if (hasEnergyToAttack(state, { ...pokemon, energyCards })) return count;
    }
    return null;
  };
  const ready = (pokemon: PokemonInPlay) =>
    attackerRank(plan, pokemon.card.name) !== null && hasEnergyToAttack(state, pokemon);
  if (ready(active)) return null;
  const isAttacker = (pokemon: PokemonInPlay) => attackerRank(plan, pokemon.card.name) !== null;
  if (isAttacker(active) && active.card.type === 'Psychic' && missing(active) !== null)
    return 'active';
  // (A Benched one only when the Active can leave for it.)
  const cost = retreatCostOf(state, me, active).cost - active.energyCards.length;
  const leaves =
    cost <= 0 || (active.card.type === 'Psychic' && cost <= Math.min(room(active), psychic));
  if (!leaves || state.turnFlags.retreated) return null;
  const slot = bench
    .map((pokemon, index) => ({ pokemon, index, rank: attackerRank(plan, pokemon.card.name) }))
    .filter(
      ({ pokemon, rank }) =>
        rank !== null &&
        pokemon.card.type === 'Psychic' &&
        (ready(pokemon) || missing(pokemon) !== null),
    )
    .sort(
      (a, b) =>
        Number(ready(b.pokemon)) - Number(ready(a.pokemon)) ||
        a.rank! - b.rank! ||
        remainingHp(b.pokemon, state) - remainingHp(a.pokemon, state),
    )[0];
  if (!slot) return null;
  if (!ready(slot.pokemon)) return slot.index;
  return cost > 0 ? 'active' : null;
}

const embraceSlot = (state: GameState, me: PlayerId, plan: DeckStrategy): Slot | null =>
  embraceWin(state, me, worth(state, state, me)) ?? embracePower(state, me, plan);

function embraceForPrizes(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  now: number,
): Action | null {
  if (!tries(plan, EMBRACE)) return null;
  const use = embraceUse(state, me);
  return use && embraceWin(state, me, now) !== null ? use : null;
}

// ---- The end of the turn ----

const MACHINE = 'Technical Machine: ';
const EVOLUTION = `${MACHINE}Evolution`;
const DEVOLUTION = `${MACHINE}Devolution`;
const TURBO = `${MACHINE}Turbo Energize`;

/** The Prizes an attack takes when it is played out on a copy (their promotion and our Prize cards aside). */
function playedPrizes(state: GameState, me: PlayerId, attack: Action, answer: Answer): number {
  let after = applyAction(state, attack);
  if (after === state) return -1;
  for (let guard = 0; guard < 6 && !after.winner && after.turn === me; guard += 1) {
    const action = answer(after);
    const next = action ? applyAction(after, action) : after;
    if (next === after) break;
    after = next;
  }
  if (after.winner) return after.winner === me ? 100 : -100;
  return state.players[me].prizes.length - after.players[me].prizes.length;
}

/** What a Technical Machine's attack is worth now, next to an attack that takes no Prize (0: nothing). */
function machineWorth(state: GameState, me: PlayerId, name: string): number {
  const { bench, deck } = state.players[me];
  if (name === EVOLUTION) {
    const left = deck.slice();
    return bench.filter((pokemon) => {
      const found = left.findIndex((id) => CARD_DB[id].evolvesFrom === pokemon.card.name);
      if (found < 0) return false;
      left.splice(found, 1);
      return true;
    }).length;
  }
  if (name === TURBO) {
    const plan = planFor(state, me);
    const energy = deck.some((id) => CARD_DB[id].supertype === 'Energy');
    const short = bench.some(
      (pokemon) =>
        !!plan &&
        attackerRank(plan, pokemon.card.name) !== null &&
        !hasEnergyToAttack(state, pokemon),
    );
    return energy && short ? 1 : 0;
  }
  return 0;
}

/** A Technical Machine for the turn's attack: its Energy and the Tool go on, then the attack, one move at a time. */
function machineStep(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  last: Action,
  answer: Answer,
): Action | null {
  if (state.turnNumber === 1) return null;
  const { active, hand } = state.players[me];
  if (!active) return null;
  const attached = active.tools.find((id) => CARD_DB[id].name.startsWith(MACHINE));
  const ids = attached
    ? [attached]
    : [...new Set(hand.filter((id) => CARD_DB[id].name.startsWith(MACHINE)))];
  for (const cardId of ids) {
    const { name } = CARD_DB[cardId];
    if (!tries(plan, name)) continue;
    const steps: Action[] = [];
    let board = state;
    const take = (action: Action): boolean => {
      const next = applyAction(board, action);
      if (next === board) return false;
      steps.push(action);
      board = next;
      return true;
    };
    if (!attached) {
      if (active.tools.length > 0 || !canAttachTool(state, me, cardId, 'active')) continue;
      if (!take({ type: 'AttachTool', player: me, cardId, target: 'active' })) continue;
    }
    const entry = () => usableAttacks(board, me).find((one) => one.tool === name);
    if (!entry()) {
      const energy = hand
        .filter((id) => CARD_DB[id].supertype === 'Energy')
        .sort(
          (a, b) =>
            Number(CARD_DB[b].subtypes?.includes('Basic')) -
            Number(CARD_DB[a].subtypes?.includes('Basic')),
        )[0];
      if (!energy || state.turnFlags.energyAttached) continue;
      if (!take({ type: 'AttachEnergy', player: me, cardId: energy, target: 'active' })) continue;
    }
    const found = entry();
    if (!found || board.pendingChoice || board.pendingSearch) continue;
    const attack: Action = { type: 'Attack', player: me, attackIndex: found.index };
    const usual =
      last.type === 'Attack'
        ? usableAttacks(state, me)
            .map((one) => attackOutcome(state, me, one))
            .reduce((a, b) => (compareOutcomes(b, a) > 0 ? b : a), { prizes: 0, damage: 0 })
        : { prizes: 0, damage: 0 };
    const value =
      name === DEVOLUTION
        ? playedPrizes(board, me, attack, answer)
        : usual.prizes === 0 && (settingUp(state, me) || usual.damage < 60)
          ? machineWorth(state, me, name)
          : 0;
    if (name === DEVOLUTION ? value > usual.prizes : value > 0) return steps[0] ?? attack;
  }
  return null;
}

const TURO = "Professor Turo's Scenario";
const PENNY = 'Penny';

/** What a heal to full is worth saving: a badly damaged Pokémon ex on the Bench, or an Active that falls next turn anyway. */
function scoopSlot(state: GameState, me: PlayerId, basicOnly: boolean): Slot | null {
  const { active, bench } = state.players[me];
  const mayGo = (pokemon: PokemonInPlay) =>
    (pokemon.card.prizeValue ?? 1) >= 2 &&
    pokemon.damageCounters * 10 * 2 >= (pokemon.card.hp ?? 0) &&
    (!basicOnly || !pokemon.card.evolvesFrom);
  if (
    active &&
    mayGo(active) &&
    bench.some(
      (pokemon) => hasEnergyToAttack(state, pokemon) || remainingHp(pokemon, state) >= 100,
    ) &&
    threatTo(state, me, active) >= remainingHp(active, state)
  )
    return 'active';
  const slot = bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(({ pokemon }) => mayGo(pokemon))
    .sort((a, b) => b.pokemon.damageCounters - a.pokemon.damageCounters)[0];
  return slot?.index ?? null;
}

/** Turo or Penny with the turn's Supporter still to play and no Prize to lose by it. */
function scoopStep(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  last: Action,
): Action | null {
  if (state.turnFlags.supporterPlayed) return null;
  for (const name of [TURO, PENNY]) {
    if (!tries(plan, name)) continue;
    const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === name);
    if (!cardId || !canPlayTrainer(state, me, cardId)) continue;
    const slot = scoopSlot(state, me, name === PENNY);
    if (slot === null || (slot === 'active' && last.type === 'Attack')) continue;
    return { type: 'UseTrainer', player: me, cardId };
  }
  return null;
}

/** Where Turo or Penny is aimed when it adds no Prize (see `tryChoice`). */
export function scoopChoice(state: GameState, me: PlayerId): number[] | null {
  const choice = state.pendingChoice;
  if (!choice || choice.player !== me || (choice.source !== TURO && choice.source !== PENNY))
    return null;
  const slot = scoopSlot({ ...state, pendingChoice: null }, me, choice.source === PENNY);
  const index = choice.options.findIndex((one) => one.kind === 'pokemon' && one.slot === slot);
  return index >= 0 ? [index] : null;
}

/** With the turn otherwise played and `last` its last move (an attack or the end): what goes before or in place of it. */
export function beforeTheEnd(
  state: GameState,
  me: PlayerId,
  last: Action,
  answer: Answer,
): Action | null {
  const plan = planFor(state, me);
  if (!plan?.tries || state.phase !== 'main') return null;
  const power =
    tries(plan, EMBRACE) && embracePower(state, me, plan) !== null ? embraceUse(state, me) : null;
  const move =
    power ?? scoopStep(state, me, plan, last) ?? machineStep(state, me, plan, last, answer);
  return move && !same(move, last) ? move : null;
}
