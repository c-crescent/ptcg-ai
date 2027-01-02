import { expect } from 'vitest';
import { BOT_CARDS, CARD_DB } from '../cards/data';
import { mainState, makeMon, withActive, withHand } from '../engine/testUtils';
import { describe, it } from '../testGroup';
import { candyBrings } from './candy';
import type { DeckStrategy } from './strategy/types';

const named = (name: string) => BOT_CARDS.find((card) => card.name === name)!.id;

describe('a Stage 2 card that Rare Candy brings down (searchesForCandy)', () => {
  const plan: DeckStrategy = { deck: 'test', searchesForCandy: true };
  const candy = named('Rare Candy');
  const zard = named('Charizard ex');
  const board = (turnPlayed: number, hand: string[]) => {
    const state = { ...mainState('bot'), turnNumber: 5 };
    const charmander = makeMon(CARD_DB[named('Charmander')], { turnPlayed });
    return withHand(withActive(state, 'bot', charmander), 'bot', hand);
  };
  const brings = (state: ReturnType<typeof board>, p: DeckStrategy | null = plan) =>
    candyBrings({ ...state, turn: 'bot' }, 'bot', p, zard);

  it('counts as a card to play now', () => expect(brings(board(1, [candy]))).toBe(true));
  it('not without the Rare Candy', () => expect(brings(board(1, []))).toBe(false));
  it('not onto a Basic that came down this turn', () =>
    expect(brings(board(5, [candy]))).toBe(false));
  it('not past what the plan sets up', () =>
    expect(brings(board(1, [candy]), { ...plan, setUpAtMost: { 'Charizard ex': 0 } })).toBe(false));
  it('not for a plan without the field', () =>
    expect(brings(board(1, [candy]), { deck: 'test' })).toBe(false));
});
