import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RIVALS } from './rivals';

/** Stands in for the worker: answers at once with the little thinking a test needs. */
vi.mock('./bot/journey.worker?worker', async () => {
  const { journeyAction } = await import('./bot/bot');
  const { QUICK } = await import('./bot/think');
  const little = { ...QUICK, worlds: 1, width: 2, nodes: 30, finalists: 1, replies: 0 };
  return {
    default: class {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      postMessage({ state, me }: { state: never; me: 'bot' }) {
        const data = journeyAction(state, me, little);
        setTimeout(() => this.onmessage?.({ data }), 0);
      }
      terminate() {}
    },
  };
});

describe('a Journey battle', () => {
  const stored = new Map<string, string>();
  beforeAll(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is played by the Journey bot, kept apart from the main game, resumed and paid for', async () => {
    const { resumeBattle, startBattle } = await import('./battle');
    const { useGameStore } = await import('../store/gameStore');
    const { useJourneyStore } = await import('./journeyStore');
    const { actingPlayer } = await import('../engine/acting');
    const { setupAction } = await import('./bot/bot');
    const { quickAnswer } = await import('./bot/think');
    const game = () => useGameStore.getState();
    const journey = () => useJourneyStore.getState();
    game().setAnimations(false);
    journey().start();
    const save = journey().save!;
    startBattle(RIVALS[0], save.decks[0]);
    expect(game().state.deckNames).toEqual({ player: 'battle-lucario', bot: 'rival-youngster' });
    // (The games are random, and one can be lost before that: then another is started.)
    const early = () => game().state.phase === 'game-over' && game().state.turnNumber < 5;

    // The player sets up, answers what is asked and passes, until the bot has had two turns.
    for (let i = 0; i < 3000 && game().state.turnNumber < 5; i += 1) {
      const { state, busy } = game();
      if (early()) {
        startBattle(RIVALS[0], save.decks[0]);
        continue;
      }
      if (state.phase === 'game-over') break;
      if (busy || (state.phase !== 'setup' && actingPlayer(state) === 'bot')) {
        await new Promise((done) => setTimeout(done, 5));
        continue;
      }
      const asked = state.pendingChoice || state.pendingSearch || state.phase === 'promotion';
      const action =
        state.phase === 'setup'
          ? setupAction(state, 'player')
          : asked
            ? quickAnswer(state, 'player')
            : { type: 'EndTurn' as const, player: 'player' as const };
      game().dispatch(action!);
    }
    expect(game().state.turnNumber).toBeGreaterThanOrEqual(5);
    expect(game().state.log.join('\n')).not.toMatch(/conceded/i);

    // Left and taken up again.
    game().setView('play');
    journey().readUnfinished();
    expect(journey().unfinished?.decks.journey).toBe('rival-youngster');
    expect(
      [...stored.keys()].filter((key) => key.startsWith('ptcg.') && /game/i.test(key)),
    ).toEqual(['ptcg.journeyGame.v1']);
    expect(resumeBattle()).toBe(true);
    expect(game().view).toBe('board');

    const { coins } = journey().save!;
    game().dispatch({ type: 'Concede', player: 'player' });
    expect(game().state.winner).toBe('bot');
    expect(journey().unfinished).toBeNull();
    expect(journey().save!.coins).toBe(coins);
    expect(journey().save!.results.at(-1)).toEqual({
      rival: 'rival-youngster',
      won: false,
      coins: 0,
      choose: false,
    });

    // A battle given up on the Journey's own screen isn't stored again by the board behind it.
    startBattle(RIVALS[0], save.decks[1]);
    journey().readUnfinished();
    journey().discardUnfinished();
    expect(stored.has('ptcg.journeyGame.v1')).toBe(false);
    expect(game().battleDecks).toBeNull();
  }, 30_000);
});
