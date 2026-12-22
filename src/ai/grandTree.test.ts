import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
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
const mon = (name: string) => makeMon(CARD_DB[named(name)], { turnPlayed: 0 });

function game(bench: string[]) {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'bot', mon('Solrock'));
  state = withBench(state, 'bot', bench.map(mon));
  state = withHand(state, 'bot', []);
  state = withBench(state, 'player', [mon('Solrock')]);
  state.players.bot.deck = [named('Hariyama'), named('Mega Lucario ex')];
  state.stadium = named('Grand Tree');
  state.stadiumOwner = 'player';
  return state;
}

describe('Grand Tree', () => {
  it('evolves Riolu, not Makuhita', () => {
    let state = game(['Makuhita', 'Riolu']);
    while (!state.players.bot.bench.some((p) => p.evolvedFrom.length)) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(state.players.bot.bench.map((p) => p.card.name)).toEqual([
      'Makuhita',
      'Mega Lucario ex',
    ]);
  });

  it('is left alone when only Makuhita could use it', () => {
    expect(chooseAction(game(['Makuhita']), 'bot').type).not.toBe('UseStadium');
    // Nor for a Basic with no Stage 1 in the deck, which may use it (the deck is private) but finds nothing.
    expect(chooseAction(game(['Lunatone']), 'bot').type).not.toBe('UseStadium');
  });

  it('is used on Makuhita when Hariyama then takes a Knock Out', () => {
    let state = game(['Riolu']);
    const energyCards = Array<string>(3).fill(named('Fighting Energy'));
    state = withActive(state, 'bot', { ...mon('Makuhita'), energyCards });
    state = withActive(state, 'player', { ...mon('Mega Lucario ex'), damageCounters: 15 });
    while (!state.players.bot.active!.evolvedFrom.length || state.pendingSearch) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(state.players.bot.active!.card.name).toBe('Hariyama');
    expect(chooseAction(state, 'bot').type).toBe('Attack');
  });

  it('is used first only when Hariyama takes more Prizes than the Knock Out already there', () => {
    // Makuhita can finish the 1-Prize Solrock as it is; only Hariyama can finish the Mega that Boss brings up.
    const energyCards = Array<string>(3).fill(named('Fighting Energy'));
    let state = game(['Lunatone']);
    state = withActive(state, 'bot', { ...mon('Makuhita'), energyCards });
    state = withHand(state, 'bot', [named("Boss's Orders")]);
    state = withActive(state, 'player', { ...mon('Solrock'), damageCounters: 10 });
    expect(chooseAction(state, 'bot').type).not.toBe('UseStadium');
    state = withBench(state, 'player', [{ ...mon('Mega Lucario ex'), damageCounters: 15 }]);
    expect(chooseAction(state, 'bot').type).toBe('UseStadium');
  });

  it('offers no from-hand Ability for Hariyama out of the deck', () => {
    let state = applyAction(game(['Makuhita']), { type: 'UseStadium', player: 'bot' });
    // Every Basic is offered (the deck is private), Solrock too.
    const makuhita = state.pendingChoice!.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === 0,
    );
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = applyAction(state, { type: 'ResolveChoice', player: 'bot', picks: [makuhita] });
    state = applyAction(state, { type: 'ResolveSearch', player: 'bot', picks: [0] });
    expect(state.players.bot.bench[0].card.name).toBe('Hariyama');
    expect(state.pendingConfirm).toBeNull();
  });
});
