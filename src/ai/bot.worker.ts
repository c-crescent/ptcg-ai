import { chooseAction } from './bot';
import { loadPilot } from './pilot/lead';
import { asLiveGame } from './rollout';
import type { GameState, PlayerId } from '../engine/types';
import { simulateGame, type OwedGame } from '../tournament/bracket';

/** How long the look-ahead may keep the player waiting for one action: well inside `BOT_TIMEOUT_MS`. */
const LOOKAHEAD_MS = 3_000;
/** How long to wait for the deck's net (pilot/lead.ts) before playing a move without it. */
const NET_MS = 3_000;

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
  if ('owed' in data) {
    scope.postMessage(simulateGame(data.owed.a, data.owed.b, data.owed.seed, data.owed.chooser));
    return;
  }
  const answer = () =>
    scope.postMessage(asLiveGame(LOOKAHEAD_MS, () => chooseAction(data.state, data.me)));
  const loading = loadPilot(data.state.deckNames?.[data.me]);
  if (!loading) return answer();
  const loaded = loading.catch((error) => console.error("The deck's net did not load.", error));
  // (Answered from a timer, not in the promise: an error there would not reach the page, see botClient.ts.)
  void Promise.race([loaded, new Promise((done) => setTimeout(done, NET_MS))]).then(() =>
    setTimeout(answer),
  );
};
