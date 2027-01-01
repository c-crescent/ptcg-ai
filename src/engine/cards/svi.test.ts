import { expect } from 'vitest';
import { JOURNEY_ONLY_CARDS } from '../../cards/data';
import { eachRow } from '../../eachRow';
import { describe, it } from '../../testGroup';
import { HAND_ABILITIES, IMPLEMENTATIONS, ON_PLAY_ABILITIES, STADIUM_EFFECTS } from '../abilities';
import { applyAction, type Action } from '../actions';
import { ATTACK_EFFECTS, TRAINER_EFFECTS } from '../effects';
import { retreatCostOf, weaknessOf } from '../passives';
import { inflictStatus } from '../status';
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
} from '../testUtils';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from '../types';

/** The cards of Scarlet & Violet that only Journey Mode has, and the promos of its ex Battle Decks. */

const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const plain: CardDef = {
  id: cardNamed('Lechonk', 'Collect').id,
  name: 'Lechonk',
  supertype: 'Pokemon',
  subtypes: ['Basic'],
  type: 'Colorless',
  hp: 990,
  retreat: 2,
  attacks: [{ name: 'Hit', cost: [], damage: 50 }],
} as CardDef;
const mon = (overrides: Partial<PokemonInPlay> = {}, card: Partial<CardDef> = {}) =>
  makeMon({ ...plain, ...card }, overrides);

/** Turn 4 of a game, `active` against a plain 990 HP Pokémon; both have one more on the Bench. */
function game(
  active: PokemonInPlay,
  { foe = mon(), bench = [mon()], foeBench = [mon()] } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', foe);
  return withBench(state, 'bot', foeBench);
}
const act = (state: GameState, action: Action): GameState => {
  const next = applyAction(state, action);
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
  return act(state, { type: 'Attack', player: state.turn, attackIndex: at, ...more } as Action);
};
const answer = (state: GameState, ...picks: number[]): GameState =>
  act(state, { type: 'ResolveChoice', player: state.pendingChoice!.player, picks });
const damage = (pokemon: PokemonInPlay | null) => (pokemon?.damageCounters ?? 0) * 10;
const ability = (state: GameState, target: 'active' | number = 'active'): GameState =>
  act(state, { type: 'UseAbility', player: 'player', target, abilityIndex: 0 });
