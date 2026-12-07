import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';

/** The environment variables (no Node types in this project). */
export const env: Record<string, string | undefined> =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * Self-play harness for tuning one deck's strategy against another. Not part of `npm test`: the tune.*.test.ts
 * files run it only when TUNE=1 (e.g. `TUNE=1 TUNE_N=500 npx vitest run src/ai/tune`).
 * Half the games have the subject going first, half second; the seat (player/bot) alternates independently.
 */
export interface GameResult {
  seed: number;
  first: boolean;
  won: boolean | null; // null: no winner (tie or step limit)
  turns: number;
  myPrizesTaken: number;
  theirPrizesTaken: number;
  state: GameState;
}

const deckOf = (name: string) => {
  const found = OPPONENT_DECKS.find((d) => d.name === name);
  if (!found) throw new Error(`no deck ${name}`);
  return found.cards;
};

export function playGame(
  subject: string,
  opponent: string,
  index: number,
  baseSeed = 1000,
): GameResult {
  const first = index % 2 === 0;
  const seat: PlayerId = (index >> 1) % 2 === 0 ? 'player' : 'bot';
  const other: PlayerId = seat === 'player' ? 'bot' : 'player';
  const seed = baseSeed + index;
  const decks = { [seat]: deckOf(subject), [other]: deckOf(opponent) } as Record<
    PlayerId,
    string[]
  >;
  let state = createInitialState(seed, {
    playerDeck: decks.player,
    botDeck: decks.bot,
    deckNames: { [seat]: subject, [other]: opponent } as Partial<Record<PlayerId, string>>,
  });
  const winner = state.setup!.coinWinner;
  const goesFirst = first ? seat : other;
  state = applyAction(state, { type: 'ChooseFirst', player: winner, first: goesFirst });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
    const next = applyAction(state, chooseAction(state, actingPlayer(state)));
    if (next === state) throw new Error(`rejected action, seed ${seed}`);
    state = next;
  }
  const prizesTaken = (p: PlayerId) => 6 - state.players[p].prizes.length;
  return {
    seed,
    first,
    won: state.phase === 'game-over' && state.winner ? state.winner === seat : null,
    turns: state.turnNumber,
    myPrizesTaken: prizesTaken(seat),
    theirPrizesTaken: prizesTaken(other),
    state,
  };
}

export function sweep(subject: string, opponent: string, n: number, baseSeed = 1000) {
  const results = Array.from({ length: n }, (_, i) => playGame(subject, opponent, i, baseSeed));
  const rate = (rs: GameResult[]) => rs.filter((r) => r.won).length / Math.max(1, rs.length);
  const avg = (f: (r: GameResult) => number) => results.reduce((s, r) => s + f(r), 0) / n;
  const firsts = results.filter((r) => r.first);
  const seconds = results.filter((r) => !r.first);
  const summary = {
    vs: opponent,
    n,
    win: +(rate(results) * 100).toFixed(1),
    winFirst: +(rate(firsts) * 100).toFixed(1),
    winSecond: +(rate(seconds) * 100).toFixed(1),
    noResult: results.filter((r) => r.won === null).length,
    turns: +avg((r) => r.turns).toFixed(1),
    prizesFor: +avg((r) => r.myPrizesTaken).toFixed(2),
    prizesAgainst: +avg((r) => r.theirPrizesTaken).toFixed(2),
  };
  return { results, summary };
}
