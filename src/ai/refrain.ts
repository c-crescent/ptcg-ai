import { CARD_DB } from '../cards/data';
import {
  applyAction,
  canAttachEnergy,
  canAttachTool,
  canEvolve,
  other,
  type Action,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { hasRuleBox, isBasicEnergy, isBasicPokemon } from '../engine/helpers';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { matches } from './conditions';
import { threatCards } from './knowledge';
import { mayEvolve } from './moves';
import { hasEnergyToAttack, planFor } from './plan';
import { prizeValue } from './prizeMap';
import { threatNextTurn } from './threat';

/**
 * Playing around an attack that counts the bot's hand (Mega Froslass ex's Resentful Refrain: 50 for each card in
 * the opponent's hand; Chandelure's Mind Ruler). The bot sees their list, so it knows when one can come. The
 * "safe hand" is the most cards the bot's Active can end the turn holding and not be Knocked Out by it next turn
 * (`threatNextTurn`: their Pokemon in play, a Snorunt evolved, one Energy short). Before the turn ends the hand is
 * played down to it (`refrainDump`), when the cards that can go are enough. Against Mega Lopunny (300 paired games each):
 * Mega Lucario +1.3 ± 0.7, Mega Excadrill +1.3 ± 0.7, Dragapult -0.3 ± 0.3. (Also holding back a draw that would leave
 * too many cards lost: 0.0, 0.0 and -1.7 ± 1.0.)
 * Stadiums, Tools, Items, Pokemon ex and then Judge go too (`dumpLine`). The owner, 2026-12-25: a rule for every deck, but
 * only for an Active worth 2 or more Prizes, or the last ones they need. A 1-Prize Pokemon falls anyway: the hand stays.
 * shortcut: only the Active is protected (a gust onto a low-HP Benched Pokemon isn't); the hand the opponent can make
 * the bot draw (Iono-like cards) isn't counted. Upgrade if Benched Pokemon are lost to a gust and Refrain.
 */

const HAND_SCALED = /for each card in your opponent's hand/i;
/** No hand past this is looked at. */
const MOST = 15;

/** Whether a card the opponent can still have attacks for each card in the bot's hand. */
export function handPunished(state: GameState, me: PlayerId): boolean {
  return threatCards(state, me).some((card) =>
    (card.attacks ?? []).some((attack) => HAND_SCALED.test(attack.text ?? '')),
  );
}

const safeSizes = new WeakMap<GameState, Map<PokemonInPlay, number | null>>();

/**
 * The most cards the bot can hold at the end of the turn with `pokemon` Active and not have it Knocked Out next turn,
 * or null when the hand isn't what Knocks it Out (it falls with an empty hand too, or survives any hand).
 */
export function safeHand(state: GameState, me: PlayerId, pokemon: PokemonInPlay): number | null {
  let sizes = safeSizes.get(state);
  if (!sizes) safeSizes.set(state, (sizes = new Map()));
  if (sizes.has(pokemon)) return sizes.get(pokemon)!;
  const side = state.players[me];
  const hp = remainingHp(pokemon, state);
  const pad = side.hand.length > 0 ? side.hand : [pokemon.card.id];
  const withHand = (n: number): GameState => ({
    ...state,
    players: {
      ...state.players,
      [me]: { ...side, hand: Array.from({ length: n }, (_, i) => pad[i % pad.length]) },
    },
  });
  let found: number | null = null;
  for (let n = 0; n <= MOST; n++) {
    if (threatNextTurn(withHand(n), me, pokemon) < hp) continue;
    found = n === 0 ? null : n - 1;
    break;
  }
  sizes.set(pokemon, found);
  return found;
}

/**
 * The moves that each take one card out of the hand and cost little, in order: an evolution the plan allows (not one
 * that draws as it is played), a Basic without a Rule Box onto the Bench, the turn's attachment of a basic Energy.
 * `energyTarget` is where the bot puts a held Energy (bot.ts's `attachTarget`).
 */
export function dumpMoves(
  state: GameState,
  me: PlayerId,
  energyTarget: (cardId: string) => 'active' | number,
): Action[] {
  const side = state.players[me];
  const plan = planFor(state, me);
  const moves: Action[] = [];
  const spots: ('active' | number)[] = ['active', ...side.bench.map((_, index) => index)];
  const takesOne = (action: Action) => {
    const next = applyAction(state, action);
    return (
      next !== state &&
      !next.pendingSearch &&
      !next.pendingChoice &&
      !next.pendingConfirm &&
      next.players[me].hand.length === side.hand.length - 1
    );
  };
  const evolving = new Set<string>();
  for (const cardId of side.hand) {
    if (!CARD_DB[cardId].evolvesFrom || evolving.has(cardId)) continue;
    const target = spots.find(
      (spot) => canEvolve(state, me, cardId, spot) && (!plan || mayEvolve(state, me, plan, cardId, spot)),
    );
    const action: Action | null =
      target === undefined ? null : { type: 'Evolve', player: me, cardId, target };
    if (action && takesOne(action)) {
      evolving.add(cardId);
      moves.push(action);
    }
  }
  const room = side.benchLimit - side.bench.length;
  const basics = side.hand.filter(
    (id) => isBasicPokemon(CARD_DB[id]) && !hasRuleBox(CARD_DB[id]),
  );
  for (const cardId of basics.slice(0, Math.max(0, room))) {
    const action: Action = { type: 'PlayBasicToBench', player: me, cardId };
    if (takesOne(action)) moves.push(action);
  }
  const energy = state.turnFlags.energyAttached
    ? undefined
    : side.hand.find((id) => isBasicEnergy(id));
  if (energy) {
    const target = energyTarget(energy);
    const action: Action = { type: 'AttachEnergy', player: me, cardId: energy, target };
    if (canAttachEnergy(state, me, energy, target) && takesOne(action)) moves.push(action);
  }
  return moves;
}

/**
 * For a `playsHandDown: 'discards'` deck (Mega Rayquaza), more ways to a smaller hand, each with the cards it takes out:
 * Golden Flame's Fire, Blowtorch
 * and Ultra Ball with what they discard, then Judge, which leaves 4. None of them touches the attack.
 */
function costlyMoves(state: GameState, me: PlayerId): { move: Action; cards: number }[] {
  const { hand, active, bench, deck } = state.players[me];
  const found: { move: Action; cards: number }[] = [];
  const add = (move: Action, cards: number) => {
    if (cards > 0 && applyAction(state, move) !== state) found.push({ move, cards });
  };
  const fires = hand.filter((id) => CARD_DB[id].name === 'Fire Energy').length;
  [active, ...bench].forEach((pokemon, at) => {
    const abilityIndex = pokemon?.card.abilities?.findIndex((a) => a.name === 'Golden Flame') ?? -1;
    if (abilityIndex < 0 || !state.turnFlags.energyAttached) return;
    const target = at === 0 ? 'active' : at - 1;
    add({ type: 'UseAbility', player: me, target, abilityIndex }, Math.min(2, fires));
  });
  const play = (name: string, cards: number) => {
    const cardId = hand.find((id) => CARD_DB[id].name === name);
    if (cardId) add({ type: 'UseTrainer', player: me, cardId }, cards);
  };
  play('Blowtorch', 2);
  play('Ultra Ball', deck.length > 0 ? 2 : 0);
  play('Judge', hand.length - 1 - 4);
  return found;
}

/**
 * How many cards an attack's search (Talon Hunt) may take without the Active falling to their hand attack for them, or
 * null when it doesn't matter.
 */
export function roomInHand(state: GameState, me: PlayerId): number | null {
  const { active, hand } = state.players[me];
  if (!active || !handPunished(state, me)) return null;
  const safe = safeHand({ ...state, pendingSearch: null, playZone: null }, me, active);
  // (The attack's Prizes come after its search: with them in hand it was too many anyway, and Talon Hunt had taken nothing.
  // Mega Rayquaza vs Starmie Froslass seed 140001, turn 8.)
  const foe = state.players[other(me)].active;
  const prizes = foe && remainingHp(foe, state) <= 0 ? prizeValue(state, foe) : 0;
  const held = hand.length + prizes;
  return safe === null || held > safe ? null : safe - held;
}

const prizesLeft = (state: GameState, me: PlayerId) => state.players[other(me)].prizes.length;

/**
 * Before the turn's last move (the attack, or the end of the turn): a card played out of the hand, when the hand left
 * after it would let their hand attack Knock Out the Active and enough cards can go to bring it under. Not when the attack
 * wins, nor for a 1-Prize Active (unless it is the last Prize they need).
 */
export function refrainDump(
  state: GameState,
  me: PlayerId,
  action: Action,
  energyTarget: (cardId: string) => 'active' | number,
  settle: (state: GameState) => GameState | null = (at) => at,
): Action | null {
  if (action.type !== 'Attack' && action.type !== 'EndTurn') return null;
  if (state.phase !== 'main' || state.turn !== me || state.pendingAttach) return null;
  const plan = planFor(state, me);
  // (On their first turn nothing evolves: a Snorunt is no Mega Froslass ex yet.)
  if (state.turnNumber === 1 || !handPunished(state, me)) return null;
  const next = action.type === 'Attack' ? applyAction(state, action) : state;
  if (next.winner === me) return null;
  const active = next.players[me].active;
  if (!active) return null;
  const worth = prizeValue(next, active);
  if (worth < 2 && worth < next.players[other(me)].prizes.length) return null;
  const safe = safeHand(next, me, active);
  if (safe === null) return null;
  const excess = next.players[me].hand.length - safe;
  if (excess <= 0) return null;
  // (A hand that is also the deck's own damage, Powerful Hand: only what costs the attack nothing.)
  if (plan?.handAttack) return dumpLine(state, me, action, energyTarget, settle, safe);
  const moves = dumpMoves(state, me, energyTarget).filter((move) => {
    if (action.type !== 'Attack') return true;
    // (Not an evolution of the attacker, and nothing that makes the attack take fewer Prizes.)
    if (move.type === 'Evolve' && move.target === 'active') return false;
    return prizesLeft(applyAction(applyAction(state, move), action), me) <= prizesLeft(next, me);
  });
  if (moves.length >= excess) return moves[0];
  if (plan?.playsHandDown !== 'discards') return dumpLine(state, me, action, energyTarget, settle, safe);
  const more = costlyMoves(state, me);
  // (Judge alone leaves 4; the others add up.)
  const judge = more.find(({ move }) => move.type === 'UseTrainer' && CARD_DB[move.cardId].name === 'Judge');
  const rest = more.filter((way) => way !== judge);
  if (moves.length + rest.reduce((sum, way) => sum + way.cards, 0) >= excess)
    return moves[0] ?? rest[0].move;
  return judge && judge.cards >= excess ? judge.move : null;
}

const RESHUFFLES = ['Unfair Stamp', 'Judge'];

/** How many of the bot's Pokemon have the Energy to attack. */
const readyCount = (state: GameState, me: PlayerId): number =>
  [state.players[me].active, ...state.players[me].bench].filter(
    (pokemon) => pokemon && hasEnergyToAttack(state, pokemon),
  ).length;

/** The other cards that can go, once `dumpMoves` has nothing left, cheapest first. */
function moreDumps(state: GameState, me: PlayerId): Action[] {
  const { hand, active, bench } = state.players[me];
  const plan = planFor(state, me);
  // (An HP Tool the plan has rules for goes only where they name: Cynthia's Power Weight, never on Roserade. An Air Balloon
  // or a Binding Mochi may go on any Pokemon: kept to the rules, Ultra Ball discarded them instead.)
  const mayHold = (cardId: string, target: 'active' | number) => {
    if (!/\+\d+ HP/.test(CARD_DB[cardId].text ?? '')) return true;
    const rules = plan?.attach?.filter((rule) => rule.card && matches(plan, rule.card, cardId)) ?? [];
    const pokemon = target === 'active' ? active! : bench[target];
    return rules.length === 0 || rules.some((rule) => matches(plan!, rule.to, pokemon.card.id));
  };
  // (Nor an easier target on the Bench worth as much as the Active it protects: Crustle benched two Mega Kangaskhan ex. Not
  // for Basic Box, `playsHandDown`, whose Basics are nearly all Pokemon ex: its +2.5 was measured with them.)
  const worth = active && !plan?.playsHandDown ? prizeValue(state, active) : 9;
  const ids = [...new Set(hand)];
  const has = (id: string, subtype: string) => !!CARD_DB[id].subtypes?.includes(subtype);
  const trainer = (cardId: string): Action => ({ type: 'UseTrainer', player: me, cardId });
  const spots: ('active' | number)[] = ['active', ...bench.map((_, index) => index)];
  return [
    ...ids.filter((id) => has(id, 'Stadium')).map(trainer),
    ...ids
      .filter((id) => has(id, 'Tool'))
      .flatMap((cardId) =>
        spots
          .filter((target) => canAttachTool(state, me, cardId, target) && mayHold(cardId, target))
          .map((target): Action => ({ type: 'AttachTool', player: me, cardId, target })),
      ),
    ...ids.filter((id) => has(id, 'Item') && !RESHUFFLES.includes(CARD_DB[id].name)).map(trainer),
    ...ids
      .filter((id) => isBasicPokemon(CARD_DB[id]) && hasRuleBox(CARD_DB[id]))
      .filter((id) => (CARD_DB[id].prizeValue ?? 1) < worth)
      .sort((a, b) => (CARD_DB[a].prizeValue ?? 1) - (CARD_DB[b].prizeValue ?? 1))
      .map((cardId): Action => ({ type: 'PlayBasicToBench', player: me, cardId })),
    ...ids.filter((id) => RESHUFFLES.includes(CARD_DB[id].name)).map(trainer),
  ];
}

/** The first of the moves that bring the hand down to `safe` before `action`, or null when they can't. */
function dumpLine(
  state: GameState,
  me: PlayerId,
  action: Action,
  energyTarget: (cardId: string) => 'active' | number,
  settle: (state: GameState) => GameState | null,
  safe: number,
): Action | null {
  const then = (at: GameState) => (action.type === 'Attack' ? applyAction(at, action) : at);
  const goal = then(state);
  const left = (at: GameState) => at.players[other(me)].active;
  const hurt = (at: GameState) => left(at)?.damageCounters ?? 0;
  const keeps = (at: GameState) => {
    if (action.type !== 'Attack') return readyCount(at, me) >= readyCount(state, me);
    const next = then(at);
    if (next === at || prizesLeft(next, me) > prizesLeft(goal, me)) return false;
    return prizesLeft(next, me) < prizesLeft(goal, me) || hurt(next) >= hurt(goal);
  };
  let at = state;
  let first: Action | null = null;
  for (let step = 0; step < MOST; step++) {
    if (then(at).players[me].hand.length <= safe) return first;
    let found: GameState | null = null;
    for (const move of [...dumpMoves(at, me, energyTarget), ...moreDumps(at, me)]) {
      const played = applyAction(at, move);
      const next = played === at ? null : settle(played);
      if (!next || next.players[me].hand.length >= at.players[me].hand.length || !keeps(next))
        continue;
      found = next;
      first ??= move;
      break;
    }
    if (!found) return null;
    at = found;
  }
  return null;
}
