import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { DECK_STRATEGIES } from '../strategy/decks';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { features } from '../evalModel';

export { FEATURE_NAMES } from '../evalModel';

/**
 * Training data for scripts/train-eval.mjs: one greedy self-play game between two decks that have their own bot plan,
 * with the features of the position at the start of every turn, for both players, and whether that player won.
 */
const PLANNED = [
  'Alakazam Dudunsparce',
  'Dragapult',
  'Mega Excadrill',
  'Mega Lucario',
  'N Zoroark',
];
export const MATCHUPS = PLANNED.flatMap((a) => PLANNED.map((b) => [a, b] as const)).filter(
  ([a, b]) =>
    DECK_STRATEGIES.some((d) => d.deck === a) && DECK_STRATEGIES.some((d) => d.deck === b),
);

export interface Sample {
  game: number;
  x: number[];
  y: 0 | 1;
}

const cards = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

export function collectGame(index: number, baseSeed: number): Sample[] {
  const [a, b] = MATCHUPS[index % MATCHUPS.length];
  let state: GameState = createInitialState(baseSeed + index, {
    playerDeck: cards(a),
    botDeck: cards(b),
    deckNames: { player: a, bot: b },
  });
  state = applyAction(state, {
    type: 'ChooseFirst',
    player: state.setup!.coinWinner,
    first: index % 2 ? 'bot' : 'player',
  });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  const seen: { x: Record<PlayerId, number[]> }[] = [];
  let lastKey = '';
  for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
    const key = `${state.turn}:${state.turnNumber}`;
    if (key !== lastKey && state.phase === 'main' && !state.pendingChoice && !state.pendingSearch) {
      lastKey = key;
      seen.push({ x: { player: features(state, 'player'), bot: features(state, 'bot') } });
    }
    const next = applyAction(state, chooseAction(state, actingPlayer(state)));
    if (next === state) throw new Error(`rejected action, game ${index}`);
    state = next;
  }
  const winner = state.winner;
  if (!winner) return [];
  return seen.flatMap(({ x }) =>
    (['player', 'bot'] as PlayerId[]).map((p) => ({
      game: index,
      x: x[p],
      y: (winner === p ? 1 : 0) as 0 | 1,
    })),
  );
}
