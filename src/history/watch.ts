import type { PlayerId } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import type { ReplayTimeline } from '../ui/replaySession';

/** Opens a recorded game on the board. A replay takes the place of the game there, so an unfinished one is asked about. */
export function watch(timeline: ReplayTimeline, side: PlayerId = 'player'): void {
  const { battleDecks, state, startReplay } = useGameStore.getState();
  const playing = battleDecks !== null && state.phase !== 'game-over';
  if (playing && !window.confirm('Watching a replay ends the game you are playing. Watch it anyway?')) return;
  startReplay(timeline, side);
}
