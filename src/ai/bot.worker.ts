import { chooseAction } from './bot';
import { asLiveGame } from './rollout';
import type { GameState, PlayerId } from '../engine/types';
import { simulateOthers, type Tournament } from '../tournament/bracket';

/** How long the look-ahead may keep the player waiting for one action: well inside `BOT_TIMEOUT_MS`. */
const LOOKAHEAD_MS = 3_000;

/** The bot's next action in a game (botClient.ts). */
interface BotRequest {
  state: GameState;
  me: PlayerId;
}

/**
 * The tournament's matches with no board (tournamentStore.ts), in a worker of their own running this same script. Played
 * without the look-ahead: whole games, of which only the result shows.
 */
export interface OthersRequest {
  tournament: Tournament;
  decided: boolean;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<BotRequest | OthersRequest>) => void) | null;
  postMessage: (value: unknown) => void;
};

scope.onmessage = ({ data }) => {
  scope.postMessage(
    'tournament' in data
      ? simulateOthers(data.tournament, data.decided)
      : asLiveGame(LOOKAHEAD_MS, () => chooseAction(data.state, data.me)),
  );
};
