import { CARD_DB } from '../cards/data';
import { applyAction, canAttachEnergy, canEvolve, other, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { hasRuleBox, isBasicEnergy, isBasicPokemon } from '../engine/helpers';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { exp } from './exp';
import { threatCards } from './knowledge';
import { mayEvolve } from './moves';
import { planFor } from './plan';
import { purposesOf } from './situation';
import { threatNextTurn } from './threat';

/**
 * Playing around an attack that counts the bot's hand (Mega Froslass ex's Resentful Refrain: 50 for each card in
 * the opponent's hand; Chandelure's Mind Ruler). The bot sees their list, so it knows when one can come. The
 * "safe hand" is the most cards the bot's Active can end the turn holding and not be Knocked Out by it next turn
 * (`threatNextTurn`: their Pokemon in play, a Snorunt evolved, one Energy short). Before the turn ends the hand is
 * played down to it (`refrainDump`), when the cards that can go are enough; and a draw that would leave too many is
 * held (`refrainHoldsDraw`).
 * shortcut: only the Active is protected (a gust onto a low-HP Benched Pokemon isn't), and only Pokemon and basic
 * Energy are played down (no Items or Tools); the hand the opponent can make the bot draw (Iono-like cards) isn't
 * counted. Upgrade if Benched Pokemon are lost to a gust and Refrain.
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

const prizesLeft = (state: GameState, me: PlayerId) => state.players[other(me)].prizes.length;

/**
 * Before the turn's last move (the attack, or the end of the turn): a card played out of the hand, when the hand left
 * after it would let their hand attack Knock Out the Active and enough cards can go to bring it under. Not for a deck
 * whose own attack grows with its hand (Alakazam), nor when the attack wins.
 */
export function refrainDump(
  state: GameState,
  me: PlayerId,
  action: Action,
  energyTarget: (cardId: string) => 'active' | number,
): Action | null {
  if (action.type !== 'Attack' && action.type !== 'EndTurn') return null;
  if (state.phase !== 'main' || state.turn !== me || state.pendingAttach) return null;
  if (planFor(state, me)?.handAttack || !handPunished(state, me)) return null;
  const next = action.type === 'Attack' ? applyAction(state, action) : state;
  if (next.winner === me) return null;
  const active = next.players[me].active;
  if (!active) return null;
  const safe = safeHand(next, me, active);
  if (safe === null) return null;
  const excess = next.players[me].hand.length - safe;
  if (excess <= 0) return null;
  const moves = dumpMoves(state, me, energyTarget).filter((move) => {
    if (action.type !== 'Attack') return true;
    // (Not an evolution of the attacker, and nothing that makes the attack take fewer Prizes.)
    if (move.type === 'Evolve' && move.target === 'active') return false;
    return prizesLeft(applyAction(applyAction(state, move), action), me) <= prizesLeft(next, me);
  });
  if (moves.length < excess) return null;
  // Read last: a game where nothing above lets the hand matter plays as before.
  // Play the hand down before the turn ends so Resentful Refrain can't Knock Out the Active
  if (!exp('refrainDump')) return null;
  return moves[0];
}

/** The hand after this draw card is played, read from its text, or null when the text doesn't say. */
export function handAfterDraw(state: GameState, me: PlayerId, cardId: string): number | null {
  const text = CARD_DB[cardId].text ?? '';
  const left = state.players[me].hand.length - 1;
  const upTo = /draw cards until you have (\d+) cards/i.exec(text);
  if (upTo) return Math.max(left - (/only if you discard/i.test(text) ? 1 : 0), Number(upTo[1]));
  const fresh = /(shuffles? (?:their|your) hand|discard your hand)[^]*?draws? (\d+) cards/i.exec(text);
  if (fresh) return Number(fresh[2]);
  if (/for each card you discarded/i.test(text)) return null;
  const more = /draw (\d+) cards/i.exec(text) ?? /put (\d+) of them into your hand/i.exec(text);
  return more ? left + Number(more[1]) : null;
}

/**
 * A draw card held back: the hand can be played down under their hand attack now (see `refrainDump`), and after the
 * draw it couldn't be (a shuffle loses the cards that could go).
 */
export function refrainHoldsDraw(
  state: GameState,
  me: PlayerId,
  cardId: string,
  energyTarget: (cardId: string) => 'active' | number,
): boolean {
  const purposes = purposesOf(cardId);
  const shuffles = purposes.includes('shuffleDraw');
  if (!shuffles && !purposes.includes('draw')) return false;
  if (state.phase !== 'main' || state.turn !== me) return false;
  const side = state.players[me];
  if (!side.active || planFor(state, me)?.handAttack || !handPunished(state, me)) return false;
  const after = handAfterDraw(state, me, cardId);
  if (after === null) return false;
  const safe = safeHand(state, me, side.active);
  if (safe === null || after <= safe) return false;
  const dumps = dumpMoves(state, me, energyTarget).length;
  if (side.hand.length - dumps > safe || after - (shuffles ? 0 : dumps) <= safe) return false;
  // Hold a draw card that would leave too many cards for Resentful Refrain to Knock Out the Active
  return exp('refrainHoldDraw');
}
