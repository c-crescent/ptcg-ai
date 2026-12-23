import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import { chooseAction } from './bot';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, energy = 0) =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(named('Grass Energy')) });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** What Celebi's Traverse Time takes for this deck against Mega Lucario, with these on the Bench and in hand. */
function found(deck: string, bench: string[], hand: string[], without: string[] = []): string[] {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: deck };
  state = withActive(state, 'bot', mon('Celebi', 1));
  state = withBench(
    state,
    'bot',
    bench.map((name) => mon(name)),
  );
  state = withHand(state, 'bot', hand.map(named));
  state.players.bot.deck = deckOf(deck).filter((id) => !without.includes(CARD_DB[id].name));
  state = withActive(state, 'player', mon('Mega Lucario ex'));
  state.deckLists = { player: deckOf('Mega Lucario'), bot: deckOf(deck) };
  state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: 0 });
  const search = chooseAction(state, 'bot');
  if (search.type !== 'ResolveSearch') throw new Error(search.type);
  expect(applyAction(state, search)).not.toBe(state);
  return search.picks.map((index) => CARD_DB[state.players.bot.deck[index]].name).sort();
}

describe('Traverse Time finishes a combo', () => {
  const HYDRAPPLE = 'Hydrapple Meganium';
  const OGERPON = 'Teal Mask Ogerpon ex';
  const FOREST = 'Forest of Vitality';

  it('takes the three cards a held one is missing, of whichever line it belongs to', () => {
    expect(found(HYDRAPPLE, [OGERPON], ['Bayleef'])).toEqual(['Chikorita', FOREST, 'Meganium']);
    expect(found(HYDRAPPLE, [OGERPON], ['Dipplin'])).toEqual(['Applin', FOREST, 'Hydrapple ex']);
    expect(found('Mega Venusaur', [OGERPON], ['Ivysaur'])).toEqual([
      'Bulbasaur',
      FOREST,
      'Mega Venusaur ex',
    ]);
  });

  it('finishes two lines when the picks reach', () => {
    expect(found(HYDRAPPLE, ['Bayleef', 'Dipplin'], [])).toEqual(
      expect.arrayContaining(['Hydrapple ex', 'Meganium']),
    );
  });

  it('turns to the other line when a piece of the first is gone', () => {
    expect(found(HYDRAPPLE, ['Chikorita'], [FOREST], ['Meganium'])).toEqual([
      'Applin',
      'Dipplin',
      'Hydrapple ex',
    ]);
  });
});
