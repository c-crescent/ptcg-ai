import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, canPlayTrainer, trainerUnavailableReason } from './actions';
import { halvesOf, isLegendaryStadium, legendaryHalf, otherHalfId } from './legendary';
import { abilitiesActive } from './passives';
import { chooseAction } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { advanceTo, mainState, makeMon, nextTurn, withActive, withHand } from './testUtils';
import type { GameState } from './types';

const halves = (name: string) =>
  CARD_LIST.filter((card) => card.name === name)
    .map((card) => card.id)
    .sort();
const [leftId, rightId] = halves('Legendary Pyroduct');

const turnState = (hand: string[]): GameState =>
  withHand(structuredClone(advanceTo(mainState('bot'), 4)), 'player', hand);
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });

describe('Legendary Stadium halves', () => {
  it('knows the pairs: the lower collector number is the left half', () => {
    expect([leftId, rightId]).toEqual(['DLR-94', 'DLR-95']);
    expect(legendaryHalf(leftId)).toBe('left');
    expect(legendaryHalf(rightId)).toBe('right');
    expect(otherHalfId(leftId)).toBe(rightId);
    expect(halvesOf(rightId)).toEqual([leftId, rightId]);
    // Summit and Trench are the same kind of card; ordinary Stadiums and other cards are not.
    for (const name of ['Legendary Summit', 'Legendary Trench']) {
      const [l, r] = halves(name);
      expect(isLegendaryStadium(CARD_DB[l]) && isLegendaryStadium(CARD_DB[r])).toBe(true);
      expect(halvesOf(r)).toEqual([l, r]);
    }
    const ordinary = CARD_LIST.find((c) => c.name === 'Jamming Tower')!;
    expect(isLegendaryStadium(ordinary)).toBe(false);
    expect(halvesOf(ordinary.id)).toBeNull();
  });
});

describe('playing a Legendary Stadium', () => {
  it('needs both halves in hand; one half alone cannot be played', () => {
    const alone = turnState([leftId, leftId]); // two copies of the same half
    expect(canPlayTrainer(alone, 'player', leftId)).toBe(false);
    expect(trainerUnavailableReason(alone, 'player', leftId)).toContain('both halves');
    expect(play(alone, leftId)).toBe(alone);
    const pair = turnState([rightId, leftId]);
    expect(canPlayTrainer(pair, 'player', leftId)).toBe(true);
    expect(canPlayTrainer(pair, 'player', rightId)).toBe(true);
  });

  it('playing either half plays both at once as ONE Stadium', () => {
    for (const clicked of [leftId, rightId]) {
      const state = play(turnState([leftId, 'SVE-2', rightId]), clicked);
      expect(state.stadium).toBe(leftId);
      expect(state.stadiumPartner).toBe(rightId);
      expect(state.stadiumOwner).toBe('player');
      expect(state.players.player.hand).toEqual(['SVE-2']);
      expect(state.log.at(-1)).toContain('both halves');
      expect(state.turnFlags.stadiumPlayed).toBe(true);
    }
  });

  it('counts as one Stadium: once per turn, and not again while it is in play', () => {
    let state = play(turnState([leftId, rightId, leftId, rightId]), leftId);
    expect(state.players.player.hand).toEqual([leftId, rightId]); // the second pair is untouched
    expect(trainerUnavailableReason(state, 'player', leftId)).toBe(
      'Already played a Stadium this turn',
    );
    state = nextTurn(nextTurn(state)); // the player's next turn
    expect(trainerUnavailableReason(state, 'player', leftId)).toContain(
      'same name is already in play',
    );
  });

  it("is replaced by another Stadium: both halves go to its owner's discard pile", () => {
    let state = play(turnState([leftId, rightId]), leftId);
    state = nextTurn(nextTurn(state));
    const other = CARD_LIST.find(
      (c) => c.name === 'Jamming Tower' && (c.subtypes ?? []).includes('Stadium'),
    )!;
    state = withHand(state, 'player', [other.id]);
    state = play(state, other.id);
    expect(state.stadium).toBe(other.id);
    expect(state.stadiumPartner).toBeNull();
    expect(state.players.player.discard).toEqual(expect.arrayContaining([leftId, rightId]));
  });

  it('Legendary Pyroduct still works once its pair is in play', () => {
    const state = play(turnState([leftId, rightId]), leftId);
    const metang = makeMon(CARD_LIST.find((c) => c.name === 'Metang')!);
    expect(abilitiesActive(state, metang)).toBe(false);
  });

  it('the bot plays the pair when it has both halves, and not with only one', () => {
    let bot = structuredClone(advanceTo(mainState('player'), 4)); // the bot's turn
    bot = withActive(
      withHand(bot, 'bot', [leftId, rightId]),
      'bot',
      makeMon(CARD_LIST.find((c) => c.name === 'Charcadet')!),
    );
    expect(chooseAction(bot, 'bot')).toMatchObject({
      type: 'UseTrainer',
      cardId: expect.stringMatching(/DLR-9[45]/),
    });
    const one = withHand(bot, 'bot', [leftId]);
    expect(chooseAction(one, 'bot').type).not.toBe('UseTrainer');
  });
});
