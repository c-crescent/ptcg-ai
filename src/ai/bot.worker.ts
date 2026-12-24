import { chooseAction } from './bot';
import { asLiveGame } from './rollout';
import type { GameState, PlayerId } from '../engine/types';
import { simulateGame, type OwedGame } from '../tournament/bracket';

/** How long the look-ahead may keep the player waiting for one action: well inside `BOT_TIMEOUT_MS`. */
const LOOKAHEAD_MS = 3_000;

/** The bot's next action in a game (botClient.ts). */
interface BotRequest {
  state: GameState;
  me: PlayerId;
}

/**
 * A game of the tournament's other matches (tournamentStore.ts), in a worker of their own running this same script. Played
 * without the look-ahead: only the result shows. Answered with the winner's id.
 */
export interface OwedGameRequest {
  owed: OwedGame;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<BotRequest | OwedGameRequest>) => void) | null;
  postMessage: (value: unknown) => void;
};

scope.onmessage = ({ data }) => {
  scope.postMessage(
    'owed' in data
      ? simulateGame(data.owed.a, data.owed.b, data.owed.seed, data.owed.chooser)
      : asLiveGame(LOOKAHEAD_MS, () => chooseAction(data.state, data.me)),
  );
};
