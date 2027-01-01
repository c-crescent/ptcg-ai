import { expect } from 'vitest';
import { ASC_ONLY_CARDS, CARD_DB } from '../../cards/data';
import { describe, it } from '../../testGroup';
import { applyAction, type Action } from '../actions';
import { effectiveHp } from '../passives';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';

/** The cards only the ASC format's decks have. */

const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const idOf = (name: string) => ASC_ONLY_CARDS.find((card) => card.name === name)!.id;
const plain = {
  id: cardNamed('Lechonk', 'Collect').id,
  name: 'Lechonk',
  supertype: 'Pokemon',
  subtypes: ['Basic'],
  type: 'Colorless',
  hp: 990,
  retreat: 2,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
} as unknown as CardDef;
const mon = (overrides: Partial<PokemonInPlay> = {}, card: Partial<CardDef> = {}) =>
  makeMon({ ...plain, ...card }, overrides);

/** The player's turn 2 by default, `active` against a plain 990 HP Pokémon; both have one more on the Bench. */
function game(
  active: PokemonInPlay,
  { foe = mon(), bench = [mon()], foeBench = [mon()], turn = 4 } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), turn));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', foe);
  return withBench(state, 'bot', foeBench);
}
const act = (state: GameState, action: object): GameState => {
  const next = applyAction(state, action as Action);
  expect(next, JSON.stringify(action)).not.toBe(state);
  return next;
};
const user = (key: string, overrides: Partial<PokemonInPlay> = {}): PokemonInPlay => {
  const [name, attackName] = key.split('|');
  const card = cardNamed(name, attackName);
  const { cost } = card.attacks!.find((one) => one.name === attackName)!;
  return makeMon(card, { energyCards: energyFor(cost), ...overrides });
};
const attack = (state: GameState, name: string, more: object = {}): GameState => {
  const at = state.players[state.turn].active!.card.attacks!.findIndex((one) => one.name === name);
  return act(state, { type: 'Attack', player: state.turn, attackIndex: at, ...more });
};
/** The attack of the Active's Technical Machine, listed after its own. */
const machine = (state: GameState): GameState =>
  act(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: state.players.player.active!.card.attacks!.length,
  });
const answer = (state: GameState, ...picks: number[]): GameState =>
  act(state, { type: 'ResolveChoice', player: state.pendingChoice!.player, picks });
const search = (state: GameState, ...picks: number[]): GameState =>
  act(state, { type: 'ResolveSearch', player: 'player', picks });
const ability = (state: GameState, target: 'active' | number = 'active'): GameState =>
  act(state, { type: 'UseAbility', player: 'player', target, abilityIndex: 0 });
const play = (state: GameState, name: string): GameState => {
  state.players.player.hand.push(idOf(name));
  return act(state, { type: 'UseTrainer', player: 'player', cardId: idOf(name) });
};
const refused = (state: GameState, name: string): void => {
  state.players.player.hand.push(idOf(name));
  const action = { type: 'UseTrainer', player: 'player', cardId: idOf(name) } as Action;
  expect(applyAction(state, action), name).toBe(state);
};
const side = (state: GameState, id: PlayerId = 'player') => state.players[id];
const damage = (pokemon: PokemonInPlay | null) => (pokemon?.damageCounters ?? 0) * 10;

