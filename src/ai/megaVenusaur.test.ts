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
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { celebiStep } from './solar';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const GRASS = named('Grass Energy');
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(GRASS) });
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

/** The bot's second turn with Mega Venusaur, the deck as in a game less what is held. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  theirs = mon('Teal Mask Ogerpon ex'),
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Venusaur' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  const rest = deckOf('Mega Venusaur').slice();
  for (const id of [...hand, active.card.id, ...bench.map((p) => p.card.id)]) {
    if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  }
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', []);
  state.deckLists = { player: deckOf('Dragapult'), bot: deckOf('Mega Venusaur') };
  return state;
}

const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);

describe('the Mega Venusaur plan', () => {
  it('searches with Traverse Time, not Solar Cutter, while Venusaur is not in play', () => {
    let state = game(mon('Celebi', 1), [mon('Bulbasaur'), mon('Teal Mask Ogerpon ex')], []);
    const action = chooseAction(state, 'bot');
    expect(action).toMatchObject({ type: 'Attack', attackIndex: 0 });
    state = applyAction(state, action);
    for (let i = 0; i < 4 && (state.pendingSearch || state.pendingChoice); i += 1) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(names(state.players.bot.hand)).toEqual(
      expect.arrayContaining(['Ivysaur', 'Mega Venusaur ex', 'Forest of Vitality']),
    );
  });

  it('takes Bulbasaur instead of Forest with no Bulbasaur to evolve', () => {
    let state = game(mon('Celebi', 1), [mon('Teal Mask Ogerpon ex')], []);
    state = applyAction(state, chooseAction(state, 'bot'));
    for (let i = 0; i < 4 && (state.pendingSearch || state.pendingChoice); i += 1) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(names(state.players.bot.hand).sort()).toEqual([
      'Bulbasaur',
      'Ivysaur',
      'Mega Venusaur ex',
    ]);
  });

  it('gives an Active Celebi its Grass Energy for Traverse Time', () => {
    let state = game(mon('Celebi'), [mon('Bulbasaur')], [GRASS]);
    for (let i = 0; i < 10 && !state.turnFlags.energyAttached && state.turn === 'bot'; i += 1) {
      state = applyAction(state, chooseAction(state, 'bot'));
    }
    expect(state.players.bot.active!.energyCards).toEqual([GRASS]);
  });

  it('brings Celebi up for Traverse Time before Venusaur, unless the Active Knocks Out', () => {
    let state = game(mon('Teal Mask Ogerpon ex', 1), [mon('Celebi')], [GRASS]);
    const steps = [];
    for (let i = 0; i < 12 && state.turn === 'bot' && state.phase === 'main'; i += 1) {
      const action = chooseAction(state, 'bot');
      steps.push(action);
      state = applyAction(state, action);
    }
    expect(steps.slice(0, 2)).toMatchObject([
      { type: 'AttachEnergy', target: 0 },
      { type: 'Retreat', benchIndex: 0 },
    ]);
    expect(steps).toContainEqual(expect.objectContaining({ type: 'Attack', attackIndex: 0 }));
    // 40 HP left: Ogerpon's Myriad Leaf Shower takes it, so Celebi stays put.
    const weak = makeMon(CARD_DB[named('Teal Mask Ogerpon ex')], { damageCounters: 17 });
    expect(
      celebiStep(game(mon('Teal Mask Ogerpon ex', 3), [mon('Celebi')], [GRASS], weak), 'bot'),
    ).toBeNull();
  });

  it('promotes Celebi before Venusaur is out, unless an Ogerpon Knocks Out next turn', () => {
    // As in an exported game: Phantom Dive left Celebi on 10 HP, and Regigigas went up with no Venusaur to power it.
    const promoted = (hand: string[], theirDamage: number) => {
      const bench = [
        mon('Celebi'),
        mon('Teal Mask Ogerpon ex', 1),
        mon('Teal Mask Ogerpon ex'),
        mon('Regigigas'),
      ];
      const dragapult = mon('Dragapult ex');
      dragapult.damageCounters = theirDamage;
      const state = game(mon('Teal Mask Ogerpon ex'), bench, hand, dragapult);
      state.players.bot.bench[0].damageCounters = 6;
      state.players.bot.active = null;
      state.phase = 'promotion';
      state.pendingPromotions = ['bot'];
      const action = chooseAction(state, 'bot');
      return action.type === 'Promote' ? bench[action.benchIndex].card.name : action.type;
    };
    expect(promoted([], 22)).toBe('Celebi');
    // 1 Energy, Teal Dance and the attachment make 3: Myriad Leaf Shower does 120 against 100 HP left.
    expect(promoted([GRASS, GRASS], 22)).toBe('Teal Mask Ogerpon ex');
    expect(promoted([GRASS, GRASS], 0)).toBe('Celebi');
  });

  it('scoops an Active Venusaur about to be Knocked Out, then attacks with the Tapu Bulu it charged', () => {
    const venusaur = mon('Mega Venusaur ex', 4);
    venusaur.damageCounters = 30;
    // 220 HP left: Tapu Bulu's Wood Hammer takes it once Solar Transfer gives it Venusaur's Energy.
    const lucario = makeMon(CARD_DB[named('Mega Lucario ex')], {
      energyCards: [named('Fighting Energy'), named('Fighting Energy')],
      damageCounters: 12,
    });
    let state = game(venusaur, [mon('Tapu Bulu', 2)], [named('Scoop Up Cyclone')], lucario);
    const steps: string[] = [];
    for (let i = 0; i < 20 && state.turn === 'bot' && !state.winner; i += 1) {
      const action = chooseAction(state, 'bot');
      steps.push(action.type);
      if (action.type === 'Attack') expect(state.players.bot.active!.card.name).toBe('Tapu Bulu');
      state = applyAction(state, action);
    }
    expect(steps).toEqual(expect.arrayContaining(['UseTrainer', 'Promote', 'Attack']));
    expect(names(state.players.bot.hand)).toContain('Mega Venusaur ex');
  });

  it('benches Regigigas once the opponent has a Drakloak', () => {
    const regi = named('Regigigas');
    const state = game(mon('Teal Mask Ogerpon ex'), [], [regi], mon('Drakloak'));
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'PlayBasicToBench', cardId: regi });
  });

  it('benches Bulbasaur with no Forest to evolve it at once', () => {
    const state = game(mon('Teal Mask Ogerpon ex'), [], [named('Bulbasaur')]);
    expect(chooseAction(state, 'bot')).toMatchObject({
      type: 'PlayBasicToBench',
      cardId: named('Bulbasaur'),
    });
  });
});
