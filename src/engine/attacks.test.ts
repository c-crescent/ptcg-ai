import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, canPayCost } from './actions';
import { energyOn } from './passives';
import { botChoicePicks } from './effects';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const grass = basicEnergyOf('Grass')!;
const stadium = cardNamed('Battle Cage').id;
const basicMon = (extra: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  ...extra,
});

interface Setup {
  /** Energy beyond what the attack costs. */
  extra?: string[];
  defender?: PokemonInPlay;
  bench?: PokemonInPlay[];
  opponentBench?: PokemonInPlay[];
  prepare?: (state: GameState) => void;
}

/** Use `Name`'s attack on turn 4 and return the state afterwards, with the damage done to each side. */
function attackWith(name: string, attackName: string, options: Setup = {}) {
  const card = cardNamed(name, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  const energy = [...energyFor(card.attacks![index].cost), ...(options.extra ?? [])];
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon(card, { energyCards: energy }));
  state = withActive(state, 'bot', options.defender ?? makeMon(basicMon()));
  state = withBench(state, 'player', options.bench ?? []);
  state = withBench(state, 'bot', options.opponentBench ?? []);
  options.prepare?.(state);
  const done = applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
  expect(done).not.toBe(state);
  return {
    done,
    dealt: (done.players.bot.active?.damageCounters ?? 0) * 10,
    taken: (done.players.player.active?.damageCounters ?? 0) * 10,
  };
}
const mons = (count: number, card = basicMon()) =>
  Array.from({ length: count }, () => makeMon(card));

describe('attacks whose damage depends on the board', () => {
  it('more damage on heads', () =>
    eachRow(
      [
        ['Applin', 'Tumbling Attack', 10, 30],
        ['Cacnea', 'Knock Away', 10, 20],
      ],
      (name, attack, tails, heads) => {
        const flip = (result: 'heads' | 'tails') =>
          attackWith(name, attack, { prepare: (s) => (s.rngState = rngFor(result)) }).dealt;
        expect(flip('tails')).toBe(tails);
        expect(flip('heads')).toBe(heads);
      },
    ));

  it('Do the Wave: 20 for each of your Benched Pokémon', () => {
    expect(attackWith('Dipplin', 'Do the Wave').dealt).toBe(0);
    expect(attackWith('Dipplin', 'Do the Wave', { bench: mons(3) }).dealt).toBe(60);
  });

  it("N's Reshiram Powerful Rage: 20 for each damage counter on it", () => {
    const hurt = (counters: number) =>
      attackWith("N's Reshiram", 'Powerful Rage', {
        prepare: (s) => (s.players.player.active!.damageCounters = counters),
      }).dealt;
    expect(hurt(0)).toBe(0);
    expect(hurt(5)).toBe(100);
  });

  it('Syrup Storm: counts Grass Energy on all of your Pokémon', () => {
    const own = attackWith('Hydrapple ex', 'Syrup Storm').dealt; // paid for with Fire in the helper
    const bench = [makeMon(basicMon(), { energyCards: [grass.id, grass.id] })];
    expect(attackWith('Hydrapple ex', 'Syrup Storm', { bench }).dealt).toBe(own + 60);
  });

  it('Myriad Leaf Shower: counts the Energy on both Active Pokémon', () => {
    const defender = makeMon(basicMon(), { energyCards: [grass.id, grass.id] });
    // 3 on the attacker (its cost), 2 on the defender.
    expect(attackWith('Teal Mask Ogerpon ex', 'Myriad Leaf Shower', { defender }).dealt).toBe(180);
  });

  it("Punishing Needles: 50 more for each of the opponent's Pokémon with an Ability", () => {
    const able = basicMon({ abilities: [{ name: 'Test', effect: '' }] });
    const opponentBench = [...mons(2, able), ...mons(1)];
    expect(attackWith('Cacturne', 'Punishing Needles', { opponentBench }).dealt).toBe(110);
  });

  it('Coordinated Throwing: 20 for each of your Basic Pokémon, itself included', () => {
    expect(attackWith('Passimian', 'Coordinated Throwing', { bench: mons(2) }).dealt).toBe(60);
  });

  it('Irritated Outburst: 60 for each Prize card the opponent has taken', () => {
    expect(attackWith('Pecharunt ex', 'Irritated Outburst').dealt).toBe(0);
    const taken = attackWith('Pecharunt ex', 'Irritated Outburst', {
      prepare: (s) => s.players.bot.prizes.splice(0, 2),
    });
    expect(taken.dealt).toBe(120);
  });

  it('Fighting Wings: 90 more against a Pokémon ex', () => {
    expect(attackWith('Moltres', 'Fighting Wings').dealt).toBe(20);
    const defender = makeMon(basicMon({ tags: ['ex'] }));
    expect(attackWith('Moltres', 'Fighting Wings', { defender }).dealt).toBe(110);
  });

  it('Assault Landing: nothing without a Stadium', () => {
    expect(attackWith('Fan Rotom', 'Assault Landing').dealt).toBe(0);
    const withStadium = attackWith('Fan Rotom', 'Assault Landing', {
      prepare: (s) => (s.stadium = stadium),
    });
    expect(withStadium.dealt).toBe(70);
  });

  it('Cosmic Beam: needs a Benched Lunatone, and ignores Weakness and Resistance', () => {
    expect(attackWith('Solrock', 'Cosmic Beam').dealt).toBe(0);
    const bench = [makeMon(cardNamed('Lunatone'))];
    for (const extra of [{ weakness: 'Fighting' }, { resistance: 'Fighting' }] as const) {
      const defender = makeMon(basicMon(extra));
      expect(attackWith('Solrock', 'Cosmic Beam', { bench, defender }).dealt).toBe(70);
    }
  });

  it("not reduced by effects on the opponent's Active", () =>
    eachRow(
      [
        ['Mega Lopunny ex', 'Spiky Hopper', 160],
        ["N's Zekrom", 'Shred', 70],
      ],
      (name, attack, damage) => {
        const defender = () =>
          makeMon(basicMon(), {
            effects: [{ kind: 'damageReduction', amount: 60, source: 'test', from: 1, until: 99 }],
          });
        expect(attackWith(name, attack, { defender: defender() }).dealt).toBe(damage);
      },
    ));
});