describe('ASC cards: attacks', () => {
  it('damage that counts something', () => {
    const charizard = user('Charizard ex|Burning Darkness');
    let state = game(charizard);
    side(state, 'bot').prizes = side(state, 'bot').prizes.slice(0, 4);
    expect(damage(side(attack(state, 'Burning Darkness'), 'bot').active)).toBe(240);

    state = attack(
      game(user('Scream Tail|Roaring Scream', { damageCounters: 5 })),
      'Roaring Scream',
    );
    state = answer(state, 1);
    expect(damage(side(state, 'bot').bench[0])).toBe(100);

    state = game(user('Gholdengo ex|Make It Rain'));
    side(state).hand = [energy('Metal'), energy('Fire'), energy('Fire'), idOf('Iono')];
    state = attack(state, 'Make It Rain');
    expect(state.pendingChoice!.options).toHaveLength(3);
    state = answer(state, 0, 2);
    expect(damage(side(state, 'bot').active)).toBe(100);
    expect(side(state).hand).toHaveLength(2);

    // No bonus with nothing Knocked Out.
    state = game(user('Chi-Yu|Megafire of Envy'));
    const printed = side(state).active!.card.attacks!.find(
      (one) => one.name === 'Megafire of Envy',
    )!;
    expect(damage(side(attack(state, 'Megafire of Envy'), 'bot').active)).toBe(printed.damage);
  });

  it('Iron Hands ex takes 1 more Prize', () => {
    const state = game(user('Iron Hands ex|Amp You Very Much'), { foe: mon({}, { hp: 60 }) });
    const before = side(state).prizes.length;
    expect(side(attack(state, 'Amp You Very Much')).prizes).toHaveLength(before - 2);
  });

  it('Genome Hacking copies, Refrigerated Stream holds an Evolution', () => {
    let state = attack(
      game(user('Mew ex|Genome Hacking'), { foe: makeMon(cardNamed('Raging Bolt ex')) }),
      'Genome Hacking',
    );
    // (Burst Roar: discard the hand and draw 6.)
    state = answer(state, 0);
    expect(side(state).hand).toHaveLength(6);
    for (const evolved of [true, false]) {
      const foe = mon({}, evolved ? { subtypes: ['Stage 1'], evolvesFrom: 'Pidgey' } : {});
      const held = attack(
        game(user('Iron Bundle|Refrigerated Stream'), { foe }),
        'Refrigerated Stream',
      );
      const hit = applyAction(held, { type: 'Attack', player: 'bot', attackIndex: 0 } as Action);
      expect(hit === held).toBe(evolved);
    }
  });

  it('discards Stadiums, attaches Energy, fills the Bench', () => {
    for (const [key, more] of [
      ['Charmander|Blazing Destruction', {}],
      ['Pidgeot ex|Blustery Wind', { addon: true }],
    ] as const) {
      const state = game(user(key));
      state.stadium = idOf('Artazon');
      state.stadiumOwner = 'bot';
      expect(attack(state, key.split('|')[1], more).stadium, key).toBeNull();
    }
    const kept = game(user('Pidgeot ex|Blustery Wind'));
    kept.stadium = idOf('Artazon');
    kept.stadiumOwner = 'bot';
    expect(attack(kept, 'Blustery Wind').stadium).not.toBeNull();

    let state = game(user('Chi-Yu|Flare Bringer'));
    side(state).discard = [energy('Fire'), energy('Water'), energy('Fire')];
    state = answer(attack(state, 'Flare Bringer'), 1);
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = answer(state, 0, 1);
    expect(side(state).bench[0].energyCards).toEqual([energy('Fire'), energy('Fire')]);
    expect(side(state).discard).toEqual([energy('Water')]);

    state = game(user('Pidgey|Call for Family'));
    side(state).deck.unshift(cardNamed('Ralts').id, cardNamed('Kirlia').id, cardNamed('Ditto').id);
    state = search(attack(state, 'Call for Family'), 0, 2);
    expect(side(state).bench).toHaveLength(3);
  });
});

describe('ASC cards: Technical Machines', () => {
  const holder = (name: string, cost: EnergyType[]) =>
    mon({ tools: [idOf(`Technical Machine: ${name}`)], energyCards: energyFor(cost) });

  it('Evolution evolves 2 Benched Pokémon, on a first turn too, and is discarded', () => {
    const ralts = () => makeMon(cardNamed('Ralts'), { turnPlayed: 2 } as Partial<PokemonInPlay>);
    let state = game(holder('Evolution', ['Colorless']), {
      bench: [ralts(), mon(), ralts()],
      turn: 2,
    });
    side(state).deck.unshift(cardNamed('Kirlia').id, cardNamed('Kirlia').id);
    state = answer(machine(state), 0, 2);
    state = search(state, 0);
    state = search(state, 0);
    expect(side(state).bench.map((one) => one.card.name)).toEqual(['Kirlia', 'Lechonk', 'Kirlia']);
    expect(side(state).active!.tools).toEqual([]);
    expect(side(state).discard).toContain(idOf('Technical Machine: Evolution'));
    expect(state.turn).toBe('bot');
  });

  it('Devolution devolves, Turbo Energize attaches; unused ones go too', () => {
    const kirlia = makeMon(cardNamed('Kirlia'), { evolvedFrom: [cardNamed('Ralts').id] });
    let state = machine(game(holder('Devolution', ['Colorless']), { foeBench: [kirlia] }));
    expect(side(state, 'bot').bench[0].card.name).toBe('Ralts');
    expect(side(state, 'bot').hand).toContain(cardNamed('Kirlia').id);

    state = game(holder('Turbo Energize', ['Colorless']));
    side(state).deck.unshift(energy('Darkness'), energy('Darkness'));
    state = search(machine(state), 0, 1);
    while (state.pendingAttach)
      state = act(state, {
        type: 'ResolveAttach',
        player: 'player',
        card: state.pendingAttach.used.length,
        target: 0,
      });
    expect(side(state).bench[0].energyCards).toHaveLength(2);

    state = act(game(holder('Devolution', [])), { type: 'EndTurn', player: 'player' });
    expect(side(state).active!.tools).toEqual([]);
  });
});

