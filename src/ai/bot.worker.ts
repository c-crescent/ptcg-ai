import { chooseAction } from './bot';
import { loadPilot, withPilot } from './pilot/lead';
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
 * without the look-ahead (only the result shows), but with the decks' pilots. Answered with the winner's id.
 */
export interface OwedGameRequest {
  owed: OwedGame;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<BotRequest | OwedGameRequest>) => void) | null;
  postMessage: (value: unknown) => void;
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Answers once the nets of these decks are there, if they have any (pilot/lead.ts). */
function whenLoaded(decks: (string | undefined)[], answer: () => void): void {
  const loading = decks.map(loadPilot).filter((promise) => promise !== null);
  if (!loading.length) return answer();
  const loaded = Promise.all(loading).catch((error) =>
    console.error("A deck's net did not load.", error),
  );
  // (Answered from a timer, not in the promise: an error there would not reach the page, see botClient.ts.)
  void Promise.race([loaded, sleep(NET_MS)]).then(() => setTimeout(answer));
}

scope.onmessage = ({ data }) => {
  if ('owed' in data) {
    const { a, b, seed, chooser } = data.owed;
    whenLoaded([a.name, b.name], () =>
      scope.postMessage(withPilot(() => simulateGame(a, b, seed, chooser))),
    );
    return;
  }
  const { state, me } = data;
  whenLoaded([state.deckNames?.[me]], () =>
    scope.postMessage(asLiveGame(LOOKAHEAD_MS, () => chooseAction(state, me))),
  );
};
