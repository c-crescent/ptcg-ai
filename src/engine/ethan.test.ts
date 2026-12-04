import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { CARD_DB } from '../cards/data';
import { botChoicePicks } from './effects';
import { searchChoices, searchLimits } from './search';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { GameState } from './types';

const fire = () => basicEnergyOf('Fire')!.id;
const mon = (name: string, overrides = {}) => makeMon(named(name), overrides);
/** The player's turn 4, with an empty hand and a sturdy opposing Active. */
const turnState = (): GameState => {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state.players.player.hand = [];
  state = withActive(state, 'bot', mon('Mega Lucario ex'));
  return withBench(state, 'bot', []);
};
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, name: string) =>
  act(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: state.players.player.active!.card.attacks!.findIndex((a) => a.name === name),
  });
const dealt = (state: GameState) => state.players.bot.active!.damageCounters * 10;
const adventure = () => named("Ethan's Adventure").id;

describe("Ethan's Typhlosion: Buddy Blast", () => {
  const typhlosion = () => mon("Ethan's Typhlosion", { energyCards: [fire()] });

  it('does 40, plus 60 for each Ethan’s Adventure in the discard pile', () => {
    // Mega Lucario ex is weak to nothing Fire: plain numbers.
    let state = withActive(turnState(), 'player', typhlosion());
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(40);
    state = structuredClone(state);
    state.players.player.discard = [adventure(), adventure(), named('Ultra Ball').id, adventure()];
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(220);
  });

  it('only counts its own discard pile', () => {
    const state = withActive(turnState(), 'player', typhlosion());
    state.players.bot.discard = [adventure(), adventure()];
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(40);
  });
});

