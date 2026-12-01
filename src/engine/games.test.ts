import { describe, expect, it } from 'vitest';
import { applyAction, createInitialState, type Action } from './actions';
import { chooseAction, runBotSetup, actingPlayer } from '../ai/bot';
import { parseDeckList } from '../cards/decklist';
import { OPPONENT_DECKS } from '../opponents';
import sampleDeck from '../../docs/test-decks/sample.txt?raw';
import rayquazaDeck from '../opponents/decks/Mega Rayquaza.txt?raw';
import excadrillDeck from '../opponents/decks/Mega Excadrill.txt?raw';
import alakazamDeck from '../opponents/decks/Alakazam Dudunsparce.txt?raw';
import dragapultDeck from '../opponents/decks/Dragapult.txt?raw';

const decks = {
  sample: parseDeckList(sampleDeck),
  rayquaza: parseDeckList(rayquazaDeck),
  excadrill: parseDeckList(excadrillDeck),
  alakazam: parseDeckList(alakazamDeck),
  dragapult: parseDeckList(dragapultDeck),
};

describe('full bot-vs-bot games with real decks', () => {
  it('always finish, never pick a rejected action, and use evolution', () => {
    let evolutions = 0;
    let games = 0;
    const names = Object.keys(decks) as (keyof typeof decks)[];
    for (const a of names) {
      for (const b of names) {
        for (const seed of [1, 2, 3]) {
          let state = createInitialState(seed * 7 + games, {
            playerDeck: decks[a],
            botDeck: decks[b],
          });
          const winner = state.setup!.coinWinner;
          state = applyAction(state, { type: 'ChooseFirst', player: winner, first: winner });
          state = runBotSetup(runBotSetup(state, 'player'), 'bot');

          let steps = 0;
          while (state.phase !== 'game-over' && steps < 4000) {
            const action: Action = chooseAction(state, actingPlayer(state));
            const next = applyAction(state, action);
            expect(
              next,
              `${a} vs ${b} seed ${seed} step ${steps}: ${JSON.stringify(action)}`,
            ).not.toBe(state);
            if (action.type === 'Evolve') evolutions += 1;
            state = next;
            steps += 1;
          }
          expect(state.phase, `${a} vs ${b} seed ${seed}`).toBe('game-over');
          games += 1;
        }
      }
    }
    expect(games).toBe(names.length * names.length * 3);
    expect(evolutions).toBeGreaterThan(0);
  });
});

describe('bot-vs-bot games with every opponent deck', () => {
  // Catches an effect that leaves the bot with a question it can't answer.
  it('always finish without a rejected action', () => {
    OPPONENT_DECKS.forEach((deck, number) => {
      for (const seed of [1, 2, 3, 4]) {
        const other = OPPONENT_DECKS[(number + seed) % OPPONENT_DECKS.length];
        let state = createInitialState(seed * 101 + number, {
          playerDeck: deck.cards,
          botDeck: other.cards,
        });
        const winner = state.setup!.coinWinner;
        state = applyAction(state, { type: 'ChooseFirst', player: winner, first: winner });
        state = runBotSetup(runBotSetup(state, 'player'), 'bot');
        const label = `${deck.name} vs ${other.name} seed ${seed}`;
        for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
          const action = chooseAction(state, actingPlayer(state));
          const next = applyAction(state, action);
          expect(next, `${label} step ${steps}: ${JSON.stringify(action)}`).not.toBe(state);
          state = next;
        }
        expect(state.phase, label).toBe('game-over');
      }
    });
  });
});