describe('attacks that cost their own user', () => {
  it('the attacker also does damage to itself', () =>
    eachRow(
      [
        ['Hariyama', 'Wild Press', 210, 70],
        ['Tapu Bulu', 'Wood Hammer', 220, 30],
      ],
      (name, attack, dealt, taken) => {
        const result = attackWith(name, attack);
        expect(result.dealt).toBe(dealt);
        expect(result.taken).toBe(taken);
      },
    ));

  it('Wild Press can Knock Out its user, and the opponent takes a Prize', () => {
    const bench = mons(1);
    const { done } = attackWith('Hariyama', 'Wild Press', {
      bench,
      prepare: (s) => {
        s.players.player.active!.damageCounters = (s.players.player.active!.card.hp! - 70) / 10;
      },
    });
    expect(done.players.player.active).toBeNull();
    expect(done.players.bot.prizes).toHaveLength(5);
  });

  it('Tantrum: the attacker becomes Confused', () => {
    expect(attackWith('Annihilape', 'Tantrum').done.players.player.active!.status).toEqual([
      'Confused',
    ]);
  });
});

const fire = basicEnergyOf('Fire')!.id;
const fighting = basicEnergyOf('Fighting')!.id;
const answer = (state: GameState, picks: number[]) => {
  const next = applyAction(state, {
    type: 'ResolveChoice',
    player: state.pendingChoice!.player,
    picks,
  });
  expect(next).not.toBe(state);
  return next;
};

