import type { GameState, PlayerId } from '../../engine/types';
import { journeyAction } from './bot';
import { LIVE } from './think';

/** How long the bot may keep the player waiting for one action. */
const THINK_MS = 3_000;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<{ state: GameState; me: PlayerId }>) => void) | null;
  postMessage: (value: unknown) => void;
};

scope.onmessage = ({ data }) =>
  scope.postMessage(journeyAction(data.state, data.me, LIVE, performance.now() + THINK_MS));