describe('ASC cards: Trainers and Energy', () => {
  it('Iono and the two cards that gust', () => {
    let state = game(mon());
    side(state).prizes = side(state).prizes.slice(0, 2);
    side(state).hand = [energy('Fire')];
    side(state, 'bot').hand = [energy('Water'), energy('Grass')];
    refused(structuredClone(game(mon(), { foeBench: [] })), 'Counter Catcher');
    refused(structuredClone(state), 'Counter Catcher');
    state = play(state, 'Iono');
    expect(side(state).hand).toHaveLength(2);
    expect(side(state, 'bot').hand).toHaveLength(6);
    expect(side(state).deck.at(-1)).toBe(energy('Fire'));

    state = game(mon(), { foeBench: [mon(), mon({}, { name: 'Target' })] });
    side(state, 'bot').prizes = side(state, 'bot').prizes.slice(0, 5);
    state = answer(play(state, 'Counter Catcher'), 1);
    expect(side(state, 'bot').active!.card.name).toBe('Target');

    // (The opponent chooses, and Iron Bundle goes.)
    state = game(mon(), {
      bench: [makeMon(cardNamed('Iron Bundle'))],
      foeBench: [mon(), mon({}, { name: 'Target' })],
    });
    state = ability(state, 0);
    expect(state.pendingChoice!.player).toBe('bot');
    state = answer(state, 1);
    expect(side(state, 'bot').active!.card.name).toBe('Target');
    expect(side(state).discard).toContain(cardNamed('Iron Bundle').id);
  });

  it("Professor Turo's Scenario: the Pokémon to the hand, the rest discarded", () => {
    const kirlia = cardNamed('Kirlia').id;
    const gardevoir = makeMon(cardNamed('Gardevoir ex'), {
      evolvedFrom: [cardNamed('Ralts').id, kirlia],
      energyCards: [energy('Psychic')],
      tools: [idOf('Bravery Charm')],
    });
    let state = game(mon(), { bench: [gardevoir] });
    side(state).hand = [];
    state = answer(play(state, "Professor Turo's Scenario"), 1);
    expect([...side(state).hand].sort()).toEqual(
      [cardNamed('Gardevoir ex').id, cardNamed('Ralts').id, kirlia].sort(),
    );
    expect(side(state).discard).toEqual(
      expect.arrayContaining([energy('Psychic'), idOf('Bravery Charm')]),
    );
    expect(side(state).bench).toHaveLength(0);
  });

  it("Professor Sada's Vitality powers 2 Ancient Pokémon and draws 3", () => {
    const bolt = () => makeMon(cardNamed('Raging Bolt ex'));
    let state = game(bolt(), { bench: [mon(), bolt()] });
    refused(structuredClone(state), "Professor Sada's Vitality");
    side(state).discard = [energy('Lightning'), energy('Fighting')];
    side(state).hand = [];
    state = play(state, "Professor Sada's Vitality");
    expect(state.pendingChoice!.options).toHaveLength(2);
    // (The last Energy has no other Pokémon to go to: no question.)
    state = answer(answer(state, 0, 1), 1);
    expect(side(state).active!.energyCards).toEqual([energy('Fighting')]);
    expect(side(state).bench[1].energyCards).toEqual([energy('Lightning')]);
    expect(side(state).hand).toHaveLength(3);
  });

  it('Energy from the deck and the discard pile', () => {
    let state = game(mon());
    side(state).hand = [idOf('Iono')];
    side(state).deck.unshift(energy('Fire'), energy('Water'));
    state = search(play(state, 'Earthen Vessel'), 0, 1);
    expect(side(state).hand).toEqual(expect.arrayContaining([energy('Fire'), energy('Water')]));
    expect(side(state).discard).toContain(idOf('Iono'));

    // An Energy discarded for it can't come back.
    state = game(mon());
    side(state).hand = [energy('Metal'), idOf('Iono')];
    side(state).discard = [energy('Fire'), energy('Fire')];
    state = play(state, 'Superior Energy Retrieval');
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = answer(state, 0, 1);
    expect(side(state).hand).toEqual([energy('Fire'), energy('Fire')]);

    state = game(mon());
    side(state).discard = [energy('Fire'), cardNamed('Ralts').id, idOf('Iono')];
    state = play(state, 'Super Rod');
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = answer(state, 0, 1);
    expect(side(state).deck).toEqual(
      expect.arrayContaining([energy('Fire'), cardNamed('Ralts').id]),
    );
  });

  it('Artazon and Town Store, Bravery Charm, Jet and Luminous Energy', () => {
    for (const [name, wanted, other] of [
      ['Artazon', cardNamed('Ralts').id, cardNamed('Mew ex', 'Genome Hacking').id],
      ['Town Store', idOf('Bravery Charm'), idOf('Iono')],
    ]) {
      let state = game(mon());
      side(state).deck = [other, wanted, ...side(state).deck.filter((id) => id !== wanted)];
      state = play(state, name);
      state = act(state, { type: 'UseStadium', player: 'player' });
      const wrong = { type: 'ResolveSearch', player: 'player', picks: [0] } as Action;
      expect(applyAction(state, wrong), name).toBe(state);
      state = search(state, 1);
      const found = [...side(state).hand, ...side(state).bench.map((one) => one.card.id)];
      expect(found, name).toContain(wanted);
    }
    const charm = { tools: [idOf('Bravery Charm')] };
    const state = game(mon(charm), { bench: [mon(charm, { subtypes: ['Stage 1'] }), mon()] });
    expect(effectiveHp(state, side(state).active!)).toBe(1040);
    expect(effectiveHp(state, side(state).bench[0])).toBe(990);

    const jet = idOf('Jet Energy');
    side(state).hand.push(jet);
    const moved = act(state, { type: 'AttachEnergy', player: 'player', cardId: jet, target: 1 });
    expect(side(moved).active!.energyCards).toEqual([jet]);

    // Every type, but only Colorless beside another Special Energy.
    const luminous = idOf('Luminous Energy');
    const asks = { attacks: [{ name: 'Burn', cost: ['Fire'], damage: 10 }] } as Partial<CardDef>;
    const burns = (energyCards: string[]) => {
      const before = game(mon({ energyCards }, asks));
      const action = { type: 'Attack', player: 'player', attackIndex: 0 } as Action;
      return applyAction(before, action) !== before;
    };
    expect(burns([luminous])).toBe(true);
    expect(burns([luminous, energy('Water')])).toBe(true);
    expect(burns([luminous, jet])).toBe(false);
  });
});