const withAbility = (name: string, overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(
    JOURNEY_ONLY_CARDS.find((card) => card.abilities?.some((one) => one.name === name))!,
    overrides,
  );
const play = (state: GameState, name: string): GameState => {
  const card = JOURNEY_ONLY_CARDS.find((one) => one.name === name)!.id;
  state.players.player.hand.push(card);
  return act(state, { type: 'UseTrainer', player: 'player', cardId: card });
};
const side = (state: GameState, id: PlayerId = 'player') => state.players[id];
/** Flip this way next. */
const flip = (state: GameState, face: 'heads' | 'tails') => {
  state.rngState = rngFor(face);
  return state;
};

/** Abilities and Trainers that are rules rather than entries of a registry, each tested below. */
const PASSIVE = new Set([
  'Counterattack Quills',
  'Adaptive Evolution',
  'Trap Territory',
  'Electricity Pouches',
  'Blooming Garden',
  'Mischievous Lock',
  'Well-Baked Body',
  'Exoskeleton',
  'Poison Sacs',
  'Leadership',
  'Beach Court',
  'Defiance Band',
  'Exp. Share',
  'Rock Chestplate',
  'Rocky Helmet',
  'Vitality Band',
  'Potion',
]);

describe('Scarlet & Violet: every text has code', () => {
  it('attacks, Abilities and Trainers', () => {
    const missing = JOURNEY_ONLY_CARDS.flatMap((card) => [
      ...(card.attacks ?? [])
        .filter((one) => one.text && !(`${card.name}|${one.name}` in ATTACK_EFFECTS))
        .map((one) => `${card.name}|${one.name}`),
      ...(card.abilities ?? [])
        .filter(
          ({ name }) =>
            !PASSIVE.has(name) &&
            ![IMPLEMENTATIONS, HAND_ABILITIES, ON_PLAY_ABILITIES].some(
              (registry) => `${card.name}|${name}` in registry,
            ),
        )
        .map((one) => `${card.name}|${one.name}`),
      ...(card.supertype === 'Trainer' &&
      !PASSIVE.has(card.name) &&
      !(card.name in TRAINER_EFFECTS) &&
      !(card.name in STADIUM_EFFECTS)
        ? [card.name]
        : []),
    ]);
    expect(missing).toEqual([]);
  });
});

describe('Scarlet & Violet: attack damage', () => {
  it('depends on the board as the text says', () => {
    const hurt = (counters: number) => ({ damageCounters: counters });
    const psychics = ['SVI-84', 'SVI-84', 'SVI-1'];
    eachRow<[string, number, ((state: GameState) => void)?]>(
      [
        ['Heracross|Superpowered Throw', 70],
        // (Its own Trap Territory counts.)
        ['Spidops ex|Wire Hang', 180],
        ['Scovillain|Super Spicy Breath', 180],
        ['Arcanine ex|Raging Claws', 60, (s) => Object.assign(side(s).active!, hurt(3))],
        ['Gyarados ex|Tyrannical Tail', 180],
        ['Gyarados ex|Tyrannical Tail', 360, (s) => Object.assign(side(s, 'bot').active!, hurt(1))],
        ['Cetitan|Sweeping Tackle', 140, (s) => Object.assign(side(s).active!, hurt(3))],
        ['Dondozo|Release Rage', 100, (s) => (side(s).discard = ['SVI-62', 'SVI-62', 'SVI-1'])],
        [
          'Magnezone ex|Energy Crush',
          150,
          (s) => {
            side(s, 'bot').active!.energyCards = [energy('Fire'), energy('Water')];
            side(s, 'bot').bench[0].energyCards = [energy('Fire')];
          },
        ],
        [
          'Pachirisu|Everyone Discharge',
          50,
          (s) => {
            side(s).bench = [mon({}, { type: 'Lightning' }), mon({}, { type: 'Lightning' }), mon()];
            side(s, 'bot').active!.card = { ...plain, weakness: 'Lightning' };
          },
        ],
        ['Drifloon|Balloon Blast', 90, (s) => Object.assign(side(s).active!, hurt(3))],
        [
          'Banette ex|Poltergeist',
          120,
          (s) => (side(s, 'bot').hand = ['SVI-166', 'SVI-1', 'SVI-181']),
        ],
        ['Dedenne|Second Bite', 50, (s) => Object.assign(side(s, 'bot').active!, hurt(2))],
        ['Greavard|Graveyard Gamboling', 20, (s) => (side(s).discard = psychics)],
        ['Houndstone|Last Respects', 100, (s) => (side(s).discard = psychics)],
        ['Annihilape|Rage Fist', 210, (s) => side(s, 'bot').prizes.splice(0, 3)],
        ['Krokorok|Payback', 30],
        ['Krokorok|Payback', 120, (s) => side(s, 'bot').prizes.splice(0, 5)],
        // (180, and the Poison's own 10 at the Checkup.)
        ['Seviper|Venoshock', 190, (s) => (side(s, 'bot').active!.status = ['Poisoned'])],
        ['Greedent|Enhanced Fang', 160, (s) => (side(s).active!.tools = ['SVI-197'])],
        ['Oinkologne ex|Maddening Scent', 40],
        [
          'Maushold|Family Attack',
          140,
          (s) => side(s).bench.push(makeMon(cardNamed('Maushold', 'Family Attack'))),
        ],
        ['Lucario|Avenging Knuckle', 30],
        [
          'Lucario|Avenging Knuckle',
          150,
          (s) =>
            (s.knockedOutNames = [
              { player: 'player', name: 'Riolu', type: 'Fighting', turn: 3, byAttack: true },
            ]),
        ],
        [
          'Lucario|Avenging Knuckle',
          30,
          (s) =>
            (s.knockedOutNames = [
              { player: 'player', name: 'Ralts', type: 'Psychic', turn: 3, byAttack: true },
            ]),
        ],
      ],
      (key, expected, prepare) => {
        const state = game(user(key));
        prepare?.(state);
        // (Vitality Band on Greedent: 10 more.)
        const before = damage(side(state, 'bot').active);
        const extra = key.startsWith('Greedent') ? 10 : 0;
        const done = attack(state, key.split('|')[1]);
        expect(damage(side(done, 'bot').active) - before).toBe(expected + extra);
      },
    );
  });

  it('depends on the coins', () => {
    eachRow<[string, number, number]>(
      [
        ['Gogoat|Rising Lunge', 60, 30],
        ['Tarountula|Surprise Attack', 30, 0],
        ['Medicham|Kick Shot', 90, 0],
        ['Revavroom|Knock Away', 180, 90],
        ['Lechonk|Whimsy Tackle', 70, 0],
        ['Squawkabilly|Fly', 60, 0],
        ['Floette|Magical Leaf', 60, 30],
      ],
      (key, heads, tails) => {
        for (const [face, expected] of [
          ['heads', heads],
          ['tails', tails],
        ] as const) {
          const done = attack(flip(game(user(key)), face), key.split('|')[1]);
          expect(damage(side(done, 'bot').active), face).toBe(expected);
        }
      },
    );
    for (const key of [
      'Growlithe|Relentless Flames',
      'Forretress|Continuous Spin',
      'Chansey|Egg Rolling',
    ]) {
      const done = attack(flip(game(user(key)), 'tails'), key.split('|')[1]);
      expect(damage(side(done, 'bot').active), key).toBe(0);
      const hit = damage(
        side(attack(flip(game(user(key)), 'heads'), key.split('|')[1]), 'bot').active,
      );
      expect(hit, key).toBeGreaterThan(0);
    }
  });

  it('Ampharos ex: 100 more for discarding 2 Energy', () => {
    const state = game(user('Ampharos ex|Thunderstrike Tail'));
    const count = side(state).active!.energyCards.length;
    const without = attack(state, 'Thunderstrike Tail', { addon: false });
    expect(damage(side(without, 'bot').active)).toBe(140);
    expect(side(without).active!.energyCards).toHaveLength(count);
    let more = attack(state, 'Thunderstrike Tail', { addon: true });
    if (more.pendingChoice) more = answer(more, 0, 1);
    expect(damage(side(more, 'bot').active)).toBe(240);
    expect(side(more).active!.energyCards).toHaveLength(count - 2);
  });
});

describe('Scarlet & Violet: attack effects', () => {
  it('Special Conditions', () => {
    eachRow<[string, string]>(
      [
        ['Toedscool|Spore', 'Asleep'],
        ['Scovillain|Hot Bite', 'Burned'],
        ['Indeedee|Hypnoblast', 'Asleep'],
        ['Grimer|Super Poison Breath', 'Poisoned'],
        ['Toxicroak ex|Toxic Ripper', 'Poisoned'],
        ['Pawmi|Jolt', 'Paralyzed'],
        ['Capsakid|Slightly Spicy', 'Burned'],
      ],
      (key, condition) => {
        // (Sleep and Burn may end at the Checkup, so the log is what is read.)
        const done = attack(flip(game(user(key)), 'heads'), key.split('|')[1]);
        expect(done.log.join('\n')).toContain(`is now ${condition}`);
      },
    );
    expect(
      damage(side(attack(game(user('Toxicroak ex|Toxic Ripper')), 'Toxic Ripper'), 'bot').active),
    ).toBe(180);
    const state = attack(flip(game(user('Vivillon|Miracle Powder')), 'heads'), 'Miracle Powder');
    expect(state.pendingChoice?.options).toHaveLength(5);
    expect(answer(state, 0).log.join('\n')).toContain('is now Paralyzed');
  });

  it('Energy moved, returned, attached and discarded', () => {
    const loaded = () => mon({ energyCards: [energy('Fire')] });
    let state = attack(game(user('Meowscarada|Trick Cape'), { foe: loaded() }), 'Trick Cape');
    const hand = side(state, 'bot').hand.length;
    expect(side(answer(state), 'bot').active!.energyCards).toHaveLength(1);
    state = answer(state, 0);
    expect(side(state, 'bot').active!.energyCards).toHaveLength(0);
    // (Their turn has started: one drawn.)
    expect(side(state, 'bot').hand).toHaveLength(hand + 2);

    state = attack(game(user('Blissey|Happy Cyclone')), 'Happy Cyclone');
    expect(side(state).active!.energyCards).toHaveLength(0);
    expect(side(state).bench[0].energyCards.length).toBeGreaterThan(1);

    state = game(user('Tatsugiri|Mise en Place'), {
      bench: [mon(), mon({}, { subtypes: ['Stage 1'] })],
    });
    side(state).deck = [energy('Water'), energy('Water'), ...side(state).deck];
    state = attack(state, 'Mise en Place');
    state = act(state, { type: 'ResolveSearch', player: 'player', picks: [0, 1] } as Action);
    expect(
      applyAction(state, { type: 'ResolveAttach', player: 'player', card: 0, target: 1 }),
    ).toBe(state);
    state = act(state, { type: 'ResolveAttach', player: 'player', card: 0, target: 0 });
    expect(side(state).bench[0].energyCards).toHaveLength(2);
  });

  it('moves Pokémon and cards about', () => {
    const sleeper = mon({}, { name: 'Sleeper' });
    let state = attack(
      game(user('Drowzee|Forced Sleep'), { foeBench: [sleeper, mon()] }),
      'Forced Sleep',
    );
    expect(state.pendingChoice?.player).toBe('bot');
    state = answer(state, 0);
    expect(side(state, 'bot').active!.card.name).toBe('Sleeper');
    expect(state.log.join('\n')).toContain('Sleeper is now Asleep');

    state = attack(game(user('Sandaconda|Sandstorm Spray')), 'Sandstorm Spray');
    while (state.pendingChoice) state = answer(state, 0, 1);
    expect(side(state, 'bot').bench.length + (side(state, 'bot').active ? 1 : 0)).toBe(1);

    state = attack(flip(game(user('Wiglett|Dig a Little')), 'heads'), 'Dig a Little');
    expect(side(state, 'bot').discard).toHaveLength(1);

    state = game(user('Toxtricity|Yank Away'));
    side(state, 'bot').hand = ['SVI-1', 'SVI-2', 'SVI-3'];
    // (1 left, and the card of the new turn.)
    expect(side(attack(state, 'Yank Away'), 'bot').hand).toHaveLength(2);

    state = game(user('Rotom|Junk Hunt'));
    side(state).discard = ['SVI-181', 'SVI-166'];
    state = attack(state, 'Junk Hunt');
    expect(side(state).hand).toContain('SVI-181');

    state = game(user('Greavard|Underworld Stroll'));
    side(state, 'bot').hand = ['SVI-166', 'SVI-1'];
    state = attack(state, 'Underworld Stroll');
    if (state.pendingChoice) state = answer(state, 0);
    expect(side(state, 'bot').deck.at(-1)).toBe('SVI-166');
  });

  it('heals, and copies an attack', () => {
    let state = game(user('Tropius|Fresh-Picked Fruit'), { bench: [mon({ damageCounters: 8 })] });
    expect(damage(side(attack(state, 'Fresh-Picked Fruit')).bench[0])).toBe(20);
    state = game(user('Slowpoke|Rest', { damageCounters: 5 }));
    state = attack(state, 'Rest');
    expect(damage(side(state).active)).toBe(20);
    expect(state.log.join('\n')).toContain('Slowpoke is now Asleep');
    const riolu = makeMon(cardNamed('Riolu', 'Reckless Charge'));
    const hypno = game(user('Hypno|Pendulum Influence'), { foeBench: [riolu] });
    const copied = attack(flip(hypno, 'heads'), 'Pendulum Influence');
    const at = copied.pendingChoice!.options.findIndex(
      (option) =>
        option.kind === 'attack' &&
        option.cardId === riolu.card.id &&
        option.attackIndex ===
          riolu.card.attacks!.findIndex((one) => one.name === 'Reckless Charge'),
    );
    const done = answer(copied, at);
    expect(damage(side(done).active)).toBe(20);
    expect(damage(side(done, 'bot').active)).toBe(50);
  });

  it('Doom Decree Knocks Out on two heads', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      const state = game(user('Spiritomb|Doom Decree'));
      state.rngState = seed;
      const done = attack(state, 'Doom Decree');
      const heads = done.log.slice(state.log.length).filter((line) => /heads/i.test(line)).length;
      const gone = done.log.some((line) => line.includes('was knocked out'));
      expect(gone, `seed ${seed}`).toBe(heads >= 2);
    }
  });

  it('Expert Nurturer evolves a Pokémon from the deck', () => {
    const pawmi = makeMon(cardNamed('Pawmi', 'Jolt'));
    let state = game(user('Indeedee|Expert Nurturer'), { bench: [pawmi] });
    side(state).deck = ['SVI-75', ...side(state).deck];
    state = attack(state, 'Expert Nurturer');
    state = act(state, { type: 'ResolveSearch', player: 'player', picks: [0] } as Action);
    if (state.pendingChoice) state = answer(state, 0);
    expect(side(state).bench[0].card.name).toBe('Pawmo');
  });
});

