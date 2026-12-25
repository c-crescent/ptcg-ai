import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, beginSearch } from './actions';
import { matchesFilter, searchChoices, searchLimits, sortChoices } from './search';
import { chooseSearchAction, runBotSearch } from '../ai/bot';
import { CARD_DB } from '../cards/data';
import { CARD_LIST } from '../cards/data';
import { mainState, withBench, makeMon, isBasicPokemon } from './testUtils';
import type { GameState, PendingSearch } from './types';

const energy = CARD_LIST.find(
  (card) => card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic'),
)!;
const basics = CARD_LIST.filter((card) => isBasicPokemon(card)).slice(0, 3);
const trainer = CARD_LIST.find((card) => card.supertype === 'Trainer')!;

/** A state whose player deck is exactly `deck` (top first). */
function withDeck(deck: string[]): GameState {
  const state = structuredClone(mainState('player'));
  state.players.player.deck = deck;
  state.players.player.hand = [];
  return state;
}

const search = (overrides: Partial<PendingSearch> = {}): PendingSearch => ({
  player: 'player',
  source: 'Test Search',
  scope: { kind: 'all' },
  filter: {},
  min: 0,
  max: 2,
  destination: 'hand',
  rest: 'shuffle',
  ...overrides,
});

function start(state: GameState, request: PendingSearch): GameState {
  const copy = structuredClone(state);
  beginSearch(copy, request);
  return copy;
}

const answer = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });

describe('card filters', () => {
  it('requires every set field to match', () => {
    expect(matchesFilter(energy, {})).toBe(true);
    expect(matchesFilter(energy, { supertype: 'Energy', subtype: 'Basic' })).toBe(true);
    expect(matchesFilter(energy, { supertype: 'Trainer' })).toBe(false);
    expect(matchesFilter(energy, { type: energy.provides })).toBe(true);
    expect(matchesFilter(energy, { name: 'Nope' })).toBe(false);
    expect(matchesFilter(undefined, {})).toBe(false);
  });
});

describe('search scope', () => {
  const deck = [basics[0].id, basics[1].id, energy.id, trainer.id, basics[2].id];
  const state = withDeck(deck);

  it('looks at the whole deck, the top N or the bottom N', () => {
    const indices = (scope: PendingSearch['scope']) =>
      searchChoices(state, search({ scope })).map((choice) => choice.index);
    expect(indices({ kind: 'all' })).toEqual([0, 1, 2, 3, 4]);
    expect(indices({ kind: 'top', count: 2 })).toEqual([0, 1]);
    expect(indices({ kind: 'bottom', count: 2 })).toEqual([3, 4]);
    expect(indices({ kind: 'top', count: 99 })).toEqual([0, 1, 2, 3, 4]);
    expect(indices({ kind: 'bottom', count: 0 })).toEqual([]);
  });

  it('marks valid and invalid cards, and limits picks to what is there', () => {
    const request = search({
      scope: { kind: 'top', count: 4 },
      filter: { supertype: 'Energy' },
      min: 1,
      max: 3,
    });
    const choices = searchChoices(state, request);
    expect(choices.map((choice) => choice.valid)).toEqual([false, false, true, false]);
    // Only one valid card exists, so "up to 3" is 1 and the minimum cannot exceed it.
    expect(searchLimits(state, request)).toEqual({ min: 1, max: 1 });
    expect(searchLimits(state, { ...request, filter: { name: 'Nobody' } })).toEqual({
      min: 0,
      max: 0,
    });
  });

  it('shows valid cards first; a whole-deck search sorts, a top look keeps deck order', () => {
    const whole = search({ filter: { supertype: 'Energy' } });
    const order = sortChoices(searchChoices(state, whole), whole).map((choice) => choice.valid);
    expect(order).toEqual([true, false, false, false, false]);

    const top = search({ scope: { kind: 'top', count: 5 }, filter: { supertype: 'Pokemon' } });
    const indices = sortChoices(searchChoices(state, top), top).map((choice) => choice.index);
    expect(indices).toEqual([0, 1, 4, 2, 3]); // valid in deck order, then the rest in deck order
  });
});

