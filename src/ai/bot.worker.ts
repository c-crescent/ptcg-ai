import { chooseAction } from './bot';
import type { GameState, PlayerId } from '../engine/types';

interface BotRequest {
  state: GameState;
  me: PlayerId;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<BotRequest>) => void) | null;
  postMessage: (value: unknown) => void;
};

scope.onmessage = (event) => {
  scope.postMessage(chooseAction(event.data.state, event.data.me));
};
