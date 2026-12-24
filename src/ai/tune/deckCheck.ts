import { applyAction, createInitialState } from '../../engine/actions';
import { takeWhy } from '../why';
import { actionText, boardText, gameDecks, optionsFor, seating } from './gameReplay';
import { scanGame, type MisplayKind } from './misplays';
import { playTraced } from './record';

/**
 * One self-play game of a deck with the misplay checks run on it, for scripts/deck-checks.mjs: every flag of the deck
 * under test, won or lost, with its whole turn to read.
 */

export interface CheckedFlag {
  deck: string;
  opp: string;
  seed: number;
  game: number;
  move: number;
  turn: number;
  kind: MisplayKind;
  detail: string;
  /** The board at the start of the turn and its moves, with the bot's reasons. */
  text: string;
}

export { KINDS } from './misplays';

export function checkGame(deck: string, opp: string, game: number, seed: number): CheckedFlag[] {
  const { trace } = playTraced(deck, opp, game, seed);
  takeWhy();
  const decks = gameDecks(deck, opp, game);
  const options = optionsFor(decks);
  const { seat } = seating(game);
  const { flags } = scanGame(seed + game, options, trace.moves, seat);
  if (!flags.length) return [];

  // Every flagged turn as text, in one pass over the game.
  const texts = new Map<number, string>();
  const starts = new Set(flags.map((flag) => flag.turnStart));
  const marks = new Set(flags.map((flag) => flag.move));
  let state = createInitialState(seed + game, options);
  let at = -1;
  let key = '';
  let lines: string[] = [];
  const close = () => {
    if (at >= 0) texts.set(at, lines.join('\n'));
    at = -1;
  };
  trace.moves.forEach((action, m) => {
    const now = `${state.turn}:${state.turnNumber}`;
    if (at >= 0 && state.phase === 'main' && now !== key) close();
    if (starts.has(m)) {
      close();
      at = m;
      key = now;
      lines = [boardText(state, decks), ''];
    }
    if (at >= 0) {
      const why = trace.why?.[m];
      lines.push(
        `${m}. ${decks[action.player]}: ${actionText(state, action)}${marks.has(m) ? '  <-- flagged' : ''}` +
          (why ? `\n     why: ${why}` : ''),
      );
    }
    state = applyAction(state, action);
  });
  close();
  return flags.map(({ kind, move, turn, turnStart, detail }) => ({
    ...{ deck, opp, seed, game, move, turn, kind, detail },
    text: texts.get(turnStart) ?? '',
  }));
}
