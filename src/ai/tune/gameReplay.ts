import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';

/**
 * Plays a recorded game back (a self-play trace, a puzzle, an exported log's `Replay:` line) and says what its moves
 * were in card names. Used by the misplay scan, the digest (scripts/tune-digest.mjs) and the puzzles.
 */

/** The seat and turn order of self-play game `index`, as src/ai/tune/record.ts deals them. */
export function seating(index: number): { seat: PlayerId; other: PlayerId; first: boolean } {
  const seat: PlayerId = (index >> 1) % 2 === 0 ? 'player' : 'bot';
  return { seat, other: seat === 'player' ? 'bot' : 'player', first: index % 2 === 0 };
}

const deckCards = (name: string): string[] => {
  const deck = OPPONENT_DECKS.find((d) => d.name === name);
  if (!deck) throw new Error(`no deck named ${name}`);
  return deck.cards;
};

export type StartOptions = Parameters<typeof createInitialState>[1];

/** createInitialState's options for two decks by name, seated as given. */
export function optionsFor(decks: Record<PlayerId, string>): StartOptions {
  return {
    playerDeck: deckCards(decks.player),
    botDeck: deckCards(decks.bot),
    deckNames: { ...decks },
  };
}

/** The decks by seat of self-play game `index` (`deck` is the subject). */
export function gameDecks(deck: string, opp: string, index: number): Record<PlayerId, string> {
  const { seat, other } = seating(index);
  return { [seat]: deck, [other]: opp } as Record<PlayerId, string>;
}

/** The state after the first `count` moves (all of them when left out); throws on a move the engine rejects. */
export function replayMoves(
  seed: number,
  options: StartOptions,
  moves: Action[],
  count = moves.length,
): GameState {
  let state = createInitialState(seed, options);
  for (let i = 0; i < count; i += 1) {
    const next = applyAction(state, moves[i]);
    if (next === state)
      throw new Error(
        `move ${i} (${actionText(state, moves[i])}) is rejected: the engine has changed`,
      );
    state = next;
  }
  return state;
}

const name = (id: string | undefined) => (id ? (CARD_DB[id]?.name ?? id) : '?');

const slot = (state: GameState, player: PlayerId, target: 'active' | number | undefined) =>
  target === undefined
    ? undefined
    : target === 'active'
      ? state.players[player].active
      : state.players[player].bench[target];

/** A move in card names, for matching (see `matchesMove`) and for reading. */
export interface MoveDesc {
  type: Action['type'];
  player: PlayerId;
  /** The card played, attached, evolved into or benched. */
  card?: string;
  /** The attack's name. */
  attack?: string;
  /** The Pokemon it goes onto, retreats to or promotes. */
  to?: string;
  /** The cards a search or a choice took. */
  took?: string[];
}

export function describeMove(state: GameState, action: Action): MoveDesc {
  const desc: MoveDesc = { type: action.type, player: action.player };
  const me = action.player;
  if ('cardId' in action) desc.card = name(action.cardId);
  if ('target' in action && action.type !== 'ResolveAttach')
    desc.to = slot(state, me, action.target)?.card.name;
  if (action.type === 'Retreat' || action.type === 'Promote')
    desc.to = state.players[me].bench[action.benchIndex]?.card.name;
  if (action.type === 'Attack') {
    const source =
      action.benchSource !== undefined
        ? state.players[me].bench[action.benchSource]
        : state.players[me].active;
    desc.attack =
      source?.card.attacks?.[action.attackIndex]?.name ?? `attack ${action.attackIndex}`;
  }
  if (action.type === 'ResolveSearch')
    desc.took = action.picks.map((i) => name(state.players[me].deck[i]));
  if (action.type === 'ResolveChoice') {
    const options = state.pendingChoice?.options ?? [];
    desc.took = action.picks.map((i) => {
      const option = options[i];
      if (!option) return `#${i}`;
      if (option.kind === 'pokemon')
        return slot(state, option.owner, option.slot)?.card.name ?? '?';
      if (option.kind === 'mode') return option.label;
      return name(option.cardId);
    });
  }
  if (action.type === 'ResolveAttach') {
    desc.card = name(state.pendingAttach?.cards[action.card]);
    desc.to = slot(state, me, action.target)?.card.name;
  }
  return desc;
}

export function inPlayOf(state: GameState, player: PlayerId): PokemonInPlay[] {
  const side = state.players[player];
  return [side.active, ...side.bench].filter((p): p is PokemonInPlay => !!p);
}

export function actionText(state: GameState, action: Action): string {
  const d = describeMove(state, action);
  const parts: string[] = [d.type];
  if (d.attack) parts.push(d.attack);
  if (d.card) parts.push(d.card);
  if (d.to) parts.push(`-> ${d.to}`);
  if (d.took) parts.push(`[${d.took.join(', ')}]`);
  if (action.type === 'ResolveConfirm') parts.push(action.yes ? 'yes' : 'no');
  return parts.join(' ');
}

/**
 * A puzzle's answer: every field given must match the move (`took`: each name listed is among the cards taken).
 * `player` is never matched: the puzzle says whose move it is.
 */
export type MovePattern = Partial<Omit<MoveDesc, 'player'>>;

export function matchesMove(desc: MoveDesc, pattern: MovePattern): boolean {
  if (pattern.type && pattern.type !== desc.type) return false;
  for (const key of ['card', 'attack', 'to'] as const)
    if (pattern[key] !== undefined && pattern[key] !== desc[key]) return false;
  if (pattern.took) {
    const left = [...(desc.took ?? [])];
    for (const card of pattern.took) {
      const at = left.indexOf(card);
      if (at < 0) return false;
      left.splice(at, 1);
    }
  }
  return true;
}

const mon = (p: PokemonInPlay) => {
  const energy = p.energyCards.map((id) => name(id).replace(/ Energy$/, '')).join('+');
  const tools = p.tools.map(name).join('+');
  return `${p.card.name}${p.damageCounters ? ` [${p.damageCounters * 10}]` : ''}${energy ? ` {${energy}}` : ''}${tools ? ` <${tools}>` : ''}`;
};

/** The board, one side under the other, with the hands (the game is read after the fact: nothing is hidden). */
export function boardText(state: GameState, names: Record<PlayerId, string>): string {
  const stadium = state.stadium ? `stadium ${name(state.stadium)}` : 'no stadium';
  return [
    `turn ${state.turnNumber} (${names[state.turn]}), ${stadium}`,
    ...(['player', 'bot'] as const).map((id) => {
      const p = state.players[id];
      return [
        `${names[id]}: prizes ${p.prizes.length}, deck ${p.deck.length}, discard ${p.discard.length}`,
        `  active: ${p.active ? mon(p.active) : '-'}`,
        `  bench:  ${p.bench.map(mon).join(' | ') || '-'}`,
        `  hand: ${p.hand.map(name).join(', ')}`,
      ].join('\n');
    }),
  ].join('\n');
}