describe('attacks that switch, search or move cards', () => {
  it('Destined Fight: Knocks Out both Active Pokémon', () => {
    const { done } = attackWith('Annihilape', 'Destined Fight', {
      bench: mons(1),
      opponentBench: mons(1),
    });
    expect(done.players.player.active).toBeNull();
    expect(done.players.bot.active).toBeNull();
    expect(done.players.player.prizes).toHaveLength(5);
    expect(done.players.bot.prizes).toHaveLength(5);
  });

  it('Push Down: the opponent chooses their new Active Pokémon', () => {
    const { done } = attackWith('Bayleef', 'Push Down', { opponentBench: mons(2) });
    expect(done.pendingChoice!.player).toBe('bot');
    const wanted = done.players.bot.bench[1].instanceId;
    const after = answer(done, [1]);
    expect(after.players.bot.active!.instanceId).toBe(wanted);
    expect(after.turn).toBe('bot');
  });

  it('Run Around: switches itself out', () => {
    const { done } = attackWith('Buneary', 'Run Around', { bench: mons(1) });
    expect(done.players.player.bench[0].card.name).toBe('Buneary');
  });

  it('Teleportation Burst: the switch may be declined', () => {
    const { done } = attackWith('Mew ex', 'Teleportation Burst', { bench: mons(1) });
    expect(botChoicePicks(done, done.pendingChoice!)).toEqual([]);
    expect(answer(done, []).players.player.active!.card.name).toBe('Mew ex');
    expect(answer(done, [0]).players.player.bench[0].card.name).toBe('Mew ex');
  });

  it('Traverse Time: Grass Pokémon and Stadiums', () => {
    const { done } = attackWith('Celebi', 'Traverse Time');
    expect(done.pendingSearch).toMatchObject({
      max: 3,
      filter: {
        anyOf: [
          { supertype: 'Pokemon', type: 'Grass' },
          { supertype: 'Trainer', subtype: 'Stadium' },
        ],
      },
    });
  });

  it('Icicle Loop: an attached Energy goes to the hand', () => {
    const { done } = attackWith('Chien-Pao', 'Icicle Loop');
    const attached = done.players.player.active!.energyCards.length;
    const hand = done.players.player.hand.length;
    const after = answer(done, [0]);
    expect(after.players.player.active!.energyCards).toHaveLength(attached - 1);
    expect(after.players.player.hand.length).toBe(hand + 1);
    expect(after.turn).toBe('bot');
  });

  it('Handheld Fan waits for the attack: Icicle Loop takes its Energy first', () => {
    const defender = makeMon(basicMon(), { tools: [cardNamed('Handheld Fan').id] });
    const { done } = attackWith('Chien-Pao', 'Icicle Loop', { defender, bench: mons(1) });
    expect(done.pendingChoice!.source).toBe('Icicle Loop');
    const attached = done.players.player.active!.energyCards.length;
    let state = answer(done, [0]);
    expect(state.pendingChoice).toMatchObject({ source: 'Handheld Fan', player: 'bot' });
    expect(state.pendingChoice!.options).toHaveLength(attached - 1);
    while (state.pendingChoice) state = answer(state, [0]);
    expect(state.players.player.active!.energyCards).toHaveLength(attached - 2);
    expect(state.players.player.bench[0].energyCards).toHaveLength(1);
    expect(state.turn).toBe('bot');
  });

  it('Handheld Fan finds the attacker where its own attack left it', () => {
    const defender = makeMon(basicMon(), { tools: [cardNamed('Handheld Fan').id] });
    const { done } = attackWith('Mew ex', 'Teleportation Burst', { defender, bench: mons(2) });
    const after = answer(done, [0]); // Mew goes to the Bench
    // One Energy and one other Benched Pokémon: the Fan moves it from Mew without asking.
    const mew = after.players.player.bench.find((p) => p.card.name === 'Mew ex')!;
    expect(mew.energyCards).toEqual([]);
    expect(after.players.player.active!.energyCards).toEqual([]);
    expect(after.players.player.bench.flatMap((p) => p.energyCards)).toHaveLength(1);
    expect(after.turn).toBe('bot');
  });

  it('Volt Cyclone: moves an Energy to a Benched Pokémon', () => {
    const { done } = attackWith('Iron Thorns ex', 'Volt Cyclone', { bench: mons(2) });
    const attached = done.players.player.active!.energyCards.length;
    const after = answer(answer(done, [0]), [1]);
    expect(after.players.player.active!.energyCards).toHaveLength(attached - 1);
    expect(after.players.player.bench[1].energyCards).toHaveLength(1);
  });

  it('Aura Jab: up to 3 Basic Fighting Energy, one click each, and it may stop', () => {
    const { done } = attackWith('Mega Lucario ex', 'Aura Jab', {
      bench: mons(2),
      prepare: (s) => (s.players.player.discard = [fighting, fire, fighting, fighting, fighting]),
    });
    let state = answer(done, [1]);
    state = answer(state, [1]);
    const stopped = answer(state, []);
    expect(stopped.players.player.bench[1].energyCards).toEqual([fighting, fighting]);
    expect(stopped.turn).toBe('bot');
    const all = answer(state, [0]);
    expect(all.pendingChoice).toBeNull();
    expect(all.players.player.discard).toEqual([fire, fighting]);
  });

  it('Aura Jab: the bot spreads the Energy', () => {
    const { done } = attackWith('Mega Lucario ex', 'Aura Jab', {
      bench: mons(2),
      prepare: (s) => (s.players.player.discard = [fighting, fighting]),
    });
    let state = answer(done, botChoicePicks(done, done.pendingChoice!));
    state = answer(state, botChoicePicks(state, state.pendingChoice!));
    expect(state.players.player.bench.map((p) => p.energyCards.length)).toEqual([1, 1]);
  });

  it('Dangle Tail: a Pokémon from the discard pile', () => {
    const pokemon = cardNamed('Solrock').id;
    const other = cardNamed('Lunatone').id;
    const { done } = attackWith('Slowpoke', 'Dangle Tail', {
      prepare: (s) => (s.players.player.discard = [fire, pokemon, other]),
    });
    expect(done.pendingChoice!.options).toHaveLength(2);
    const after = answer(done, [1]);
    expect(after.players.player.hand).toContain(other);
    expect(after.players.player.discard).toEqual([fire, pokemon]);
  });
});