describe("Ethan's Cyndaquil: Ember", () => {
  it('does 30 and discards the only Energy without asking', () => {
    const state = withActive(
      turnState(),
      'player',
      mon("Ethan's Cyndaquil", { energyCards: [fire()] }),
    );
    const done = attack(state, 'Ember');
    expect(dealt(done)).toBe(30);
    expect(done.pendingChoice).toBeNull();
    expect(done.players.player.discard).toContain(fire());
    expect(done.players.bot.active).not.toBeNull();
  });

  it('asks which Energy to discard when there are several; the turn passes after the answer', () => {
    const psychic = basicEnergyOf('Psychic')!.id;
    const state = withActive(
      turnState(),
      'player',
      mon("Ethan's Cyndaquil", { energyCards: [fire(), psychic] }),
    );
    const asked = attack(state, 'Ember');
    expect(asked.pendingChoice?.options).toHaveLength(2);
    expect(asked.turn).toBe('player');
    expect(botChoicePicks(asked, asked.pendingChoice!)).toHaveLength(1);
    const done = act(asked, { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(done.players.player.active?.energyCards ?? []).toEqual([fire()]);
    expect(done.players.player.discard).toContain(psychic);
    expect(done.turn).toBe('bot');
  });
});

describe("Ethan's Pichu: Zapping Draw", () => {
  it('does 30 and draws a card', () => {
    const state = withActive(turnState(), 'player', mon("Ethan's Pichu"));
    const top = state.players.player.deck[0];
    const done = attack(state, 'Zapping Draw');
    expect(dealt(done)).toBe(30);
    expect(done.players.player.hand).toEqual([top]);
  });
});

describe("Ethan's Quilava: Bonded by the Journey", () => {
  it('searches the deck for an Ethan’s Adventure only', () => {
    let state = withActive(turnState(), 'player', mon("Ethan's Quilava"));
    state.players.player.deck = [named('Ultra Ball').id, adventure(), fire()];
    state = act(state, { type: 'UseAbility', player: 'player', target: 'active', abilityIndex: 0 });
    const search = state.pendingSearch!;
    expect(
      searchChoices(state, search)
        .filter((c) => c.valid)
        .map((c) => c.cardId),
    ).toEqual([adventure()]);
    expect(searchLimits(state, search).max).toBe(1);
    const index = state.players.player.deck.indexOf(adventure());
    state = act(state, { type: 'ResolveSearch', player: 'player', picks: [index] });
    expect(state.players.player.hand).toEqual([adventure()]);
    // Once during your turn for this Quilava.
    expect(
      applyAction(state, {
        type: 'UseAbility',
        player: 'player',
        target: 'active',
        abilityIndex: 0,
      }),
    ).toBe(state);
  });
});

describe("Ethan's Adventure", () => {
  it('takes up to 3 of Ethan’s Pokémon and Basic Fire Energy, in any combination', () => {
    let state = turnState();
    const cyndaquil = named("Ethan's Cyndaquil").id;
    const ho = named("Ethan's Ho-Oh ex").id;
    const water = basicEnergyOf('Water')!.id;
    state.players.player.deck = [cyndaquil, named('Victini').id, fire(), water, ho, adventure()];
    state.players.player.hand = [adventure()];
    state = act(state, { type: 'UseTrainer', player: 'player', cardId: adventure() });
    const search = state.pendingSearch!;
    const valid = searchChoices(state, search)
      .filter((c) => c.valid)
      .map((c) => CARD_DB[c.cardId].name);
    expect(valid.sort()).toEqual(["Ethan's Cyndaquil", "Ethan's Ho-Oh ex", 'Fire Energy']);
    expect(searchLimits(state, search).max).toBe(3);
    const deck = state.players.player.deck;
    const picks = [cyndaquil, ho, fire()].map((id) => deck.indexOf(id));
    state = act(state, { type: 'ResolveSearch', player: 'player', picks });
    expect(state.players.player.hand.map((id) => CARD_DB[id].name).sort()).toEqual([
      "Ethan's Cyndaquil",
      "Ethan's Ho-Oh ex",
      'Fire Energy',
    ]);
    expect(state.players.player.discard).toContain(adventure());
  });
});

describe('Redeemable Ticket', () => {
  it('puts the Prize cards on the bottom and takes as many new ones from the top', () => {
    const state = turnState();
    const ticket = named('Redeemable Ticket').id;
    state.players.player.hand = [ticket];
    state.players.player.prizes = state.players.player.prizes.slice(0, 4);
    const before = state.players.player;
    const oldPrizes = before.prizes.slice();
    const top = before.deck.slice(0, 4);
    const deckSize = before.deck.length;
    const done = act(state, { type: 'UseTrainer', player: 'player', cardId: ticket });
    const after = done.players.player;
    expect(after.prizes).toEqual(top);
    expect(after.deck).toHaveLength(deckSize);
    expect(after.deck.slice(-4).sort()).toEqual(oldPrizes.sort());
    expect(after.discard).toContain(ticket);
  });
});

describe('Victory Cheer', () => {
  const typhlosion = () => mon("Ethan's Typhlosion", { energyCards: [fire()] });

  it('+10 for each Victini, to attacks by Evolution Fire Pokémon only', () => {
    let state = withActive(turnState(), 'player', typhlosion());
    state = withBench(state, 'player', [mon('Victini')]);
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(50);
    state = withBench(state, 'player', [mon('Victini'), mon('Victini')]);
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(60);
    // A Basic Fire Pokémon gets nothing.
    const basic = withActive(state, 'player', mon("Ethan's Cyndaquil", { energyCards: [fire()] }));
    expect(dealt(attack(basic, 'Ember'))).toBe(30);
  });

  it("doesn't help the opponent's Pokémon", () => {
    let state = withActive(turnState(), 'player', typhlosion());
    state = withBench(state, 'bot', [mon('Victini')]);
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(40);
  });
});

describe('Brave Bangle', () => {
  const bangle = () => named('Brave Bangle').id;

  it('+30 against an Active Pokémon ex, on a Pokémon without a Rule Box', () => {
    const state = withActive(
      turnState(),
      'player',
      mon("Ethan's Typhlosion", { energyCards: [fire()], tools: [bangle()] }),
    );
    expect(dealt(attack(state, 'Buddy Blast'))).toBe(70);
    const plain = withActive(state, 'bot', mon('Victini'));
    // No bonus against a Pokémon that isn't ex.
    expect(attack(plain, 'Buddy Blast').players.bot.active!.damageCounters).toBe(4);
  });

  it('nothing on a Pokémon with a Rule Box, or under Jamming Tower', () => {
    const ruleBox = withActive(
      turnState(),
      'player',
      mon('Fezandipiti ex', { energyCards: [fire(), fire(), fire()], tools: [bangle()] }),
    );
    // Cruel Arrow picks its target, so a stand-in attack on the same card.
    ruleBox.players.player.active!.card = {
      ...ruleBox.players.player.active!.card,
      attacks: [{ name: 'Hit', cost: [], damage: 50 }],
    };
    expect(dealt(attack(ruleBox, 'Hit'))).toBe(50);
    const jammed = withActive(
      turnState(),
      'player',
      mon("Ethan's Typhlosion", { energyCards: [fire()], tools: [bangle()] }),
    );
    jammed.stadium = named('Jamming Tower').id;
    jammed.stadiumOwner = 'bot';
    expect(dealt(attack(jammed, 'Buddy Blast'))).toBe(40);
  });
});
