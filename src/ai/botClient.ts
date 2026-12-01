import BotWorker from './bot.worker?worker';
import type { Action } from '../engine/actions';
import type { GameState, PlayerId } from '../engine/types';

let worker: Worker | null = null;

export function requestBotAction(state: GameState, me: PlayerId): Promise<Action> {
  if (!worker) worker = new BotWorker();
  const active = worker;
  return new Promise((resolve) => {
    active.onmessage = (event: MessageEvent<Action>) => resolve(event.data);
    active.postMessage({ state, me });
  });
}
