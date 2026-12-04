import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  nextTurn,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
};

const indexOf = (card: CardDef, name: string) => card.attacks!.findIndex((a) => a.name === name);
const holder = (name: string, attack: string, extra: string[] = []) => {
  const card = cardNamed(name, attack);
  const energyCards = [...energyFor(card.attacks![indexOf(card, attack)].cost), ...extra];
  return makeMon(card, { energyCards });
};
function game(active: PokemonInPlay, defender = makeMon(plain), bench = [makeMon(plain)]) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', [makeMon(plain)]);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', bench);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, name: string, player: 'player' | 'bot' = 'player') =>
  act(state, {
    type: 'Attack',
    player,
    attackIndex: indexOf(state.players[player].active!.card, name),
  });
const answer = (state: GameState, picks: number[]) =>
  act(state, { type: 'ResolveChoice', player: state.pendingChoice!.player, picks } as Action);
const dmg = (p: PokemonInPlay) => p.damageCounters * 10;
const grass = () => basicEnergyOf('Grass')!.id;

describe('Mini Drain (Applin)', () => {
  it('heals 10 from the attacker', () => {
    const applin = holder('Applin', 'Mini Drain');
    applin.damageCounters = 3;
    const done = attack(game(applin), 'Mini Drain');
    expect(dmg(done.players.player.active!)).toBe(20);
    expect(dmg(done.players.bot.active!)).toBe(10);
  });

  it('does nothing extra when undamaged', () => {
    const done = attack(game(holder('Applin', 'Mini Drain')), 'Mini Drain');
    expect(dmg(done.players.player.active!)).toBe(0);
  });
});

describe('Charm (Buneary)', () => {
  it("the Defending Pokémon's attacks do 20 less next turn only", () => {
    const state = attack(game(holder('Buneary', 'Charm')), 'Charm');
    expect(dmg(attack(state, 'Hit', 'bot').players.player.active!)).toBe(30);
    const later = nextTurn(nextTurn(state));
    expect(dmg(attack(later, 'Hit', 'bot').players.player.active!)).toBe(50);
  });
});

describe('Coated Attack (Dipplin)', () => {
  const coated = () => attack(game(holder('Dipplin', 'Coated Attack')), 'Coated Attack');

  it('does its 20 damage, then prevents damage from Basic Pokémon next turn', () => {
    const state = coated();
    expect(dmg(state.players.bot.active!)).toBe(20);
    expect(dmg(attack(state, 'Hit', 'bot').players.player.active!)).toBe(0);
  });

  it('does not stop damage from a non-Basic attacker', () => {
    const state = coated();
    state.players.bot.active!.card = { ...plain, subtypes: ['Stage 1'] };
    expect(dmg(attack(state, 'Hit', 'bot').players.player.active!)).toBe(50);
  });

  it('only lasts one turn', () => {
    const later = nextTurn(nextTurn(coated()));
    expect(dmg(attack(later, 'Hit', 'bot').players.player.active!)).toBe(50);
  });
});

describe("Bug's Cannon (Genesect)", () => {
  it('asks for a target and does 20 per [G] Energy, even to the Bench', () => {
    const state = attack(
      game(holder('Genesect', "Bug's Cannon", [grass(), grass()])),
      "Bug's Cannon",
    );
    expect(state.pendingChoice).toMatchObject({ min: 1, max: 1 });
    const done = answer(state, [1]);
    expect(dmg(done.players.bot.bench[0])).toBe(60);
    expect(dmg(done.players.bot.active!)).toBe(0);
    expect(done.turn).toBe('bot');
  });

  it('can hit the Active Pokémon', () => {
    const state = attack(game(holder('Genesect', "Bug's Cannon", [grass()])), "Bug's Cannon");
    expect(dmg(answer(state, [0]).players.bot.active!)).toBe(40);
  });

  it('the bot answers the choice legally', () => {
    const state = attack(game(holder('Genesect', "Bug's Cannon")), "Bug's Cannon");
    expect(applyAction(state, chooseAction(state, 'player'))).not.toBe(state);
  });
});

describe('Ghostly Blow (Annihilape)', () => {
  it('puts 5 damage counters on a chosen Benched Pokémon', () => {
    const state = attack(
      game(holder('Annihilape', 'Ghostly Blow'), makeMon(plain), [makeMon(plain), makeMon(plain)]),
      'Ghostly Blow',
    );
    expect(state.pendingChoice!.options).toHaveLength(2);
    const done = answer(state, [1]);
    expect(done.players.bot.bench.map(dmg)).toEqual([0, 50]);
    expect(dmg(done.players.bot.active!)).toBe(100); // its printed damage
    expect(done.turn).toBe('bot');
  });

  it('does nothing without a Benched Pokémon', () => {
    const done = attack(
      game(holder('Annihilape', 'Ghostly Blow'), makeMon(plain), []),
      'Ghostly Blow',
    );
    expect(done.pendingChoice).toBeNull();
    expect(done.turn).toBe('bot');
  });

  it('the bot answers the choice legally', () => {
    const state = attack(
      game(holder('Annihilape', 'Ghostly Blow'), makeMon(plain), [makeMon(plain), makeMon(plain)]),
      'Ghostly Blow',
    );
    expect(applyAction(state, chooseAction(state, 'player'))).not.toBe(state);
  });
});

describe('Dopey Face (Slowpoke)', () => {
  const dopey = CARD_LIST.find(
    (c) => c.name === 'Slowpoke' && c.abilities?.some((a) => a.name === 'Dopey Face'),
  )!;

  it("can't be Confused", () => {
    const state = game(holder('Munkidori', 'Mind Bend'), makeMon(dopey));
    const done = attack(state, 'Mind Bend');
    expect(done.players.bot.active!.status).toEqual([]);
  });

  it('another Pokémon is still Confused', () => {
    const done = attack(game(holder('Munkidori', 'Mind Bend')), 'Mind Bend');
    expect(done.players.bot.active!.status).toContain('Confused');
  });
});

describe('Durable Body (Annihilape)', () => {
  const card = cardNamed('Annihilape', 'Ghostly Blow');
  const fragile = (flip: 'heads' | 'tails', defender = makeMon({ ...card, hp: 40 })) => {
    const state = game(makeMon(plain), defender);
    state.rngState = rngFor(flip);
    return attack(state, 'Hit');
  };

  it('on heads it is not Knocked Out and has 10 HP left', () => {
    const done = fragile('heads');
    expect(done.players.bot.active!.card.name).toBe('Annihilape');
    expect(done.players.bot.active!.damageCounters).toBe(3);
    expect(done.players.player.prizes.length).toBe(
      game(makeMon(plain)).players.player.prizes.length,
    );
  });

  it('on tails it is Knocked Out as usual', () => {
    const done = fragile('tails');
    expect(done.players.bot.active?.card.name).not.toBe('Annihilape');
    expect(done.players.bot.discard).toContain(card.id);
  });

  it('does nothing when the damage does not Knock it Out', () => {
    const done = fragile('heads', makeMon({ ...card, hp: 200 }));
    expect(done.players.bot.active!.damageCounters).toBe(5);
  });

  it('is off while Abilities are off (no flip: Knocked Out)', () => {
    const state = game(makeMon(plain), makeMon({ ...card, hp: 40 }));
    state.rngState = rngFor('heads');
    state.players.bot.active!.card = { ...state.players.bot.active!.card, abilities: [] };
    expect(attack(state, 'Hit').players.bot.discard).toContain(card.id);
  });
});