describe('resolving a search', () => {
  const deck = [basics[0].id, energy.id, basics[1].id, trainer.id, energy.id, basics[2].id];

  it('waits for the answer: nothing else can be done meanwhile', () => {
    const state = start(withDeck(deck), search());
    expect(state.pendingSearch).not.toBeNull();
    expect(applyAction(state, { type: 'EndTurn', player: 'player' })).toBe(state);
    expect(state.log.at(-1)).toContain('searches their deck (Test Search)');
  });

  it('takes the chosen cards to the hand and shuffles the deck', () => {
    const state = start(withDeck(deck), search({ filter: { supertype: 'Energy' } }));
    const after = answer(state, [1, 4]);
    const player = after.players.player;
    expect(player.hand).toEqual([energy.id, energy.id]);
    expect(player.deck).toHaveLength(4);
    expect([...player.deck].sort()).toEqual(
      [basics[0].id, basics[1].id, basics[2].id, trainer.id].sort(),
    );
    expect(after.pendingSearch).toBeNull();
    expect(after.log.join('\n')).toContain('shuffled their deck');
    // What went to the hand is not named in the log.
    expect(after.log.join('\n')).not.toContain(CARD_DB[energy.id].name);
  });

  it('rejects illegal answers and leaves the search pending', () => {
    const state = start(
      withDeck(deck),
      search({ filter: { supertype: 'Energy' }, min: 1, max: 1 }),
    );
    expect(answer(state, [0])).toBe(state); // not a valid card
    expect(answer(state, [1, 4])).toBe(state); // too many
    expect(answer(state, [])).toBe(state); // fewer than the minimum
    expect(answer(state, [1, 1])).toBe(state); // the same card twice
    expect(answer(state, [99])).toBe(state); // not in the deck
    expect(applyAction(state, { type: 'ResolveSearch', player: 'bot', picks: [1] })).toBe(state);
  });

  it('cannot reach cards outside a top / bottom window', () => {
    const request = search({ scope: { kind: 'top', count: 2 }, filter: {}, rest: 'keep', max: 1 });
    const state = start(withDeck(deck), request);
    expect(answer(state, [4])).toBe(state);
    const after = answer(state, [1]);
    expect(after.players.player.hand).toEqual([energy.id]);
    expect(after.players.player.deck[0]).toBe(basics[0].id); // 'keep': the rest stays in place
  });

  it('puts the cards that were looked at and not taken on the bottom', () => {
    const request = search({ scope: { kind: 'top', count: 3 }, rest: 'bottom', max: 1 });
    const after = answer(start(withDeck(deck), request), [1]);
    expect(after.players.player.hand).toEqual([energy.id]);
    expect(after.players.player.deck).toEqual([
      trainer.id,
      energy.id,
      basics[2].id,
      basics[0].id,
      basics[1].id,
    ]);
  });

  it('can take nothing when the minimum is 0 ("fail to find")', () => {
    const after = answer(start(withDeck(deck), search()), []);
    expect(after.players.player.hand).toEqual([]);
    expect(after.log.join('\n')).toContain('took no cards');
  });

  it('puts Basic Pokemon on the Bench up to the free spots, and names them in the log', () => {
    let state = withDeck([basics[0].id, trainer.id, basics[1].id, basics[2].id]);
    state = withBench(
      state,
      'player',
      Array.from({ length: 3 }, () => makeMon(basics[0])),
    );
    const request = search({ destination: 'bench', filter: {}, max: 3, rest: 'shuffle' });
    const started = start(state, request);
    // Trainers can't go to the Bench; 2 spots are free even though "up to 3" was asked.
    expect(searchLimits(started, request).max).toBe(2);
    expect(searchChoices(started, request).map((choice) => choice.valid)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(answer(started, [0, 2, 3])).toBe(started);
    const after = answer(started, [0, 2]);
    expect(after.players.player.bench).toHaveLength(5);
    expect(after.log.join('\n')).toContain(
      `took 2 cards to the Bench: ${basics[0].name}, ${basics[1].name}`,
    );
  });
});

describe('conceding', () => {
  it('ends the game with any prompt open, and a Knock Out still waiting for it changes nothing', () => {
    const state = start(withDeck([energy.id]), search());
    const [prompt, active] = [state.pendingSearch!, state.players.bot.active!];
    active.damageCounters = 100; // Knocked Out once the search is answered, with nothing on the Bench
    state.players.bot.bench = [];
    const pending: Partial<GameState>[] = [
      { pendingSearch: prompt },
      { pendingChoice: {} as GameState['pendingChoice'] },
      { pendingAttach: {} as GameState['pendingAttach'] },
      { pendingConfirm: {} as GameState['pendingConfirm'] },
    ];
    for (const open of pending) {
      const asked = { ...state, pendingSearch: null, ...open };
      const after = applyAction(asked, { type: 'Concede', player: 'player', reason: 'time' });
      expect(after).toMatchObject({ phase: 'game-over', winner: 'bot' });
      expect([after.pendingSearch, after.pendingChoice, after.pendingAttach, after.pendingConfirm]).toEqual([null, null, null, null]);
      expect(applyAction(after, { type: 'Concede', player: 'bot' })).toBe(after);
    }
  });
});

describe('the bot', () => {
  it('answers its own search at once, with valid cards only', () => {
    let state = structuredClone(mainState('player'));
    state.players.bot.deck = [trainer.id, energy.id, basics[0].id, energy.id];
    beginSearch(state, search({ player: 'bot', filter: { supertype: 'Energy' }, max: 2 }));
    expect(chooseSearchAction(state, 'player')).toBeNull();
    state = runBotSearch(state);
    expect(state.pendingSearch).toBeNull();
    expect(state.players.bot.hand.filter((id) => id === energy.id).length).toBeGreaterThanOrEqual(
      2,
    );
  });
});
