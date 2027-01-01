import BotWorker from './bot.worker?worker';
import { chooseAction } from './bot';
import { asLiveGame } from './rollout';
import type { Action } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';

/** How long the worker may take over one action before it is given up on. */
export const BOT_TIMEOUT_MS = 10_000;

/** The action chosen here instead, when the worker can't: if the bot itself fails, it ends its turn. */
function fallbackAction(state: GameState, me: PlayerId): Action {
  try {
    // (Without the look-ahead: it would freeze the page.)
    return asLiveGame(0, () => chooseAction(state, me));
  } catch (error) {
    console.error('The bot could not choose an action; ending its turn.', error);
    return { type: 'EndTurn', player: me };
  }
}

/**
 * Asks a bot in a worker for its next action. The promise always resolves, so the bot's turn can't
 * hang: a worker that errors, can't be started or doesn't answer in time is thrown away (the next
 * request starts a new one) and `fallback` chooses the action on the main thread.
 *
 * Only one request is waited for at a time: a new one (a new game) drops the one before, whose
 * promise then never resolves.
 */
export function botClient(
  start: () => Worker,
  fallback: (state: GameState, me: PlayerId) => Action,
): (state: GameState, me: PlayerId) => Promise<Action> {
  let worker: Worker | null = null;
  /** Stops waiting for the request in progress, if there is one. */
  let abandonPending: (() => void) | null = null;
  return (state, me) => {
    abandonPending?.();
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stopWaiting = () => {
        clearTimeout(timer);
        abandonPending = null;
      };
      const fail = (reason: unknown) => {
        stopWaiting();
        console.error('The bot worker failed; choosing on the main thread instead.', reason);
        worker?.terminate();
        worker = null;
        resolve(fallback(state, me));
      };
      abandonPending = stopWaiting;
      try {
        worker ??= start();
        worker.onmessage = (event: MessageEvent<Action>) => {
          stopWaiting();
          resolve(event.data);
        };
        // A script that fails to load gives no message.
        worker.onerror = (event) => fail(event.message || 'the worker script did not load');
        worker.onmessageerror = () => fail('unreadable message');
        timer = setTimeout(() => fail('no answer in time'), BOT_TIMEOUT_MS);
        worker.postMessage({ state, me });
      } catch (error) {
        fail(error);
      }
    });
  };
}

/** The main game's bot. */
export const requestBotAction = botClient(() => new BotWorker(), fallbackAction);
