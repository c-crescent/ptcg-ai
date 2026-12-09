import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { planFor } from './plan';

/** The rules every deck follows, shown on a deck that plays without a plan of its own (Ethan's Typhlosion). */

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const mon = (name: string): PokemonInPlay => makeMon(named(name));
const dummy = (extra: Partial<CardDef> = {}): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp: 990,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
    ...extra,
  } as CardDef);

function game(hand: string[], bench: PokemonInPlay[], theirs: PokemonInPlay): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: "Ethan's Typhlosion" };
  state = withActive(state, 'bot', dummy());
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', [dummy()]);
  state.turnFlags.energyAttached = true;
  return state;
}
const id = (name: string) => named(name).id;
const plays = (state: GameState, name: string) => {
  const action = chooseAction(state, 'bot');
  return action.type === 'UseTrainer' && action.cardId === id(name);
};

describe('the general strategy, for a deck with no plan', () => {
  it('has none of its own', () => {
    expect(planFor(game([], [], dummy()), 'bot')).toBeNull();
  });

  it('plays Gravity Mountain against a Stage 2 in play, and not otherwise', () => {
    const stage2 = mon('Alakazam'); // (the card by its id: that is what the bot reads)
    expect(plays(game([id('Gravity Mountain')], [], stage2), 'Gravity Mountain')).toBe(true);
    expect(plays(game([id('Gravity Mountain')], [], dummy()), 'Gravity Mountain')).toBe(false);
  });

  it("plays Ciphermaniac's Codebreaking only with a draw to follow it, whichever draw it is", () => {
    const cipher = "Ciphermaniac's Codebreaking";
    expect(plays(game([id(cipher)], [], dummy()), cipher)).toBe(false);
    expect(plays(game([id(cipher)], [mon('Dudunsparce')], dummy()), cipher)).toBe(true);
  });

  it('holds a draw Ability back for the Supporter that stacks the deck for it', () => {
    const cipher = "Ciphermaniac's Codebreaking";
    const state = game([id(cipher)], [mon('Dudunsparce')], dummy());
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: id(cipher) });
  });
});
