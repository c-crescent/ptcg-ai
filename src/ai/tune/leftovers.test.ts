import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { CARD_LIST } from '../../cards/data';
import { applyAction, type Action } from '../../engine/actions';
import { advanceTo, mainState, makeMon, withActive, withBench, withHand } from '../../engine/testUtils';
import type { GameState } from '../../engine/types';
import { suspects } from './leftovers';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;

function table(hand: string[], deck: string[], discard: string[] = []): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'bot', makeMon(named("Ethan's Quilava"), { turnPlayed: 0 }));
  state = withBench(state, 'bot', [makeMon(named('Drakloak'), { turnPlayed: 0 })]);
  state = withHand(state, 'bot', hand.map(id));
  state.players.bot.deck = deck.map(id);
  state.players.bot.discard = discard.map(id);
  return state;
}

/** The kinds still suspect at `end` (by default right after the move). */
const kinds = (before: GameState, action: Action, { end = (s: GameState) => s, searched = [] as string[] } = {}) => {
  const after = applyAction(before, action);
  expect(after, JSON.stringify(action)).not.toBe(before);
  return suspects(before, after, 'bot', action)
    .filter((found) => found.test(end(after), searched))
    .map((found) => found.kind);
};

describe('misplay checks: cards used for less than they do', () => {
  it('sees an Energy left by a search with picks to spare, unless one was attached', () => {
    const adventure = applyAction(table(["Ethan's Adventure"], ["Ethan's Typhlosion", 'Fire Energy', 'Dreepy']), {
      type: 'UseTrainer',
      player: 'bot',
      cardId: id("Ethan's Adventure"),
    });
    const take = (picks: number[]): Action => ({ type: 'ResolveSearch', player: 'bot', picks });
    expect(kinds(adventure, take([0]))).toEqual(['pickLeft']);
    expect(kinds(adventure, take([0, 1]))).toEqual([]);
    const attached = (s: GameState) => ({ ...s, turnFlags: { ...s.turnFlags, energyAttached: true } });
    expect(kinds(adventure, take([0]), { end: attached })).toEqual([]);
  });

  it('sees Sacred Ash for 1 or 2 Pokemon, unless a search then finds one', () => {
    const deck = Array.from({ length: 10 }, () => 'Fire Energy');
    const ash: Action = { type: 'UseTrainer', player: 'bot', cardId: id('Sacred Ash') };
    expect(kinds(table(['Sacred Ash'], deck, ['Victini']), ash)).toEqual(['fewReturned']);
    expect(kinds(table(['Sacred Ash'], deck, ['Victini']), ash, { searched: ['Victini'] })).toEqual([]);
    expect(kinds(table(['Sacred Ash'], deck, ['Victini', 'Shaymin', 'Dreepy']), ash)).toEqual([]);
  });

  it("sees a draw Ability take the deck's last card", () => {
    const recon: Action = { type: 'UseAbility', player: 'bot', target: 0, abilityIndex: 0 };
    const looked = applyAction(table([], ['Fire Energy']), recon);
    const take: Action = { type: 'ResolveSearch', player: 'bot', picks: [0] };
    expect(kinds(looked, take)).toEqual(['emptiedDeck']);
    expect(kinds(applyAction(table([], ['Fire Energy', 'Dreepy']), recon), take)).toEqual([]);
  });

  it('sees Night Stretcher take back a Basic that stays in the hand', () => {
    const choosing = applyAction(table(['Night Stretcher'], ['Fire Energy'], ['Dreepy', 'Fire Energy']), {
      type: 'UseTrainer',
      player: 'bot',
      cardId: id('Night Stretcher'),
    });
    const basic = choosing.pendingChoice!.options.findIndex(
      (option) => option.kind === 'discard' && choosing.players.bot.discard[option.index] === id('Dreepy'),
    );
    const take: Action = { type: 'ResolveChoice', player: 'bot', picks: [basic] };
    expect(kinds(choosing, take)).toEqual(['recoveredIdle']);
    const benched = (s: GameState) => applyAction(s, { type: 'PlayBasicToBench', player: 'bot', cardId: id('Dreepy') });
    expect(kinds(choosing, take, { end: benched })).toEqual([]);
    const drewAnother = (s: GameState) => withHand(benched(s), 'bot', [id('Dreepy')]);
    expect(kinds(choosing, take, { end: drewAnother })).toEqual([]);
  });

  it('sees Energy Recycler take fewer Energy than it could', () => {
    const energy = Array.from({ length: 6 }, () => 'Metal Energy');
    const asked = applyAction(table(['Energy Recycler'], ['Dreepy'], energy), {
      type: 'UseTrainer',
      player: 'bot',
      cardId: id('Energy Recycler'),
    });
    expect(kinds(asked, { type: 'ResolveChoice', player: 'bot', picks: [0] })).toEqual(['fewReturned']);
    expect(kinds(asked, { type: 'ResolveChoice', player: 'bot', picks: [0, 1, 2, 3, 4] })).toEqual([]);
  });

  it('sees a Pokemon evolve with its Ability still to use', () => {
    const deck = Array.from({ length: 10 }, () => 'Metal Energy');
    const before = withBench(table(['Metagross'], deck), 'bot', [makeMon(named('Metang'), { turnPlayed: 0 })]);
    const evolve: Action = { type: 'Evolve', player: 'bot', cardId: id('Metagross'), target: 0 };
    expect(kinds(before, evolve)).toEqual(['abilityLost']);
    let used = applyAction(before, { type: 'UseAbility', player: 'bot', target: 0, abilityIndex: 0 });
    used = applyAction(used, { type: 'FinishAttach', player: 'bot' });
    expect(kinds(used, evolve)).toEqual([]);
  });

  it('sees a second Special Red Card, and one into 2 cards', () => {
    const red: Action = { type: 'UseTrainer', player: 'bot', cardId: id('Special Red Card') };
    const before = table(['Special Red Card', 'Special Red Card'], ['Dreepy']);
    before.players.player.prizes = before.players.player.prizes.slice(0, 2);
    const facing = (n: number) => withHand(before, 'player', Array(n).fill(id('Dreepy')));
    expect(kinds(facing(6), red)).toEqual([]);
    expect(kinds(applyAction(facing(6), red), red)).toEqual(['redCardAgain']);
    expect(kinds(facing(2), red)).toEqual(['redCardAgain']);
  });

  it('sees Genesect ex benched with no Evolution left to find', () => {
    const bench: Action = { type: 'PlayBasicToBench', player: 'bot', cardId: id('Genesect ex') };
    expect(kinds(table(['Genesect ex'], ['Dreepy', 'Metal Energy']), bench)).toEqual(['emptySearcher']);
    expect(kinds(table(['Genesect ex'], ['Dreepy', 'Metang']), bench)).toEqual([]);
  });

  it('sees an Energy go to the Bench that the Active needed to attack', () => {
    const metal = (n: number) => Array(n).fill(id('Metal Energy')) as string[];
    const before = withActive(
      table(['Metal Energy'], ['Dreepy']),
      'bot',
      makeMon(named('Mega Excadrill ex'), { energyCards: metal(1), turnPlayed: 0 }),
    );
    const attach: Action = { type: 'AttachEnergy', player: 'bot', cardId: id('Metal Energy'), target: 0 };
    expect(kinds(before, attach)).toEqual(['attackUnpaid']);
    const armed = (s: GameState) =>
      withActive(s, 'bot', { ...s.players.bot.active!, energyCards: metal(2) });
    expect(kinds(before, attach, { end: armed })).toEqual([]);
  });

  it("sees Boss's Orders for a Pokemon that Cruel Arrow Knocks Out on the Bench", () => {
    const boss = (bench: string) => {
      let state = withActive(
        table(["Boss's Orders"], ['Dreepy']),
        'bot',
        makeMon(named('Fezandipiti ex'), { energyCards: Array(3).fill(id('Metal Energy')), turnPlayed: 0 }),
      );
      state = withBench(state, 'player', [makeMon(named(bench)), makeMon(named('Budew'))]);
      return applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: id("Boss's Orders") });
    };
    const pick: Action = { type: 'ResolveChoice', player: 'bot', picks: [0] };
    expect(kinds(boss('Drakloak'), pick)).toEqual(['gustUnneeded']);
    expect(kinds(boss('Dragapult ex'), pick)).toEqual([]);
    const tired = (s: GameState) => withActive(s, 'bot', { ...s.players.bot.active!, energyCards: [] });
    expect(kinds(boss('Drakloak'), pick, { end: tired })).toEqual([]);
  });
});
