import { botClient } from '../ai/botClient';
import { currentReplay, setOpponent, useGameStore } from '../store/gameStore';
import { BATTLE_DECKS } from './battleDecks';
import { journeyAction, setupAction } from './bot/bot';
import JourneyWorker from './bot/journey.worker?worker';
import { QUICK } from './bot/think';
import { useJourneyStore } from './journeyStore';
import type { Rival } from './rivals';
import type { JourneyDeck } from './save';

/**
 * A battle of the Journey on the main game's board, with the Journey's bot in the other seat. Loaded with the first battle
 * (BattleScreen.tsx): this is the one place in the Journey that uses the main game's store.
 */

/** When the worker can't answer: a short thought on the page itself, so that it doesn't freeze. */
const FALLBACK_MS = 400;
const choose = botClient(
  () => new JourneyWorker(),
  (state, me) => journeyAction(state, me, QUICK, performance.now() + FALLBACK_MS),
);

setOpponent({
  setup: (state) => setupAction(state, 'bot'),
  choose: (state) => choose(state, 'bot'),
});
// (The main game's testing aid, which may be on in this browser, isn't for battles that pay.)
useGameStore.setState({ showBotHand: false });

export function startBattle(rival: Rival, deck: JourneyDeck): void {
  // A Battle Deck nobody changed is one the bot has a game plan for: it knows what to expect.
  const known = BATTLE_DECKS.find(
    (one) => [...one.cards].sort().join() === [...deck.cards].sort().join(),
  );
  useGameStore
    .getState()
    .startBattle(
      deck.cards,
      rival.cards,
      rival.name,
      known?.id,
      undefined,
      deck.name,
      undefined,
      rival.id,
    );
}

export const resumeBattle = (): boolean => useGameStore.getState().resumeGame('journey');

/** Pays for the battle when it ends. */
useGameStore.subscribe(({ state, battleDecks }, previous) => {
  if (state === previous.state || state.phase !== 'game-over' || !state.winner || state.tie) return;
  if (!battleDecks?.journey) return;
  const { id, actions } = currentReplay();
  const last = actions.at(-1);
  useJourneyStore.getState().endBattle({
    game: id,
    rival: battleDecks.journey,
    won: state.winner === 'player',
    conceded: last?.type === 'Concede' && last.player === 'player',
  });
  useJourneyStore.getState().readUnfinished();
});

// The unfinished battle was given up or replaced by a backup's: the board's game must not be stored over it again.
useJourneyStore.subscribe(({ unfinished }, previous) => {
  if (unfinished === previous.unfinished) return;
  const game = useGameStore.getState();
  const mine = game.unfinished.journey;
  if (mine && mine.replay.seed !== unfinished?.replay.seed) game.discardGame('journey');
  useGameStore.setState((s) => ({ unfinished: { ...s.unfinished, journey: unfinished } }));
});