describe('Scarlet & Violet: Abilities', () => {
  it('Psychic Embrace: Energy and 2 damage counters, never a Knock Out', () => {
    const ralts = (damageCounters: number) =>
      makeMon(cardNamed('Ralts'), { damageCounters, card: { ...cardNamed('Ralts'), hp: 70 } });
    let state = game(withAbility('Psychic Embrace'), { bench: [ralts(5), ralts(4)] });
    side(state).discard = [energy('Psychic'), energy('Psychic')];
    state = ability(state);
    // The Active and the Ralts with 30 HP left, not the one with 20.
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = answer(state, 1);
    expect(side(state).bench[1]).toMatchObject({
      damageCounters: 6,
      energyCards: [energy('Psychic')],
    });
    state = ability(state);
    expect(damage(side(state).active)).toBe(20);
  });

  it('searches, draws and moves', () => {
    let state = game(withAbility('Strange Behavior'), { bench: [mon({ damageCounters: 2 })] });
    state = ability(ability(state));
    expect(damage(side(state).active)).toBe(20);
    expect(damage(side(state).bench[0])).toBe(0);

    state = game(withAbility('Rumbling Engine'));
    side(state).hand = [energy('Metal'), 'SVI-1'];
    state = ability(state);
    expect(side(state).hand).toHaveLength(6);

    state = game(withAbility('Nest Stash'));
    side(state).hand = ['SVI-1', 'SVI-2'];
    const size = side(state).deck.length;
    state = ability(state);
    expect([side(state).hand.length, side(state).deck.length]).toEqual([1, size + 1]);

    state = game(withAbility('Electrogenesis'));
    side(state).deck = [energy('Lightning'), ...side(state).deck];
    state = act(ability(state), { type: 'ResolveSearch', player: 'player', picks: [0] } as Action);
    expect(side(state).active!.energyCards).toHaveLength(1);

    state = game(mon(), {
      bench: [withAbility('Fire Off', { energyCards: [energy('Fire'), energy('Water')] })],
    });
    state = ability(state, 0);
    expect(side(state).active!.energyCards).toEqual([energy('Fire')]);

    state = ability(game(withAbility('Intimidating Howl')));
    expect(side(state, 'bot').bench).toHaveLength(1);
    expect(state.log.join('\n')).toMatch(/switch|Active/i);

    state = ability(
      game(mon({ status: ['Poisoned'] }), { bench: [withAbility('Busybody Nurse')] }),
      0,
    );
    expect(side(state).active!.status).toEqual([]);
  });

  it('Dino Cry ends the turn', () => {
    let state = game(withAbility('Dino Cry'));
    side(state).discard = [energy('Fighting'), energy('Fighting'), energy('Fighting')];
    state = ability(state);
    state = act(state, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' });
    expect(state.turn).toBe('player');
    state = act(state, { type: 'ResolveAttach', player: 'player', card: 1, target: 'active' });
    expect(side(state).active!.energyCards).toHaveLength(2);
    expect(state.turn).toBe('bot');
  });

  it('when played', () => {
    let state = game(mon({ damageCounters: 9 }));
    const dolliv = makeMon(cardNamed('Dolliv', 'Apply Oil'));
    side(state).bench = [dolliv];
    side(state).hand = ['SVI-23'];
    state = act(state, { type: 'Evolve', player: 'player', cardId: 'SVI-23', target: 0 } as Action);
    state = act(state, { type: 'ResolveConfirm', player: 'player', yes: true } as Action);
    expect(damage(side(state).active)).toBe(0);
  });

  it('passive ones', () => {
    // Leadership: +30 for Basic Pokémon.
    let state = attack(game(mon(), { bench: [withAbility('Leadership')] }), 'Hit');
    expect(damage(side(state, 'bot').active)).toBe(80);
    // Well-Baked Body: nothing from [R] Pokémon.
    const fire = mon({}, { type: 'Fire' });
    state = attack(game(fire, { foe: withAbility('Well-Baked Body') }), 'Hit');
    expect(damage(side(state, 'bot').active)).toBe(0);
    expect(inflictStatus(state, 'bot', 'Burned')).toBe(false);
    // Electricity Pouches.
    state = game(mon(), { foe: withAbility('Electricity Pouches') });
    expect(inflictStatus(state, 'bot', 'Paralyzed')).toBe(false);
    // Blooming Garden.
    const weak = mon({}, { weakness: 'Fire' });
    state = game(mon(), { foe: weak });
    expect(weaknessOf(state, side(state, 'bot').active!)).toBe('Fire');
    side(state, 'bot').bench = [withAbility('Blooming Garden')];
    expect(weaknessOf(state, side(state, 'bot').active!)).toBeUndefined();
    // Trap Territory and Beach Court.
    state = game(mon(), { foeBench: [withAbility('Trap Territory')] });
    expect(retreatCostOf(state, 'player', side(state).active!).cost).toBe(3);
    state.stadium = 'SVI-167';
    expect(retreatCostOf(state, 'player', side(state).active!).cost).toBe(2);
    expect(retreatCostOf(state, 'bot', side(state, 'bot').active!).cost).toBe(1);
    // Mischievous Lock: Basic Pokémon have no Abilities while it is Active.
    state = game(withAbility('Mischievous Lock'), {
      bench: [withAbility('Nest Stash'), withAbility('Electrogenesis')],
    });
    side(state).hand = ['SVI-1'];
    const use = (target: number): Action => ({
      type: 'UseAbility',
      player: 'player',
      target,
      abilityIndex: 0,
    });
    expect(applyAction(state, use(0))).toBe(state);
    expect(applyAction(state, use(1))).not.toBe(state);
  });

  it('Adaptive Evolution and Poison Sacs', () => {
    let state = game(withAbility('Adaptive Evolution', { turnPlayed: 4, status: ['Poisoned'] }), {
      foeBench: [withAbility('Poison Sacs')],
    });
    side(state).hand = ['SVI-9'];
    state = act(state, {
      type: 'Evolve',
      player: 'player',
      cardId: 'SVI-9',
      target: 'active',
    } as Action);
    expect(side(state).active).toMatchObject({ status: ['Poisoned'] });
    expect(side(state).active!.card.name).toBe('Spewpa');
  });
});

describe('Scarlet & Violet: Trainers', () => {
  it('draw and shuffle', () => {
    eachRow<[string, number]>(
      [
        ['Youngster', 5],
        ["Professor's Research", 7],
        ['Nemona', 5],
      ],
      (name, hand) => {
        const state = game(mon());
        side(state).hand = ['SVI-1', 'SVI-2'];
        expect(side(play(state, name)).hand).toHaveLength(hand);
      },
    );
    let state = game(mon());
    side(state).hand = ['SVI-1'];
    state = play(state, 'Katy');
    expect(side(state).hand).toHaveLength(8);
    expect(state.turn).toBe('bot');
    expect(state.playZone).toBeFalsy();

    state = game(mon());
    side(state).hand = [];
    side(state).discard = ['SVI-1', 'SVI-2', 'SVI-181'];
    state = play(state, 'Miriam');
    expect(state.pendingChoice!.options).toHaveLength(2);
    state = answer(state, 0, 1);
    expect(side(state).hand).toHaveLength(3);
  });

  it('search, attach and return', () => {
    let state = game(mon(), { bench: [mon({}, { type: 'Lightning' })] });
    side(state).deck = [
      energy('Lightning'),
      'SVI-1',
      energy('Lightning'),
      energy('Lightning'),
      ...side(state).deck,
    ];
    state = play(state, 'Electric Generator');
    expect(
      applyAction(state, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' }),
    ).toBe(state);
    state = act(state, { type: 'ResolveAttach', player: 'player', card: 0, target: 0 });
    state = act(state, { type: 'ResolveAttach', player: 'player', card: 2, target: 0 });
    expect(side(state).bench[0].energyCards).toHaveLength(2);
    expect(state.pendingAttach).toBeFalsy();

    state = game(mon(), { bench: [mon({ energyCards: [energy('Fire')] })] });
    side(state).hand = [];
    state = answer(play(state, 'Penny'), 1);
    expect(side(state).bench).toHaveLength(0);
    expect(side(state).hand).toHaveLength(2);

    state = game(mon(), { foe: mon({ energyCards: [energy('Fire')] }) });
    state = play(state, 'Team Star Grunt');
    expect(side(state, 'bot').deck[0]).toBe(energy('Fire'));

    state = game(mon({ damageCounters: 4 }), { foe: mon({ damageCounters: 5 }) });
    state = play(state, 'Picnic Basket');
    expect([damage(side(state).active), damage(side(state, 'bot').active)]).toEqual([10, 20]);

    state = game(mon());
    side(state).deck = ['SVI-181', 'SVI-197', 'SVI-1'];
    state = play(state, 'Arven');
    state = act(state, { type: 'ResolveSearch', player: 'player', picks: [0, 1] } as Action);
    expect(side(state).hand).toEqual(expect.arrayContaining(['SVI-181', 'SVI-197']));

    state = flip(game(mon()), 'heads');
    state = act(play(state, 'Mesagoza'), { type: 'UseStadium', player: 'player' } as Action);
    expect(state.pendingSearch?.filter).toEqual({ supertype: 'Pokemon' });
  });

  it('Tools change the damage', () => {
    const hit = (active: PokemonInPlay, foe = mon(), prepare?: (state: GameState) => void) => {
      const state = game(active, { foe });
      prepare?.(state);
      return attack(state, 'Hit');
    };
    const dealt = (state: GameState) => damage(side(state, 'bot').active);
    expect(dealt(hit(mon({ tools: ['SVI-197'] })))).toBe(60);
    expect(dealt(hit(mon({ tools: ['SVI-169'] })))).toBe(50);
    expect(dealt(hit(mon({ tools: ['SVI-169'] }), mon(), (s) => side(s, 'bot').prizes.pop()))).toBe(
      80,
    );
    expect(dealt(hit(mon(), mon({ tools: ['SVI-192'] }, { type: 'Fighting' })))).toBe(20);
    expect(dealt(hit(mon(), mon({ tools: ['SVI-192'] })))).toBe(50);
    expect(damage(side(hit(mon(), mon({ tools: ['SVI-193'] }))).active)).toBe(20);
  });

  it('Exp. Share: one Basic Energy to each Benched holder', () => {
    const holder = () => mon({ tools: ['SVI-174'] });
    let state = game(mon(), {
      foe: mon({ energyCards: [energy('Fire'), energy('Water'), energy('Fire')] }, { hp: 50 }),
      foeBench: [mon(), holder(), holder()],
    });
    state = attack(state, 'Hit');
    expect(state.pendingAttach).toMatchObject({
      player: 'bot',
      fixedTarget: 1,
      source: 'Exp. Share',
    });
    const placed = act(state, { type: 'ResolveAttach', player: 'bot', card: 1, target: 1 });
    expect(placed.pendingAttach).toMatchObject({
      fixedTarget: 2,
      cards: [energy('Fire'), energy('Fire')],
    });
    const done = act(placed, { type: 'FinishAttach', player: 'bot' });
    expect(done.players.bot.bench.map((found) => found.energyCards)).toEqual([
      [],
      [energy('Water')],
      [],
    ]);
    expect(done.players.bot.discard.filter((id) => id === energy('Fire'))).toHaveLength(2);
  });
});