describe('Wild Growth: a Basic Grass Energy counts as two', () => {
  const growth = () => makeMon(cardNamed('Meganium'));

  it('Syrup Storm counts the doubled Energy', () => {
    const bench = [makeMon(basicMon(), { energyCards: [grass.id, grass.id] })];
    const plain = attackWith('Hydrapple ex', 'Syrup Storm', { bench }).dealt;
    const doubled = attackWith('Hydrapple ex', 'Syrup Storm', { bench: [...bench, growth()] });
    expect(doubled.dealt).toBe(plain + 60);
    // Two Meganium are no better than one.
    const two = attackWith('Hydrapple ex', 'Syrup Storm', {
      bench: [...bench, growth(), growth()],
    });
    expect(two.dealt).toBe(doubled.dealt);
  });

  it('Myriad Leaf Shower counts it on both Active Pokémon, each by its own side', () => {
    const defender = () => makeMon(basicMon(), { energyCards: [grass.id] });
    const shower = (options: Setup) =>
      attackWith('Teal Mask Ogerpon ex', 'Myriad Leaf Shower', {
        defender: defender(),
        ...options,
      }).dealt;
    expect(shower({})).toBe(150); // 3 + 1
    expect(shower({ bench: [growth()] })).toBe(240); // 6 + 1
    expect(shower({ opponentBench: [growth()] })).toBe(180); // 3 + 2
  });

  it('pays attack costs and Retreat Costs, overpaying if need be', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    const mon = makeMon(basicMon({ retreat: 3 }), { energyCards: [grass.id, grass.id] });
    state = withActive(state, 'player', mon);
    state = withBench(state, 'player', [growth()]);
    expect(energyOn(state, state.players.player.active!)).toHaveLength(4);
    expect(canPayCost(energyOn(state, state.players.player.active!), ['Grass', 'Grass'])).toBe(
      true,
    );
    // 3 to pay: both cards (4 Energy), since one alone is only 2.
    const done = applyAction(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(done.players.player.discard).toEqual([grass.id, grass.id]);

    state.players.player.active!.card = basicMon({ retreat: 1 });
    // One card is enough: discarding both is refused.
    const both = applyAction(state, {
      type: 'Retreat',
      player: 'player',
      benchIndex: 0,
      discardEnergy: [0, 1],
    });
    expect(both).toBe(state);
    const one = applyAction(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(one.players.player.bench[0].energyCards).toEqual([grass.id]);
  });

  it('only doubles Basic Grass Energy, on its own side', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    state = withActive(state, 'player', makeMon(basicMon(), { energyCards: [fire] }));
    state = withActive(state, 'bot', makeMon(basicMon(), { energyCards: [grass.id] }));
    state = withBench(state, 'player', [growth()]);
    expect(energyOn(state, state.players.player.active!)).toEqual(['Fire']);
    expect(energyOn(state, state.players.bot.active!)).toEqual(['Grass']);
  });
});