describe('ASC cards: Abilities', () => {
  it('draw and search', () => {
    let state = game(makeMon(cardNamed('Mew ex', 'Genome Hacking')));
    side(state).hand = [energy('Fire')];
    state = ability(state);
    expect(side(state).hand).toHaveLength(3);
    expect(
      applyAction(state, {
        type: 'UseAbility',
        player: 'player',
        target: 'active',
        abilityIndex: 0,
      }),
    ).toBe(state);

    const coins = makeMon(cardNamed('Gholdengo ex', 'Make It Rain'));
    state = game(coins, { bench: [structuredClone(coins)] });
    side(state).bench[0].instanceId = 'second';
    const before = side(state).hand.length;
    expect(side(ability(ability(state), 0)).hand).toHaveLength(before + 3);

    state = ability(game(makeMon(cardNamed('Pidgeot ex'))));
    const at = side(state).hand.length;
    expect(side(search(state, 0)).hand).toHaveLength(at + 1);
  });

  it("Ditto's Transformative Start: only on the first turn, never for Ditto", () => {
    const ditto = () => makeMon(cardNamed('Ditto'), { energyCards: [energy('Fire')] });
    const late = game(ditto());
    const use = {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    } as Action;
    expect(applyAction(late, use)).toBe(late);
    let state = game(ditto(), { turn: 2 });
    side(state).deck = [cardNamed('Ditto').id, cardNamed('Raging Bolt ex').id, energy('Water')];
    state = search(ability(state), 1);
    expect(side(state).active!.card.name).toBe('Raging Bolt ex');
    expect(side(state).discard).toEqual(
      expect.arrayContaining([cardNamed('Ditto').id, energy('Fire')]),
    );
  });

  it('Infernal Reign attaches 3 Fire Energy on evolving', () => {
    const charmeleon = makeMon(cardNamed('Charmeleon'), {
      turnPlayed: 1,
    } as Partial<PokemonInPlay>);
    let state = game(charmeleon);
    const charizard = cardNamed('Charizard ex', 'Burning Darkness');
    side(state).hand.push(charizard.id);
    side(state).deck.unshift(energy('Fire'), energy('Fire'), energy('Fire'));
    state = act(state, {
      type: 'Evolve',
      player: 'player',
      cardId: charizard.id,
      target: 'active',
    });
    if (state.pendingConfirm)
      state = act(state, { type: 'ResolveConfirm', player: 'player', yes: true });
    state = search(state, 0, 1, 2);
    while (state.pendingAttach)
      state = act(state, {
        type: 'ResolveAttach',
        player: 'player',
        card: state.pendingAttach.used.length,
        target: 'active',
      });
    expect(side(state).active!.energyCards).toHaveLength(3);
    expect(CARD_DB[charizard.id].ascOnly).toBe(true);
  });
});
