import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
import { applyAction } from './actions';
import { actingPlayer, chooseAction } from '../ai/bot';
import { applyStatus, clearStatus } from './status';
import { ATTACK_EFFECTS, botChoicePicks } from './effects';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';

/** Batch P1 and P2: chosen-target and Bench damage, damage scaled by counters and Pokémon, damage counters, self-switches. */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  type: 'Colorless',
  abilities: undefined,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 990,
  attacks: [],
  ...overrides,
});
/** Overrides for a card, and for the Pokémon in play (Energy, counters, ...): the two kinds are told apart by name. */
type MonOverrides = Partial<CardDef> &
  Partial<
    Pick<PokemonInPlay, 'energyCards' | 'damageCounters' | 'evolvedFrom' | 'turnPlayed' | 'tools'>
  >;
const IN_PLAY_KEYS = ['energyCards', 'damageCounters', 'evolvedFrom', 'turnPlayed', 'tools'];
const mon = (overrides: MonOverrides = {}, extra: Partial<PokemonInPlay> = {}) => {
  const entries = Object.entries(overrides);
  const card = Object.fromEntries(entries.filter(([key]) => !IN_PLAY_KEYS.includes(key)));
  const inPlay = Object.fromEntries(entries.filter(([key]) => IN_PLAY_KEYS.includes(key)));
  return makeMon(wall(card), { ...inPlay, ...extra });
};
const hurt = (counters: number, overrides: MonOverrides = {}) =>
  mon({ ...overrides, damageCounters: counters });

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const grass = basicEnergyOf('Grass')!.id;

interface Board {
  self?: Partial<PokemonInPlay>;
  ownBench?: PokemonInPlay[];
  foeActive?: PokemonInPlay;
  foeBench?: PokemonInPlay[];
  /** Anything else about the game. */
  tweak?: (state: GameState) => void;
}

function setup(key: string, board: Board = {}): { state: GameState; index: number; card: CardDef } {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost), ...board.self }),
  );
  state = withBench(state, 'player', board.ownBench ?? [mon()]);
  state = withActive(state, 'bot', board.foeActive ?? mon());
  state = withBench(state, 'bot', board.foeBench ?? [mon(), mon()]);
  board.tweak?.(state);
  if (cardName === "Team Rocket's Mewtwo ex") {
    // Power Saver: 4 Team Rocket's Pokémon in play.
    const side = state.players.player;
    for (const benched of side.bench)
      benched.card = { ...benched.card, name: "Team Rocket's Bench" };
    while (side.bench.length < 3) {
      side.bench.push(
        makeMon(
          { ...wall(), name: "Team Rocket's Filler" },
          { instanceId: `filler-${side.bench.length}` },
        ),
      );
    }
  }
  return { state, index, card };
}
const attack = (key: string, board?: Board): GameState => {
  const { state, index } = setup(key, board);
  const done = applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
  expect(done, key).not.toBe(state);
  return done;
};
const answer = (state: GameState, picks: number[]): GameState => {
  const next = applyAction(state, {
    type: 'ResolveChoice',
    player: state.pendingChoice!.player,
    picks,
  });
  expect(next).not.toBe(state);
  return next;
};
/** Let the bot answer every question that is left; each of its answers must be legal. */
const botFinishes = (state: GameState): GameState => {
  let current = state;
  for (let guard = 0; current.pendingChoice && guard < 20; guard += 1) {
    const choice = current.pendingChoice;
    const picks = botChoicePicks(current, choice);
    expect(picks.length).toBeGreaterThanOrEqual(choice.min);
    expect(picks.length).toBeLessThanOrEqual(choice.max);
    current = answer(current, picks);
  }
  expect(current.pendingChoice).toBeNull();
  return current;
};
const foeDamage = (state: GameState): number[] =>
  [state.players.bot.active!, ...state.players.bot.bench].map((p) => p.damageCounters * 10);
const ownDamage = (state: GameState): number[] =>
  [state.players.player.active!, ...state.players.player.bench].map((p) => p.damageCounters * 10);
const printed = (card: CardDef, name: string) => card.attacks!.find((a) => a.name === name)!.damage;

describe('Switching this Pokémon with a Benched one', () => {
  const required = [
    'Accelgor|Poisonous Ploy',
    'Croconaw|Reverse Thrust',
    'Feebas|Leap Out',
    'Mega Zeraora ex|Zepto Turn',
    'Ninjask|U-turn',
    'Salazzle ex|Dire Nails',
    'Spewpa|Wander About',
  ];
  const optional = ['Flygon ex|Reversing Storm', 'Mega Latias ex|Strafe', 'Noivern ex|Strafe'];

  it('must switch: the chosen Benched Pokémon takes the Active Spot, and the attacker goes to the Bench', () =>
    eachRow(required, (key) => {
      const first = mon({ name: 'First' });
      const second = mon({ name: 'Second' });
      const asked = attack(key, { ownBench: [first, second] });
      expect(asked.pendingChoice?.min).toBe(1);
      const done = answer(asked, [1]);
      expect(done.players.player.active!.card.name).toBe('Second');
      expect(done.players.player.bench.map((p) => p.card.name)).toContain(key.split('|')[0]);
      // The bot gives a legal answer too.
      expect(botFinishes(asked).players.player.active!.card.name).not.toBe(key.split('|')[0]);
    }));

  it('may switch: no pick keeps it Active, and the bot can answer', () =>
    eachRow(optional, (key) => {
      const asked = attack(key, { ownBench: [mon({ name: 'First' }), mon({ name: 'Second' })] });
      expect(asked.pendingChoice?.min).toBe(0);
      expect(answer(asked, []).players.player.active!.card.name).toBe(key.split('|')[0]);
      expect(answer(asked, [0]).players.player.active!.card.name).toBe('First');
      botFinishes(asked);
    }));

  it('Poisonous Ploy and Dire Nails also give the Defending Pokémon their Special Conditions', () =>
    eachRow(
      [
        ['Accelgor|Poisonous Ploy', ['Confused', 'Poisoned']],
        ['Salazzle ex|Dire Nails', ['Burned', 'Poisoned']],
      ] as [string, string[]][],
      (key, conditions) => {
        const done = attack(key, { ownBench: [mon(), mon()] });
        expect([...done.players.bot.active!.status].sort()).toEqual([...conditions].sort());
      },
    ));
});

describe('Damage to 1 Benched Pokémon (and the Defending Pokémon)', () => {
  const rows: [string, number][] = [
    ['Farigiraf ex|Dirty Beam', 30],
    ['Glaceon ex|Frost Bullet', 30],
    ["Hop's Zacian ex|Insta-Strike", 30],
    ["Marnie's Grimmsnarl ex|Shadow Bullet", 30],
    ['Lucario|Aura Sphere', 60],
    ['Mega Starmie ex|Jetting Blow', 50],
    ['Prinplup|Targeted Dive', 70],
  ];

  it('the chosen Benched Pokémon takes N with no Weakness; the Active takes the printed damage', () =>
    eachRow(rows, (key, amount) => {
      const { card } = setup(key);
      const weak = () => mon({ weakness: card.type });
      const asked = attack(key, { foeBench: [weak(), weak()] });
      expect(asked.pendingChoice?.options).toHaveLength(2);
      const done = answer(asked, [1]);
      expect(foeDamage(done).slice(1)).toEqual([0, amount]);
      expect(foeDamage(done)[0]).toBe(printed(card, key.split('|')[1]));
      // The bot picks something legal.
      expect(
        foeDamage(botFinishes(asked))
          .slice(1)
          .filter((d) => d === amount),
      ).toHaveLength(1);
    }));

  it('goes through dealAttackDamage: the Benched Pokémon records the damage it took (Juggernaut Horn)', () => {
    const done = answer(attack('Lucario|Aura Sphere'), [0]);
    expect(done.players.bot.bench[0].attackDamageTaken).toEqual({
      turn: 4,
      amount: 60,
    });
  });

  it('a Benched Pokémon that would be Knocked Out is, and its player takes a Prize', () => {
    const done = answer(attack('Lucario|Aura Sphere', { foeBench: [mon({ hp: 50 }), mon()] }), [0]);
    expect(done.players.bot.bench).toHaveLength(1);
    expect(done.players.player.prizes).toHaveLength(5);
  });

  it('Piercing Drill and Magical Bullet may only pick a Benched Pokémon that has damage counters', () =>
    eachRow(
      [
        ['Excadrill ex|Piercing Drill', 60],
        ['Meowscarada ex|Magical Bullet', 120],
      ] as [string, number][],
      (key, amount) => {
        const none = attack(key);
        expect(none.pendingChoice).toBeNull();
        expect(foeDamage(none).slice(1)).toEqual([0, 0]);
        const asked = attack(key, { foeBench: [mon(), hurt(2)] });
        // One Pokémon can be picked: it is hit at once.
        expect(foeDamage(asked).slice(1)).toEqual([0, 20 + amount]);
        const many = attack(key, { foeBench: [hurt(1), hurt(2)] });
        expect(many.pendingChoice?.options).toHaveLength(2);
        expect(foeDamage(botFinishes(many)).reduce((a, b) => a + b)).toBe(
          printed(named(key.split('|')[0], key.split('|')[1]), key.split('|')[1]) + 30 + amount,
        );
      },
    ));

  it('Psyspear needs 2 Energy more than its cost', () => {
    const none = attack('Deoxys|Psyspear');
    expect(none.pendingChoice).toBeNull();
    expect(foeDamage(none).slice(1)).toEqual([0, 0]);
    const { card } = setup('Deoxys|Psyspear');
    const cost = card.attacks!.find((a) => a.name === 'Psyspear')!.cost;
    const asked = attack('Deoxys|Psyspear', {
      self: { energyCards: [...energyFor(cost), fire, fire] },
    });
    expect(foeDamage(answer(asked, [0])).slice(1)).toEqual([120, 0]);
  });
});

describe('Damage to several Pokémon the player picks', () => {
  it('Aqua Split, Obsidian: 2 different Benched Pokémon take N each', () =>
    eachRow(
      [
        ["Cynthia's Milotic|Aqua Split", 30],
        ['Hydreigon ex|Obsidian', 130],
      ] as [string, number][],
      (key, amount) => {
        const bench = () => [mon(), mon(), mon()];
        const asked = attack(key, { foeBench: bench() });
        expect(asked.pendingChoice).toMatchObject({ min: 2, max: 2 });
        expect(foeDamage(answer(asked, [0, 2])).slice(1)).toEqual([amount, 0, amount]);
        expect(
          foeDamage(botFinishes(asked))
            .slice(1)
            .filter((d) => d === amount),
        ).toHaveLength(2);
        // With only 2 Benched Pokémon both are hit with no question.
        const forced = attack(key, { foeBench: [mon(), mon()] });
        expect(forced.pendingChoice).toBeNull();
        expect(foeDamage(forced).slice(1)).toEqual([amount, amount]);
      },
    ));

  it('Hazardous Greed does it only with 3 or fewer cards in the deck', () => {
    const lean = attack('Wo-Chien|Hazardous Greed', {
      tweak: (s) => (s.players.player.deck = s.players.player.deck.slice(0, 3)),
    });
    expect(foeDamage(lean).slice(1)).toEqual([120, 120]);
    expect(foeDamage(attack('Wo-Chien|Hazardous Greed')).slice(1)).toEqual([0, 0]);
  });

  it('Dual Bolt and Split Bomb: any 2 of their Pokémon, Weakness on the Active only', () =>
    eachRow(
      [
        ['Electivire ex|Dual Bolt', 50, 'Lightning'],
        ['Mega Eelektross ex|Split Bomb', 60, 'Lightning'],
      ] as [string, number, CardDef['weakness']][],
      (key, amount, weakness) => {
        const asked = attack(key, {
          foeActive: mon({ weakness }),
          foeBench: [mon({ weakness }), mon({ weakness })],
        });
        expect(asked.pendingChoice?.options).toHaveLength(3);
        expect(foeDamage(answer(asked, [0, 2]))).toEqual([amount * 2, 0, amount]);
        botFinishes(asked);
      },
    ));

  it('Oil Salvo: 6 picks of 20 each, the same Pokémon again if wished, no Weakness on the Active', () => {
    let state = attack('Arboliva ex|Oil Salvo', { foeActive: mon({ weakness: 'Grass' }) });
    const picks = [0, 0, 1, 2, 0, 1];
    for (const pick of picks) state = answer(state, [pick]);
    expect(state.pendingChoice).toBeNull();
    expect(foeDamage(state)).toEqual([60, 40, 20]);
    expect(foeDamage(botFinishes(attack('Arboliva ex|Oil Salvo'))).reduce((a, b) => a + b)).toBe(
      120,
    );
  });

  it('one Pokémon of theirs: Garnet Volley, Quick Dive, Thunderburst Storm (per Energy), Hydro Jet (per [W])', () =>
    eachRow(
      [
        ['Cinderace ex|Garnet Volley', 180, undefined],
        ['Vikavolt|Quick Dive', 50, undefined],
        // the Energy that pays its cost, and 2 more
        ['Raging Bolt|Thunderburst Storm', 120, 'cost+2'],
        ['Seaking|Hydro Jet', 90, [fire, water, water, water]],
      ] as [string, number, string[] | 'cost+2' | undefined][],
      (key, amount, energy) => {
        const { card } = setup(key);
        const cost = card.attacks!.find((a) => a.name === key.split('|')[1])!.cost;
        const energyCards = energy === 'cost+2' ? [...energyFor(cost), fire, fire] : energy;
        const asked = attack(key, { self: energyCards ? { energyCards } : {} });
        expect(asked.pendingChoice?.options).toHaveLength(3);
        expect(foeDamage(answer(asked, [2]))).toEqual([0, 0, amount]);
        botFinishes(asked);
      },
    ));

  it('Hydro Jet with no [W] Energy does nothing, and the Active takes Weakness', () => {
    const none = attack('Seaking|Hydro Jet');
    expect(none.pendingChoice).toBeNull();
    const asked = attack('Cinderace ex|Garnet Volley', { foeActive: mon({ weakness: 'Fire' }) });
    expect(foeDamage(answer(asked, [0]))[0]).toBe(360);
  });
});

describe('Discarding Energy, then damage', () => {
  it('Dual Tail: discards 2 (chosen), then 60 to each of 2 Pokémon', () => {
    const { card } = setup('Ambipom|Dual Tail');
    const energy = [...energyFor(card.attacks!.find((a) => a.name === 'Dual Tail')!.cost), water];
    const asked = attack('Ambipom|Dual Tail', { self: { energyCards: energy } });
    expect(asked.pendingChoice?.handler).toBe('discardEnergyCards');
    const targets = answer(asked, [0, 1]);
    expect(targets.players.player.active!.energyCards).toHaveLength(2);
    expect(targets.pendingChoice?.handler).toBe('trifrost');
    expect(foeDamage(answer(targets, [0, 1]))).toEqual([60, 60, 0]);
    expect(foeDamage(botFinishes(asked)).filter((d) => d === 60)).toHaveLength(2);
  });

  it('Inferno Kick Flurry and Mirage Barrage discard 2 as well', () =>
    eachRow(
      [
        ['Blaziken|Inferno Kick Flurry', 120],
        ['Greninja ex|Mirage Barrage', 120],
      ] as [string, number][],
      (key, amount) => {
        const done = botFinishes(attack(key));
        expect(done.players.player.active!.energyCards).toHaveLength(1);
        expect(foeDamage(done).filter((d) => d >= amount).length).toBeGreaterThanOrEqual(1);
      },
    ));

  it('Spit Shot, Feather Shot and Explosion Y: discard all (3 for Explosion Y), then damage to 1 Pokémon', () =>
    eachRow(
      [
        ['Cramorant|Spit Shot', 120, 0],
        ['Dartrix|Feather Shot', 90, 0],
        ['Mega Charizard Y ex|Explosion Y', 280, 0],
      ] as [string, number, number][],
      (key, amount, left) => {
        // All the Energy goes at once (3 of 3 for Explosion Y), then the target is asked.
        const done = answer(attack(key), [2]);
        expect(done.players.player.active!.energyCards).toHaveLength(left);
        expect(foeDamage(done)).toContain(amount);
      },
    ));

  it('Crimson Blaster discards only the [R] Energy, then 180 to a Benched Pokémon', () => {
    const asked = attack('Armarouge|Crimson Blaster', {
      self: { energyCards: [fire, fire, water, fire] },
    });
    expect(asked.players.player.active!.energyCards).toEqual([water]);
    expect(foeDamage(answer(asked, [1]))).toEqual([0, 0, 180]);
  });
});

describe('Damage scaled by damage counters, Pokémon and conditions', () => {
  const foeHurt: Board = { foeActive: hurt(4), foeBench: [hurt(1), hurt(1)] };
  const selfHurt = (n: number): Board => ({ self: { damageCounters: n } });
  const benchHurt = (counters: number, name = 'Bench'): Board => ({
    ownBench: [mon({ name }, { damageCounters: counters }), mon()],
  });
  const foeBenchOf = (count: number): Board => ({
    foeBench: Array.from({ length: count }, () => mon()),
  });
  const cubone = (counters: number) => mon({ name: 'Cubone' }, { damageCounters: counters });

  // [attack, board, the damage it does to the Defending Pokémon]
  const rows: [string, Board, number][] = [
    // damage counters on the Defending Pokémon (4) and on all their Pokémon (6)
    ['Bloodmoon Ursaluna|Mad Bite', foeHurt, 100 + 30 * 4],
    ['Brute Bonnet|Relentless Punches', foeHurt, 50 + 50 * 4],
    ['Girafarig|Psychic Assault', foeHurt, 20 + 10 * 4],
    ['Lycanroc|Clamping Fangs', foeHurt, 40 + 40 * 4],
    ['Galarian Obstagoon|Scarring Shout', foeHurt, 70 * 4],
    ['Glalie|Damage Beat', foeHurt, 20 * 4],
    ['Shedinja|Damage Beat', foeHurt, 20 * 4],
    ['Liepard|Follow-Up Claw', foeHurt, 20 * 4],
    ['Azelf|Neurokinesis', foeHurt, 10 + 10 * 6],
    ['Trevenant|Overwhelming Pain', foeHurt, 60 + 10 * 6],
    // damage counters on this Pokémon (3)
    ['Duraludon|Raging Hammer', selfHurt(3), 80 + 10 * 3],
    ['Scovillain ex|Spicy Rage', selfHurt(3), 10 + 70 * 3],
    ['Feebas|Flail', selfHurt(3), 10 * 3],
    ['Hearthflame Mask Ogerpon ex|Wrathful Hearth', selfHurt(3), 20 * 3],
    ['Tyrunt|Get Angry', selfHurt(3), 20 * 3],
    ['Mega Pyroar ex|Fiery Big Bang', selfHurt(3), 290 - 30],
    ['Mega Pyroar ex|Fiery Big Bang', selfHurt(29), 0],
    // damage counters on Benched Pokémon of a kind
    [
      "Cynthia's Spiritomb|Raging Curse",
      { ownBench: [mon({ name: "Cynthia's Gible" }, { damageCounters: 2 }), hurt(5)] },
      20,
    ],
    [
      'Raticate|Retaliatory Incisors',
      {
        ownBench: [
          mon({ name: 'Rattata' }, { damageCounters: 2 }),
          hurt(5),
          mon({ name: 'Rattata' }, { damageCounters: 1 }),
        ],
      },
      120,
    ],
    // Pokémon in play
    ['Aggron|Angry Slam', { ...selfHurt(1), ownBench: [hurt(2), hurt(0), hurt(1)] }, 150],
    [
      'Armarouge|Flame Legion',
      {
        ownBench: [
          mon({}, { energyCards: [fire] }),
          mon({}, { energyCards: [water] }),
          mon({}, { energyCards: [fire, fire] }),
        ],
      },
      40 + 40 * 2,
    ],
    ['Gourgeist ex|Horrifying Rondo', { ownBench: [hurt(1), hurt(0), hurt(3)] }, 30 + 50 * 2],
    ['Gengar|Mind Jack', foeBenchOf(3), 10 + 30 * 3],
    ['Zoroark|Mind Jack', foeBenchOf(3), 30 * 3],
    ['Zeraora|Combat Thunder', foeBenchOf(3), 20 + 20 * 3],
    [
      'Igglybuff|Bouncy Circle',
      { ownBench: [mon({ hp: 30 }), mon({ hp: 40 }), mon({ hp: 30 })] },
      60,
    ],
    [
      'Relicanth|Fossil Beatdown',
      {
        ownBench: [
          mon({ name: 'Antique Sail Fossil' }),
          mon(),
          mon({ name: 'Antique Cover Fossil' }),
        ],
      },
      10 + 30 * 2,
    ],
    ['Skeledirge|Torcherto', { ownBench: [mon(), mon()], ...foeBenchOf(3) }, 60 + 20 * 5],
    ['Toucannon|Feather Rondo', { ownBench: [mon()], ...foeBenchOf(2) }, 60 + 20 * 3],
    ['Tapu Koko ex|Linked Lightning', { ownBench: [mon(), mon()] }, 60 + 20 * 2],
    ['Terapagos ex|Unified Beatdown', { ownBench: [mon(), mon(), mon()] }, 30 * 3],
    [
      'Zoroark|Illusory Hijacking',
      { foeBench: [mon({ tags: ['ex'] }), mon({ name: 'Pikachu V' }), mon()] },
      60 * 2,
    ],
    // a bonus when damage counters are on a Pokémon
    ["Arven's Mabosstiff ex|Vigorous Tackle", {}, 30 + 120],
    ["Arven's Mabosstiff ex|Vigorous Tackle", selfHurt(1), 30],
    ['Chi-Yu|Whirling Envy', selfHurt(2), 20 + 90],
    ['Chi-Yu|Whirling Envy', selfHurt(1), 20],
    ['Hawlucha|Vengeful Kick', benchHurt(1), 30 + 60],
    ['Hawlucha|Vengeful Kick', {}, 30],
    ['Hisuian Arcanine|Proud Fangs', benchHurt(1), 30 + 90],
    ['Mega Darkrai ex|Dusk Raid', benchHurt(1), 110 + 110],
    ['Mega Darkrai ex|Dusk Raid', {}, 110],
    ['Marowak|Bone Vengeance', { ownBench: [cubone(1)] }, 60 + 120],
    ['Marowak|Bone Vengeance', { ownBench: [cubone(0), hurt(2)] }, 60],
    ['Mega Feraligatr ex|Mortal Crunch', { foeActive: hurt(1) }, 200 + 200],
    ['Mega Feraligatr ex|Mortal Crunch', {}, 200],
    ['Mega Golisopod ex|Finishing Blow', { foeActive: hurt(1) }, 60 + 160],
    ['Miraidon ex|Repulsion Bolt', { foeActive: hurt(1) }, 60 + 100],
    ['Umbreon ex|Lunatic Claw', { foeActive: hurt(1) }, 100 + 140],
    ['Mega Mawile ex|Huge Bite', { foeActive: hurt(1) }, 30],
    ['Mega Mawile ex|Huge Bite', {}, 260],
    ['Mega Sharpedo ex|Hungry Jaws', selfHurt(1), 120 + 150],
    ['Mega Sharpedo ex|Hungry Jaws', {}, 120],
    ['Stunfisk ex|Flopping Trap', selfHurt(1), 100 + 100],
    ['Stunfisk ex|Flopping Trap', {}, 100],
  ];

  it('the Defending Pokémon takes what the card says', () =>
    eachRow(rows, (key, board, expected) => {
      const before = (board.foeActive?.damageCounters ?? 0) * 10;
      const done = attack(key, board);
      expect(foeDamage(done)[0] - before).toBe(expected);
      expect(done.pendingChoice).toBeNull();
    }));

  it("Raging Curse and Whirling Envy aren't affected by Weakness", () =>
    eachRow(
      [
        [
          "Cynthia's Spiritomb|Raging Curse",
          { ownBench: [mon({ name: "Cynthia's Gible" }, { damageCounters: 2 })] },
          20,
        ],
        ['Chi-Yu|Whirling Envy', selfHurt(2), 110],
      ] as [string, Board, number][],
      (key, board, expected) => {
        const done = attack(key, {
          ...board,
          foeActive: mon({ weakness: named(key.split('|')[0]).type }),
        });
        expect(foeDamage(done)[0]).toBe(expected);
      },
    ));

  it('Everyone Explode Now: 50 per Drifloon / Drifblim, then 30 to each of them (this one too), Knocking Out a frail one', () => {
    const frail = makeMon({ ...named('Drifloon'), hp: 30 });
    const done = attack('Drifblim|Everyone Explode Now', {
      ownBench: [frail, makeMon(named('Drifloon')), mon()],
    });
    expect(foeDamage(done)[0]).toBe(150);
    expect(ownDamage(done)).toEqual([30, 30, 0]);
    expect(done.players.player.bench).toHaveLength(2);
    expect(done.players.bot.prizes).toHaveLength(5);
  });

  it('Stealthy Slash and Strike the Sleeper: damage per counter on the Pokémon picked', () => {
    const foeBench = [hurt(3), hurt(0), hurt(1)];
    const slash = attack('Greninja ex|Stealthy Slash', { foeBench });
    expect(slash.pendingChoice?.options).toHaveLength(4);
    expect(foeDamage(answer(slash, [1]))).toEqual([0, 120, 0, 10]);
    expect(foeDamage(answer(slash, [2]))).toEqual([0, 30, 0, 10]);
    // The bot goes for the most damage.
    expect(foeDamage(botFinishes(slash))[1]).toBe(120);
    const sneak = attack("Team Rocket's Sneasel|Strike the Sleeper", { foeBench });
    expect(sneak.pendingChoice?.options).toHaveLength(3);
    expect(foeDamage(answer(sneak, [0]))).toEqual([0, 90, 0, 10]);
    expect(foeDamage(botFinishes(sneak))[1]).toBe(90);
    // A Pokémon with no counters takes nothing, and the Active takes Weakness.
    expect(foeDamage(answer(sneak, [1]))[2]).toBe(0);
    const weak = attack('Greninja ex|Stealthy Slash', {
      foeActive: hurt(2, { weakness: named('Greninja ex', 'Stealthy Slash').type }),
    });
    expect(foeDamage(answer(weak, [0]))[0]).toBe(20 + 60 * 2);
  });

  it("Unified Beatdown can't be used on the first turn when going second", () => {
    const unavailable = ATTACK_EFFECTS['Terapagos ex|Unified Beatdown'].unavailable!;
    expect(unavailable(advanceTo(mainState('bot'), 2), 'player')).toMatch(/first turn/);
    expect(unavailable(advanceTo(mainState('bot'), 4), 'player')).toBeNull();
  });
});

describe('Damage counters and healing', () => {
  const withAbility = (extra: Partial<CardDef> = {}) =>
    mon({ abilities: [{ name: 'Ability', effect: '' }], ...extra });

  it('Law of the Underworld: 6 counters on each Pokémon with an Ability, both sides', () => {
    const done = attack('Cofagrigus|Law of the Underworld', {
      ownBench: [withAbility(), mon()],
      foeActive: withAbility(),
      foeBench: [mon(), withAbility()],
    });
    expect(ownDamage(done).slice(1)).toEqual([60, 0]);
    expect(foeDamage(done)).toEqual([60, 0, 60]);
    // Only working Abilities count: Legendary Pyroduct turns off those of Evolution Pokémon.
    const pyroduct = Object.values(CARD_DB).find((c) => c.name === 'Legendary Pyroduct')!.id;
    const off = attack('Cofagrigus|Law of the Underworld', {
      foeActive: withAbility({ evolvesFrom: 'Something' }),
      foeBench: [withAbility(), mon()],
      tweak: (state) => {
        state.stadium = pyroduct;
      },
    });
    expect(foeDamage(off)).toEqual([0, 60, 0]);
  });

  it('Painful Memories: 2 on each of theirs; Corrosive Winds: 2 on each that has any', () => {
    const foe: Board = { foeActive: hurt(1), foeBench: [mon(), hurt(3)] };
    expect(foeDamage(attack('Uxie|Painful Memories', foe))).toEqual([30, 20, 50]);
    expect(foeDamage(attack('Yveltal|Corrosive Winds', foe))).toEqual([30, 0, 50]);
  });

  it('Furtive Drop: 1 counter on the Defending Pokémon', () =>
    expect(foeDamage(attack('Poltchageist|Furtive Drop'))[0]).toBe(10));

  it('Hex Hurl: 2 counters on Benched Pokémon, one at a time, in any way', () => {
    const asked = attack('Flutter Mane|Hex Hurl');
    expect(asked.pendingChoice?.options).toHaveLength(2);
    const second = answer(asked, [1]);
    expect(second.pendingChoice).not.toBeNull();
    const done = answer(second, [1]);
    expect(foeDamage(done)).toEqual([90, 0, 20]);
    expect(
      foeDamage(botFinishes(asked))
        .slice(1)
        .reduce((a, b) => a + b),
    ).toBe(20);
  });

  it('Cursed Drop: 4 counters on any of their Pokémon, one at a time', () => {
    let state = attack('Sinistcha|Cursed Drop');
    for (const pick of [0, 2, 2, 1]) state = answer(state, [pick]);
    expect(state.pendingChoice).toBeNull();
    expect(foeDamage(state)).toEqual([10, 10, 20]);
    expect(foeDamage(botFinishes(attack('Sinistcha|Cursed Drop'))).reduce((a, b) => a + b)).toBe(
      40,
    );
  });

  it('Chaotic Pain 13, Ominous Eyes 3, Sneaky Placement 2: on 1 Pokémon of theirs', () =>
    eachRow(
      [
        ['Gengar ex|Chaotic Pain', 13],
        ['Yamask|Ominous Eyes', 3],
        ['Swirlix|Sneaky Placement', 2],
      ] as [string, number][],
      (key, counters) => {
        const asked = attack(key);
        expect(asked.pendingChoice?.options).toHaveLength(3);
        expect(foeDamage(answer(asked, [1]))).toEqual([0, counters * 10, 0]);
        expect(foeDamage(botFinishes(asked)).reduce((a, b) => a + b)).toBe(counters * 10);
      },
    ));

  it('Phantasmal Barrage discards all Energy, then 12 counters on 1 of theirs', () => {
    const asked = attack('Spectrier|Phantasmal Barrage');
    expect(asked.players.player.active!.energyCards).toEqual([]);
    expect(foeDamage(answer(asked, [2]))).toEqual([0, 0, 120]);
  });

  it('Re-Brew: 2 counters per Basic [G] Energy in the discard pile, and they are shuffled into the deck', () => {
    const done = attack('Sinistcha ex|Re-Brew', {
      tweak: (s) => (s.players.player.discard = [grass, fire, grass, grass]),
    });
    expect(done.players.player.discard).toEqual([fire]);
    const deck = done.players.player.deck.length;
    expect(deck).toBeGreaterThan(3);
    expect(foeDamage(answer(done, [0]))).toEqual([60, 0, 0]);
    // None: nothing to place.
    expect(attack('Sinistcha ex|Re-Brew').pendingChoice).toBeNull();
  });

  it('Moss Agate heals 100 from each Benched Pokémon (not the Active one)', () => {
    const done = attack('Leafeon ex|Moss Agate', {
      self: { damageCounters: 12 },
      ownBench: [hurt(15), hurt(4)],
    });
    expect(ownDamage(done)).toEqual([120, 50, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// Batch P2
// ---------------------------------------------------------------------------------------------

/** Let the bot answer everything that is pending (questions, searches, attachments), each answer legal. */
const botPlaysOut = (state: GameState): GameState => {
  let current = state;
  for (
    let guard = 0;
    (current.pendingChoice || current.pendingSearch || current.pendingAttach) && guard < 40;
    guard += 1
  ) {
    const next = applyAction(current, chooseAction(current, actingPlayer(current)));
    expect(next).not.toBe(current);
    current = next;
  }
  expect(current.pendingChoice ?? current.pendingSearch ?? current.pendingAttach).toBeFalsy();
  return current;
};
const mist = named('Mist Energy').id;
const dark = basicEnergyOf('Darkness')!.id;
const logged = (state: GameState, text: string): boolean => state.log.some((l) => l.includes(text));
const foeBench = (state: GameState): PokemonInPlay[] => state.players.bot.bench;
const ownBenchOf = (state: GameState): PokemonInPlay[] => state.players.player.bench;
const unavailable = (key: string, board: Board = {}): boolean => {
  const { state, index } = setup(key, board);
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index }) === state;
};

describe('Batch P2: damage to each of a set (hitEach)', () => {
  it('each of their Pokémon takes N, with Weakness on the Active only (Spinning Tail, Chilling Wings)', () =>
    eachRow(
      [
        ["Team Rocket's Arbok|Spinning Tail", 30],
        ['Frosmoth|Chilling Wings', 20],
      ] as [string, number][],
      (key, amount) => {
        const { card } = setup(key);
        const weak = () => mon({ weakness: card.type });
        const done = attack(key, { foeActive: weak(), foeBench: [weak(), mon()] });
        expect(foeDamage(done)).toEqual([2 * amount, amount, amount]);
        expect(ownDamage(done)).toEqual([0, 0]);
        if (key.startsWith('Frosmoth')) expect(logged(done, 'is now Asleep')).toBe(true);
      },
    ));

  it('each of their Benched Pokémon takes N; the Defending Pokémon only its printed damage (Wide Blast, Blizzard)', () =>
    eachRow(
      [
        ['Salamence ex|Wide Blast', 50],
        ["N's Vanilluxe|Blizzard", 10],
      ] as [string, number][],
      (key, amount) => {
        const { card } = setup(key);
        const done = attack(key, { foeBench: [mon(), mon()] });
        expect(foeDamage(done)).toEqual([printed(card, key.split('|')[1]), amount, amount]);
        expect(ownDamage(done)).toEqual([0, 0]);
      },
    ));

  it('goes through dealAttackDamage (Juggernaut Horn records it) and no Weakness on the Bench', () => {
    const { card } = setup('Salamence ex|Wide Blast');
    const done = attack('Salamence ex|Wide Blast', { foeBench: [mon({ weakness: card.type })] });
    expect(foeBench(done)[0].attackDamageTaken).toEqual({ turn: 4, amount: 50 });
    expect(foeDamage(done)[1]).toBe(50);
  });

  it('damage that is prevented on one Pokémon (a Tera Pokémon on the Bench) does not stop the others', () => {
    const done = attack('Salamence ex|Wide Blast', {
      foeBench: [mon({ tags: ['Tera'] }), mon()],
    });
    expect(foeDamage(done).slice(1)).toEqual([0, 50]);
  });

  it('a Benched Pokémon the damage Knocks Out is, and its player takes the Prize', () => {
    const done = attack('Salamence ex|Wide Blast', { foeBench: [mon({ hp: 50 }), mon()] });
    expect(foeBench(done)).toHaveLength(1);
    expect(done.players.player.prizes).toHaveLength(5);
  });

  it('Sky Wave hits both Benches; Super Sandstorm only Benched Pokémon that have damage counters, both sides', () => {
    const wave = attack('Emolga|Sky Wave', { ownBench: [mon()], foeBench: [mon(), mon()] });
    expect(foeDamage(wave)).toEqual([10, 10, 10]);
    expect(ownDamage(wave)).toEqual([0, 10]);
    const sand = attack('Hippowdon|Super Sandstorm', {
      ownBench: [hurt(1), mon()],
      foeBench: [mon(), hurt(2)],
    });
    expect(foeDamage(sand)).toEqual([150, 0, 60]);
    expect(ownDamage(sand)).toEqual([0, 50, 0]);
  });

  it('Billowing Heat Wave and Earthquake: 30 to each of your own Benched Pokémon, one that is Knocked Out gives a Prize', () =>
    eachRow(['Centiskorch|Billowing Heat Wave', 'Diggersby|Earthquake'], (key) => {
      const done = attack(key, { ownBench: [mon(), mon({ hp: 30 })], foeBench: [mon()] });
      expect(ownBenchOf(done)).toHaveLength(1);
      expect(ownDamage(done)).toEqual([0, 30]);
      expect(foeDamage(done)).toEqual([printed(setup(key).card, key.split('|')[1]), 0]);
      expect(done.players.bot.prizes).toHaveLength(5);
    }));

  it('Bench damage gets the reductions that apply to the Pokémon (lasting effects, Berries, Tools), on either side, but no Weakness', () => {
    const cut = (amount: number) => ({
      effects: [{ kind: 'damageReduction' as const, amount, source: 'test', from: 1, until: 99 }],
    });
    const occa = named('Occa Berry').id;
    // Own Bench (Centiskorch is [R]): a Berry takes 60 off and is discarded, a lasting effect takes 20 off.
    const own = attack('Centiskorch|Billowing Heat Wave', {
      ownBench: [mon({ tools: [occa] }), mon({}, cut(20)), mon({ weakness: 'Fire' })],
      foeBench: [mon()],
    });
    expect(ownDamage(own)).toEqual([0, 0, 10, 30]);
    expect(ownBenchOf(own)[0].tools).toEqual([]);
    expect(own.players.player.discard).toContain(occa);
    // Own Bench picked by the player (Girafarig, Dual Headbutt: 30 less 20).
    const picked = answer(
      attack('Girafarig|Dual Headbutt', { ownBench: [mon({}, cut(20)), mon()] }),
      [0],
    );
    expect(ownDamage(picked)).toEqual([0, 10, 0]);
    // Their Bench: spread (Salamence ex, Wide Blast, 50) and picked (Cacturne, Linear Attack) with a Thick Scale on a [N] Pokémon.
    const scale = named('Thick Scale').id;
    const spread = attack('Salamence ex|Wide Blast', {
      foeBench: [mon({}, cut(20)), mon({ weakness: 'Dragon' })],
    });
    expect(foeDamage(spread).slice(1)).toEqual([30, 50]);
    // Linear Attack does 30 to the picked Pokémon: the Thick Scale takes it all, without one it is all there.
    const hitBench = (tools: string[]) => {
      const asked = attack('Cacturne|Linear Attack', {
        foeBench: [mon({ type: 'Dragon', tools })],
      });
      const slot = asked.pendingChoice!.options.findIndex(
        (option) => option.kind === 'pokemon' && option.owner === 'bot' && option.slot === 0,
      );
      return foeDamage(answer(asked, [slot]))[1];
    };
    expect(hitBench([scale])).toBe(0);
    expect(hitBench([])).toBe(30);
  });

  it('Blizzard Burst: 10 for each Prize card they have taken, none when they have taken none', () => {
    const none = attack('Kyurem ex|Blizzard Burst', { foeBench: [mon(), mon()] });
    expect(foeDamage(none).slice(1)).toEqual([0, 0]);
    const three = attack('Kyurem ex|Blizzard Burst', {
      foeBench: [mon(), mon()],
      tweak: (state) => (state.players.bot.prizes = state.players.bot.prizes.slice(0, 3)),
    });
    expect(foeDamage(three).slice(1)).toEqual([30, 30]);
  });

  it('Ground Crasher: with a Stadium in play, 30 to each Benched Pokémon and the Stadium is discarded', () => {
    const stadium = CARD_LIST.find((c) => c.name === 'Academy at Night')!.id;
    const none = attack('Ting-Lu|Ground Crasher', { foeBench: [mon()] });
    expect(foeDamage(none).slice(1)).toEqual([0]);
    const done = attack('Ting-Lu|Ground Crasher', {
      foeBench: [mon(), mon()],
      tweak: (state) => {
        state.stadium = stadium;
        state.stadiumOwner = 'bot';
      },
    });
    expect(foeDamage(done).slice(1)).toEqual([30, 30]);
    expect(done.stadium).toBeNull();
    expect(done.players.bot.discard).toContain(stadium);
  });

  it('Sonic Peridot (ex and V) and Severe Squall (ex): no Weakness or Resistance even on the Active Pokémon', () =>
    eachRow(
      [
        ['Flygon ex|Sonic Peridot', 100],
        ['Vaporeon ex|Severe Squall', 60],
      ] as [string, number][],
      (key, amount) => {
        const { card } = setup(key);
        const ex = (extra: Partial<CardDef> = {}) =>
          mon({ tags: ['ex'], weakness: card.type, ...extra });
        const done = attack(key, {
          foeActive: ex(),
          foeBench: [
            ex(),
            mon({ weakness: card.type }),
            mon({ name: 'Zacian V', weakness: card.type }),
          ],
        });
        const v = key.startsWith('Flygon') ? amount : 0;
        expect(foeDamage(done)).toEqual([amount, amount, 0, v]);
        // The Weakness would have doubled it: a Pokémon that isn't one takes nothing.
        const plain = attack(key, { foeActive: mon({ weakness: card.type }) });
        expect(foeDamage(plain)[0]).toBe(0);
      },
    ));

  it('Nullifying Zero: a coin for each of their Pokémon; heads 150 (Weakness on the Active only), tails 0', () => {
    const { card } = setup('Mega Zygarde ex|Nullifying Zero');
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const done = attack('Mega Zygarde ex|Nullifying Zero', {
        foeActive: mon({ weakness: card.type }),
        foeBench: [mon({ weakness: card.type }), mon()],
        tweak: (state) => (state.rngState = seed),
      });
      const flips = (done.coinFlips ?? []).slice(-3);
      expect(flips).toHaveLength(3);
      expect(foeDamage(done)).toEqual(
        flips.map((flip, i) => (flip === 'heads' ? (i === 0 ? 300 : 150) : 0)),
      );
    }
    // Both outcomes occur among the seeds.
    const all = [1, 2, 3, 4, 5, 6].flatMap(
      (seed) =>
        attack('Mega Zygarde ex|Nullifying Zero', { tweak: (state) => (state.rngState = seed) })
          .coinFlips ?? [],
    );
    expect(new Set(all).size).toBe(2);
  });

  it('Dual Headbutt: 1 of your own Benched Pokémon takes 10; the bot picks the one it hurts least', () => {
    const asked = attack('Girafarig|Dual Headbutt', { ownBench: [mon({ hp: 10 }), mon()] });
    expect(asked.pendingChoice?.options).toHaveLength(2);
    expect(ownDamage(answer(asked, [1]))).toEqual([0, 0, 10]);
    // It avoids a Knock Out, and takes a Tera Pokémon (damage to it on the Bench is prevented).
    expect(botChoicePicks(asked, asked.pendingChoice!)).toEqual([1]);
    const tera = attack('Girafarig|Dual Headbutt', {
      ownBench: [mon(), mon({ tags: ['Tera'], hp: 10 })],
    });
    expect(botChoicePicks(tera, tera.pendingChoice!)).toEqual([1]);
    expect(ownDamage(botFinishes(tera))).toEqual([0, 0, 0]);
    expect(attack('Girafarig|Dual Headbutt', { ownBench: [] }).pendingChoice).toBeNull();
  });
});

describe('Batch P2: switching in, and moving Energy', () => {
  it('Follow Me and Drag Off: the chosen Benched Pokémon becomes their Active; Drag Off hits it for 30, Weakness counted', () => {
    const { card } = setup('Primeape|Drag Off');
    for (const key of ['Clefairy|Follow Me', 'Primeape|Drag Off']) {
      const asked = attack(key, {
        foeActive: mon({ name: 'Old' }),
        foeBench: [mon({ name: 'First' }), mon({ name: 'Second', weakness: card.type })],
      });
      expect(asked.pendingChoice?.options).toHaveLength(2);
      const done = answer(asked, [1]);
      expect(done.players.bot.active!.card.name).toBe('Second');
      expect(foeBench(done).map((p) => p.card.name)).toContain('Old');
      expect(done.players.bot.active!.damageCounters * 10).toBe(
        key.startsWith('Primeape') ? 60 : 0,
      );
      expect(botFinishes(asked).players.bot.active!.card.name).not.toBe('Old');
    }
  });

  it('a Benched Pokémon that an effect protects (Mist Energy) is not offered; with none left, nothing happens', () => {
    const asked = attack('Clefairy|Follow Me', {
      foeBench: [mon({ energyCards: [mist] }), mon({ name: 'Open' })],
    });
    // One Pokémon is left to pick: it is switched in at once.
    expect(asked.players.bot.active!.card.name).toBe('Open');
    const none = attack('Clefairy|Follow Me', { foeBench: [mon({ energyCards: [mist] })] });
    expect(none.pendingChoice).toBeNull();
    expect(none.players.bot.active!.energyCards).toHaveLength(0);
  });

  it('Cold Cyclone, Scorching Cyclone, Void Gale, Jet Cyclone: Energy from this Pokémon to a Benched one', () =>
    eachRow(
      [
        ['Frosmoth|Cold Cyclone', [water, water, fire], 1, 'Water'],
        ['Volcanion ex|Scorching Cyclone', [fire, fire, water], 1, undefined],
        ['Mega Gengar ex|Void Gale', [dark, dark, fire], 1, undefined],
        ['Yanmega ex|Jet Cyclone', [grass, grass, grass, fire, water], 3, undefined],
      ] as [string, string[], number, string | undefined][],
      (key, energy, count, type) => {
        const asked = attack(key, { self: { energyCards: energy } });
        const options = asked.pendingChoice!.options;
        // Cold Cyclone may only move a [W] Energy.
        expect(options).toHaveLength(type ? 2 : energy.length);
        const done = answer(
          asked,
          options.slice(0, count).map((_, i) => i),
        );
        expect(done.players.player.active!.energyCards).toHaveLength(energy.length - count);
        expect(ownBenchOf(done)[0].energyCards).toHaveLength(count);
        const bot = botFinishes(asked);
        expect(ownBenchOf(bot)[0].energyCards).toHaveLength(count);
      },
    ));

  it('the Energy goes to the Benched Pokémon picked when there are several; the bot picks one of them', () => {
    const asked = attack('Mega Gengar ex|Void Gale', {
      self: { energyCards: [dark, dark] },
      ownBench: [mon({ name: 'A' }), mon({ name: 'B' })],
    });
    const second = answer(answer(asked, [0]), [1]);
    expect(ownBenchOf(second).map((p) => p.energyCards.length)).toEqual([0, 1]);
    botFinishes(asked);
  });

  it('Tricky Steps and Jamming Wing: you may move an Energy from their Active to a Benched Pokémon of theirs', () =>
    eachRow(['Gengar ex|Tricky Steps', "Team Rocket's Zapdos|Jamming Wing"], (key) => {
      const board = {
        foeActive: mon({ energyCards: [fire, water] }),
        foeBench: [mon({ name: 'A' }), mon({ name: 'B' })],
      };
      const asked = attack(key, board);
      expect(asked.pendingChoice?.min).toBe(0);
      expect(answer(asked, []).players.bot.active!.energyCards).toHaveLength(2);
      const done = answer(answer(asked, [0]), [1]);
      expect(done.players.bot.active!.energyCards).toEqual([water]);
      expect(foeBench(done)[1].energyCards).toEqual([fire]);
      // The bot moves one, to the Pokémon that matters least.
      expect(botFinishes(asked).players.bot.active!.energyCards).toHaveLength(1);
      // An effect that stops the attack's effects on the Active Pokémon stops it.
      const guarded = attack(key, { ...board, foeActive: mon({ energyCards: [mist, fire] }) });
      expect(guarded.pendingChoice).toBeNull();
      expect(guarded.players.bot.active!.energyCards).toHaveLength(2);
    }));
});

describe('Batch P2: damage counters until HP is N, and multiplying them', () => {
  it('Swirling Resentment and Dastardly Jab: counters on the Defending Pokémon until its remaining HP is 50 / 10', () =>
    eachRow(
      [
        ['Hisuian Zoroark|Swirling Resentment', 50],
        ['Scolipede|Dastardly Jab', 10],
      ] as [string, number][],
      (key, left) => {
        const done = attack(key, { foeActive: mon({ hp: 200, weakness: setup(key).card.type }) });
        expect(foeDamage(done)[0]).toBe(200 - left);
        // Nothing when it has that little HP left already; effect prevention stops it.
        expect(foeDamage(attack(key, { foeActive: mon({ hp: 200 }) }))[0]).toBe(200 - left);
        const low = attack(key, { foeActive: hurt(19, { hp: 200 }) });
        expect(foeDamage(low)[0]).toBe(190);
        expect(
          foeDamage(attack(key, { foeActive: mon({ hp: 200, energyCards: [mist] }) }))[0],
        ).toBe(0);
        expect(ATTACK_EFFECTS[key].counters).toBeDefined();
      },
    ));

  it('Barite Jail: counters on each of their Benched Pokémon until its remaining HP is 100', () => {
    const done = attack('Palossand ex|Barite Jail', {
      foeActive: mon({ hp: 300 }),
      foeBench: [mon({ hp: 160 }), hurt(12, { hp: 200 }), mon({ hp: 100 })],
    });
    expect(foeDamage(done)).toEqual([0, 60, 120, 0]);
  });

  it('Snow Coating doubles the counters on each of their Pokémon; effect prevention protects one', () => {
    const done = attack("N's Vanilluxe|Snow Coating", {
      foeActive: hurt(3),
      foeBench: [hurt(5, { energyCards: [mist] }), hurt(1), mon()],
    });
    expect(foeDamage(done)).toEqual([60, 50, 20, 0]);
  });

  it("Spiritual End needs 13 Hide 'n' Sneak Pokémon in your discard pile: then 2 chosen Pokémon get 4 times the counters", () => {
    const hide = CARD_LIST.find(
      (c) => c.name === 'Banette' && c.abilities?.some((a) => a.name === "Hide 'n' Sneak"),
    )!.id;
    const full = (count: number) => (state: GameState) => {
      state.players.player.discard = Array(count).fill(hide);
    };
    const few = attack('Spiritomb|Spiritual End', {
      foeActive: hurt(1),
      tweak: full(12),
    });
    expect(few.pendingChoice).toBeNull();
    expect(foeDamage(few)[0]).toBe(10);
    const asked = attack('Spiritomb|Spiritual End', {
      foeActive: hurt(1),
      foeBench: [hurt(2), hurt(3)],
      tweak: full(13),
    });
    expect(asked.pendingChoice).toMatchObject({ min: 2, max: 2 });
    expect(foeDamage(answer(asked, [0, 2]))).toEqual([40, 20, 120]);
    // The bot takes the two that gain the most.
    expect(foeDamage(botFinishes(asked))).toEqual([10, 80, 120]);
  });

  it("Matcha Spin: 4 counters on each of their Pokémon with 6 or more Hide 'n' Sneak Pokémon in your discard pile", () => {
    const hide = named('Poltchageist').id;
    const board = (count: number): Board => ({
      foeBench: [mon(), mon()],
      tweak: (state) => (state.players.player.discard = Array(count).fill(hide)),
    });
    expect(foeDamage(attack('Sinistcha|Matcha Spin', board(5)))).toEqual([0, 0, 0]);
    expect(foeDamage(attack('Sinistcha|Matcha Spin', board(6)))).toEqual([40, 40, 40]);
  });

  it('Undulating Slice: up to 9 counters on this Pokémon, 20 damage for each; the bot only does it to Knock Out', () => {
    const asked = attack('Walking Wake|Undulating Slice');
    expect(asked.pendingChoice?.options).toHaveLength(10);
    const done = answer(asked, [5]);
    expect(done.players.player.active!.damageCounters).toBe(5);
    expect(foeDamage(done)[0]).toBe(100);
    expect(answer(asked, [0]).players.player.active!.damageCounters).toBe(0);
    // No Knock Out in reach: the bot puts none. With a frail Defending Pokémon: as few as Knock it Out.
    expect(botChoicePicks(asked, asked.pendingChoice!)).toEqual([0]);
    const kill = attack('Walking Wake|Undulating Slice', { foeActive: mon({ hp: 70 }) });
    expect(botChoicePicks(kill, kill.pendingChoice!)).toEqual([4]);
    expect(botPlaysOut(kill).players.bot.active).toBeNull();
  });
});

describe('Batch P2: moving damage counters', () => {
  it('Strange Hacking: Confuses the Active Pokémon; counters move one at a time between their Pokémon', () => {
    const asked = attack('Alakazam|Strange Hacking', {
      foeActive: hurt(3),
      foeBench: [mon({ name: 'A' }), hurt(2)],
    });
    expect(asked.players.bot.active!.status).toContain('Confused');
    // Sources: the Pokémon that have counters; none stops the moving.
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 1 });
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const to = answer(asked, [0]);
    expect(to.pendingChoice!.options).toHaveLength(2);
    const again = answer(to, [0]);
    expect(foeDamage(again)).toEqual([20, 10, 20]);
    expect(again.pendingChoice).toMatchObject({ min: 0 });
    expect(foeDamage(answer(again, []))).toEqual([20, 10, 20]);
    expect(ATTACK_EFFECTS['Alakazam|Strange Hacking']).toBeDefined();
  });

  it('Strange Hacking: the bot moves counters to Knock a Pokémon Out, then stops; it asks again only with counters left to take', () => {
    const asked = attack('Alakazam|Strange Hacking', {
      foeActive: hurt(5),
      foeBench: [mon({ hp: 30, prizeValue: 2 })],
    });
    const done = botPlaysOut(asked);
    expect(foeBench(done)).toHaveLength(0);
    expect(done.players.player.prizes).toHaveLength(4);
    // Nothing to gain: it stops at once.
    const none = attack('Alakazam|Strange Hacking', { foeActive: hurt(1), foeBench: [mon()] });
    expect(botChoicePicks(none, none.pendingChoice!)).toEqual([]);
  });

  it('Strange Hacking leaves a Pokémon that an effect protects (Mist Energy) alone', () => {
    const asked = attack('Alakazam|Strange Hacking', {
      foeActive: hurt(3, { energyCards: [mist] }),
      foeBench: [mon()],
    });
    // The Active can't give counters and the only other Pokémon has none.
    expect(asked.pendingChoice).toBeNull();
    expect(foeDamage(asked)).toEqual([30, 0]);
  });

  it('Extended Damagriiigus: all counters from 1 Benched Pokémon of yours to 1 of theirs', () => {
    const asked = attack('Cofagrigus|Extended Damagriiigus', {
      ownBench: [hurt(4), mon(), hurt(2)],
      foeBench: [mon()],
    });
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const next = answer(asked, [0]);
    const done = answer(next, [1]);
    expect(ownDamage(done)).toEqual([0, 0, 0, 20]);
    expect(foeDamage(done)).toEqual([0, 40]);
    // The bot takes the Pokémon with the most counters, onto the one it Knocks Out.
    const bot = botFinishes(
      attack('Cofagrigus|Extended Damagriiigus', {
        ownBench: [hurt(4)],
        foeBench: [mon({ hp: 40 }), mon()],
      }),
    );
    expect(foeBench(bot)).toHaveLength(1);
    expect(ownBenchOf(bot)[0].damageCounters).toBe(0);
  });

  it("Nine-Tailed Transfer and Rocket Mirror: all counters to their Active Pokémon (Rocket Mirror: from a Team Rocket's Pokémon)", () => {
    const asked = attack('Ninetales|Nine-Tailed Transfer', { ownBench: [hurt(3), mon()] });
    expect(foeDamage(botFinishes(asked))[0]).toBe(30);
    const rocket = (counters: number) => hurt(counters, { name: "Team Rocket's Porygon" });
    const mirror = attack("Team Rocket's Wobbuffet|Rocket Mirror", {
      ownBench: [hurt(5), rocket(2)],
    });
    // Only the Team Rocket's Pokémon can give counters: it is picked at once.
    expect(foeDamage(mirror)[0]).toBe(20);
    expect(ownDamage(mirror)).toEqual([0, 50, 0]);
    expect(
      attack("Team Rocket's Wobbuffet|Rocket Mirror", { ownBench: [hurt(5)] }).pendingChoice,
    ).toBeNull();
    // An effect that stops the attack's effects on the Defending Pokémon stops it.
    const guarded = attack('Ninetales|Nine-Tailed Transfer', {
      ownBench: [hurt(3)],
      foeActive: mon({ energyCards: [mist] }),
    });
    expect(foeDamage(guarded)[0]).toBe(0);
    expect(ownDamage(guarded)[1]).toBe(30);
  });

  it('moving counters is not damage: it ignores damage prevention and records no attack damage', () => {
    const protectedActive = mon(
      {},
      { effects: [{ kind: 'preventDamage', source: 'test', from: 4, until: 6 }] },
    );
    const done = attack('Ninetales|Nine-Tailed Transfer', {
      ownBench: [hurt(3)],
      foeActive: protectedActive,
    });
    expect(foeDamage(done)[0]).toBe(30);
    expect(done.players.bot.active!.attackDamageTaken).toBeUndefined();
  });
});

describe('Batch P2: shuffling their Benched Pokémon into their deck', () => {
  const deckBefore = (state: GameState) => state.players.bot.deck.length;
  const attached = (pokemon: PokemonInPlay) =>
    1 + pokemon.energyCards.length + pokemon.tools.length;

  it('Slowing Perfume: only on your first turn when you go second; 1 chosen Benched Pokémon and its cards go into their deck', () => {
    expect(unavailable('Illumise|Slowing Perfume', { foeBench: [mon()] })).toBe(true);
    const board: Board = {
      foeBench: [mon({ name: 'A', energyCards: [fire] }), mon({ name: 'B' })],
      tweak: (state) => {
        state.turnNumber = 2;
      },
    };
    const { state } = setup('Illumise|Slowing Perfume', board);
    const before = deckBefore(state);
    const asked = attack('Illumise|Slowing Perfume', board);
    const done = answer(asked, [0]);
    expect(foeBench(done).map((p) => p.card.name)).toEqual(['B']);
    // (The bot drew a card for its turn.)
    expect(deckBefore(done)).toBe(before + attached(state.players.bot.bench[0]) - 1);
    expect(foeBench(botFinishes(asked))).toHaveLength(1);
  });

  it('Angelite: 2 chosen Benched Pokémon; unavailable after Angelite was used last turn; a protected Pokémon stays', () => {
    const board: Board = {
      foeBench: [mon({ name: 'A' }), mon({ name: 'B', energyCards: [mist] }), mon({ name: 'C' })],
    };
    const asked = attack('Sylveon ex|Angelite', board);
    expect(asked.pendingChoice).toMatchObject({ min: 2, max: 2 });
    expect(foeBench(answer(asked, [0, 1])).map((p) => p.card.name)).toEqual(['B', 'C']);
    // Mist Energy on B: picking it does nothing to it.
    expect(foeBench(answer(asked, [1, 2])).map((p) => p.card.name)).toEqual(['A', 'B']);
    // The bot does not pick the protected one.
    expect(foeBench(botFinishes(asked)).map((p) => p.card.name)).toEqual(['B']);
    expect(
      unavailable('Sylveon ex|Angelite', {
        foeBench: [mon()],
        tweak: (state) => {
          state.attackLog = [{ player: 'player', name: 'Angelite', turn: 2 }];
        },
      }),
    ).toBe(true);
    // Fewer than 2 Benched Pokémon: all of them.
    expect(foeBench(attack('Sylveon ex|Angelite', { foeBench: [mon()] }))).toHaveLength(0);
  });

  it('Expelling Tornado: you keep 3 of their Benched Pokémon chosen; the others are shuffled away', () => {
    const board: Board = {
      foeBench: [mon({ name: 'A' }), mon({ name: 'B' }), mon({ name: 'C' }), mon({ name: 'D' })],
    };
    const asked = attack('Shiftry|Expelling Tornado', board);
    expect(asked.pendingChoice).toMatchObject({ min: 3, max: 3 });
    expect(foeBench(answer(asked, [0, 1, 2])).map((p) => p.card.name)).toEqual(['A', 'B', 'C']);
    expect(foeBench(botFinishes(asked))).toHaveLength(3);
    // With 3 or fewer there is nothing left that wasn't chosen.
    const few = attack('Shiftry|Expelling Tornado', { foeBench: [mon(), mon(), mon()] });
    expect(few.pendingChoice).toBeNull();
    expect(foeBench(few)).toHaveLength(3);
  });
});

describe('Batch P2: retaliation (counters on the Attacking Pokémon)', () => {
  const striker = (damage: number, extra: Partial<PokemonInPlay> = {}) =>
    mon({ type: 'Fire', attacks: [{ name: 'Poke', cost: [], damage }], hp: 990 }, extra);
  /**
   * The player uses the retaliating attack, then the bot's Active Pokémon attacks with `damage`: the state after it,
   * and the damage counters the bot's Pokémon got from the retaliation (what it had after its own player's attack
   * is taken off).
   */
  const retaliation = (
    key: string,
    damage: number,
    board: Board = {},
    foe: Partial<PokemonInPlay> = {},
  ): { state: GameState; gained: number } => {
    const done = attack(key, { foeActive: striker(damage, foe), ...board });
    expect(done.turn).toBe('bot');
    const hit = applyAction(done, { type: 'Attack', player: 'bot', attackIndex: 0 });
    expect(hit).not.toBe(done);
    return {
      state: hit,
      gained:
        (hit.players.bot.active?.damageCounters ?? 0) - done.players.bot.active!.damageCounters,
    };
  };

  it('Ready to Ram 6, Repulsor Axe 8, Shellnado Spin 12: that many counters on the Attacking Pokémon', () =>
    eachRow(
      [
        ['Bouffalant|Ready to Ram', 6],
        ['Iron Boulder ex|Repulsor Axe', 8],
        ['Mega Slowbro ex|Shellnado Spin', 12],
      ] as [string, number][],
      (key, counters) => {
        expect(retaliation(key, 30).gained).toBe(counters);
        // Nobody damaged it: nothing.
        expect(retaliation(key, 0).gained).toBe(0);
        // It is there for that turn only: the turn after, the same attack costs the attacker nothing.
        const done = attack(key, { foeActive: striker(30) });
        const later = [
          { type: 'EndTurn', player: 'bot' },
          { type: 'EndTurn', player: 'player' },
          { type: 'Attack', player: 'bot', attackIndex: 0 },
        ].reduce((state, action) => applyAction(state, action as never), done);
        expect(
          later.players.bot.active!.damageCounters - done.players.bot.active!.damageCounters,
        ).toBe(0);
      },
    ));

  it('Strong Bash: as many counters as the damage done is tens (after Weakness and Resistance)', () => {
    const { card } = setup('Zamazenta|Strong Bash');
    expect(
      retaliation('Zamazenta|Strong Bash', 50, { self: { card: { ...card, weakness: undefined } } })
        .gained,
    ).toBe(5);
    expect(
      retaliation('Zamazenta|Strong Bash', 50, { self: { card: { ...card, weakness: 'Fire' } } })
        .gained,
    ).toBe(10);
  });

  it('works even if this Pokémon is Knocked Out, and the counters can Knock Out the attacker (Prizes as normal)', () => {
    const { state } = retaliation('Bouffalant|Ready to Ram', 400, {}, { damageCounters: 94 });
    expect(state.players.player.active).toBeNull();
    // 10 HP of the attacker's 990 were left after the first attack: 6 counters Knock it Out too.
    expect(state.players.bot.active).toBeNull();
    expect(state.players.player.prizes).toHaveLength(5);
    expect(state.players.bot.prizes).toHaveLength(5);
  });

  it('is stopped by what stops the effects of an attack on the Attacking Pokémon (Mist Energy)', () => {
    const { state, gained } = retaliation(
      'Mega Slowbro ex|Shellnado Spin',
      30,
      {},
      { energyCards: [mist] },
    );
    expect(gained).toBe(0);
    expect(logged(state, 'were prevented')).toBe(true);
  });

  it('damage that is prevented does not count as damaged', () => {
    const done = attack('Iron Boulder ex|Repulsor Axe', { foeActive: striker(30) });
    const prevented = structuredClone(done);
    prevented.players.player.active!.effects!.push({
      kind: 'preventDamage',
      source: 'test',
      from: 5,
      until: 5,
    });
    const hit = applyAction(prevented, { type: 'Attack', player: 'bot', attackIndex: 0 });
    expect(hit.players.bot.active!.damageCounters).toBe(done.players.bot.active!.damageCounters);
  });
});

describe('Batch P2: Poisoned for more at each Checkup, devolving, Knock Outs', () => {
  it('Poison Fang puts 2 counters and Pernicious Poison 16 at each Pokémon Checkup instead of 1', () =>
    eachRow(
      [
        ['Crobat|Poison Fang', 2],
        ['Mega Dragalge ex|Pernicious Poison', 16],
      ] as [string, number][],
      (key, counters) => {
        const done = attack(key);
        const { card } = setup(key);
        // The Checkup after the attack: the printed damage plus the Poison.
        expect(foeDamage(done)[0]).toBe(printed(card, key.split('|')[1]) + 10 * counters);
        expect(done.players.bot.active!.poisonCounters).toBe(counters);
      },
    ));

  it('an ordinary Poison replaces it, and recovering ends it', () => {
    const done = attack('Mega Dragalge ex|Pernicious Poison');
    const active = structuredClone(done.players.bot.active!);
    applyStatus(active, 'Poisoned');
    expect(active.poisonCounters).toBeUndefined();
    const again = structuredClone(done.players.bot.active!);
    clearStatus(again);
    expect(again.poisonCounters).toBeUndefined();
  });

  it('Amazez shuffles, and Miraculous Shine returns, the top Evolution card of each of their evolved Pokémon', () => {
    const eevee = named('Eevee');
    const evolved = (card: CardDef) => makeMon(card, { evolvedFrom: [eevee.id] });
    const vaporeon = named('Vaporeon ex');
    for (const key of ['Espeon ex|Amazez', 'Espeon|Miraculous Shine']) {
      const toDeck = key.includes('Amazez');
      const board: Board = {
        foeActive: evolved(vaporeon),
        foeBench: [
          evolved(vaporeon),
          mon(),
          makeMon(vaporeon, { evolvedFrom: [eevee.id], energyCards: [mist] }),
        ],
      };
      const { state } = setup(key, board);
      const done = attack(key, board);
      const names = [done.players.bot.active!, ...foeBench(done)].map((p) => p.card.name);
      expect(names.filter((n) => n === 'Eevee')).toHaveLength(2);
      expect(names).toContain(vaporeon.name);
      // The Evolution card goes to the deck (2 cards) or the hand (2 cards).
      // (The bot drew a card for its turn.)
      const gained = toDeck
        ? done.players.bot.deck.length - state.players.bot.deck.length + 1
        : done.players.bot.hand.length - state.players.bot.hand.length - 1;
      expect(gained).toBe(2);
    }
  });

  it('Euclase: Knocks Out 1 Pokémon of theirs with exactly 6 counters, Prizes as normal', () => {
    const board = (foe: PokemonInPlay[]): Board => ({ foeBench: foe });
    const none = attack('Glaceon ex|Euclase', board([hurt(5), hurt(7)]));
    expect(foeBench(none)).toHaveLength(2);
    const done = attack('Glaceon ex|Euclase', board([hurt(6, { prizeValue: 2 }), hurt(5)]));
    expect(foeBench(done)).toHaveLength(1);
    expect(done.players.player.prizes).toHaveLength(4);
    const two = attack('Glaceon ex|Euclase', board([hurt(6), hurt(6, { prizeValue: 2 })]));
    expect(botFinishes(two).players.player.prizes).toHaveLength(4);
    // Effect prevention (Mist Energy) stops it.
    const guarded = attack('Glaceon ex|Euclase', board([hurt(6, { energyCards: [mist] })]));
    expect(foeBench(guarded)).toHaveLength(1);
  });

  it('Terminal Period: Knocks Out the Defending Pokémon only with exactly 6 counters on it', () => {
    expect(
      attack('Mega Absol ex|Terminal Period', { foeActive: hurt(5) }).players.bot.active,
    ).not.toBeNull();
    const done = attack('Mega Absol ex|Terminal Period', { foeActive: hurt(6, { prizeValue: 2 }) });
    expect(done.players.bot.active).toBeNull();
    expect(done.players.player.prizes).toHaveLength(4);
  });

  it('Soul Destroyer: Knocks Out each of their Pokémon with 50 HP or less remaining (Active and Bench)', () => {
    const done = attack('Yveltal ex|Soul Destroyer', {
      foeActive: mon({ hp: 50 }),
      foeBench: [hurt(1, { hp: 60 }), hurt(1, { hp: 70 }), mon({ hp: 51 })],
    });
    expect(done.players.bot.active).toBeNull();
    expect(foeBench(done)).toHaveLength(2);
    expect(done.players.player.prizes).toHaveLength(4);
  });
});

describe('Batch P2: discarding Benched Energy for damage', () => {
  const benched = () => [mon({ energyCards: [fire, mist] }), mon({ energyCards: [water] })];

  it('Flashing Spear: up to 2 Basic Energy from your Benched Pokémon, 90 more damage for each', () => {
    const asked = attack('Jolteon ex|Flashing Spear', { ownBench: benched() });
    // Only Basic Energy on the Bench is offered (not the Double Turbo Energy, not the Active Pokémon's).
    expect(asked.pendingChoice!.options).toHaveLength(2);
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 2 });
    const done = answer(asked, [0, 1]);
    expect(foeDamage(done)[0]).toBe(60 + 180);
    expect(ownBenchOf(done).map((p) => p.energyCards.length)).toEqual([1, 0]);
    expect(foeDamage(answer(asked, []))[0]).toBe(60);
  });

  it('Erasure Ball: up to 2 Energy of any kind from your Benched Pokémon, 60 more damage for each', () => {
    const asked = attack("Team Rocket's Mewtwo ex|Erasure Ball", { ownBench: benched() });
    expect(asked.pendingChoice!.options).toHaveLength(3);
    expect(foeDamage(answer(asked, [0, 1]))[0]).toBe(160 + 120);
  });

  it('the bot discards only when the extra damage Knocks Out a Pokémon that the damage alone would not', () => {
    const picked = (key: string, hp: number) => {
      const asked = attack(key, { ownBench: benched(), foeActive: mon({ hp }) });
      return botChoicePicks(asked, asked.pendingChoice!).length;
    };
    const spear = 'Jolteon ex|Flashing Spear';
    // Knocked Out without discarding already, or not even with both cards: none.
    expect(picked(spear, 60)).toBe(0);
    expect(picked(spear, 500)).toBe(0);
    // 1 card is enough (150), or 2 (240).
    expect(picked(spear, 150)).toBe(1);
    expect(picked(spear, 200)).toBe(2);
    expect(picked("Team Rocket's Mewtwo ex|Erasure Ball", 220)).toBe(1);
    expect(picked("Team Rocket's Mewtwo ex|Erasure Ball", 280)).toBe(2);
    const asked = attack(spear, { ownBench: benched(), foeActive: mon({ hp: 150 }) });
    expect(botPlaysOut(asked).players.bot.active).toBeNull();
  });
});

describe('Batch P2: searching, attaching and evolving on your Bench', () => {
  const deckOf =
    (...ids: string[]) =>
    (state: GameState) => {
      state.players.player.deck = [...ids];
    };
  const search = (state: GameState, picks: number[]): GameState => {
    const next = applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
    expect(next).not.toBe(state);
    return next;
  };
  const psychic = basicEnergyOf('Psychic')!.id;

  it('Bouncy-Bounce Charge and Delightful Kiss: search the deck first, then pick 1 Benched Pokémon for every card found', () => {
    const board = (...deck: string[]): Board => ({
      ownBench: [mon({ name: 'A' }), mon({ name: 'B' })],
      tweak: deckOf(...deck),
    });
    // Bouncy-Bounce Charge is only an attack (the card data once gave it an Ability too).
    expect(named('Azurill').abilities ?? []).toEqual([]);
    const asked = attack('Azurill|Bouncy-Bounce Charge', board(fire, mist));
    expect(asked.pendingChoice).toBeNull();
    expect(asked.pendingSearch).toMatchObject({ destination: 'attach', attachOne: true, max: 1 });
    // Any Energy card, a Special Energy too; then the Pokémon is picked (Benched only).
    const held = search(asked, [1]);
    expect(held.pendingAttach).toMatchObject({ cards: [mist], allToOne: true, benchOnly: true });
    const attach = (target: 'active' | number) =>
      applyAction(held, { type: 'ResolveAttach', player: 'player', card: 0, target });
    expect(attach('active')).toBe(held);
    const done = attach(1);
    expect(ownBenchOf(done)[1].energyCards).toEqual([mist]);
    expect(done.pendingAttach).toBeNull();
    // Smoochum: up to 2 Basic [P] Energy cards, both on the one Pokémon.
    const kiss = attack('Smoochum|Delightful Kiss', board(psychic, psychic, fire));
    expect(kiss.pendingSearch).toMatchObject({ max: 2, attachOne: true });
    const two = search(kiss, [0, 1]);
    expect(two.pendingAttach!.cards).toEqual([psychic, psychic]);
    const placed = applyAction(two, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(ownBenchOf(placed)[0].energyCards).toEqual([psychic, psychic]);
    expect(placed.pendingAttach).toBeNull();
    // Only Basic [P] Energy may be taken.
    expect(applyAction(kiss, { type: 'ResolveSearch', player: 'player', picks: [2] })).toBe(kiss);
    // No Benched Pokémon: no search.
    expect(attack('Azurill|Bouncy-Bounce Charge', { ownBench: [] }).pendingSearch).toBeNull();
    // The bot answers legally and puts the Energy where an attack needs it (B is one Energy short).
    const attacker = {
      attacks: [{ name: 'Hit', cost: ['Colorless', 'Colorless'], damage: 50 }],
    } as Partial<CardDef>;
    const needy = attack('Azurill|Bouncy-Bounce Charge', {
      ownBench: [mon({ name: 'A' }), mon({ name: 'B', ...attacker, energyCards: [fire] })],
      tweak: deckOf(water),
    });
    const bot = botPlaysOut(needy);
    expect(ownBenchOf(bot).map((p) => p.energyCards.length)).toEqual([0, 2]);
  });

  it('Turbo Flare: up to 3 Basic Energy, in any way you like, on Benched Pokémon only', () => {
    const asked = attack('Cinderace|Turbo Flare', {
      ownBench: [mon(), mon()],
      tweak: deckOf(fire, fire, water, mist),
    });
    const held = search(asked, [0, 1, 2]);
    expect(held.pendingAttach).toMatchObject({ benchOnly: true });
    const first = applyAction(held, {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 'active',
    });
    expect(first).toBe(held);
    const done = botPlaysOut(held);
    expect(done.players.player.active!.energyCards.length).toBe(
      setup('Cinderace|Turbo Flare').state.players.player.active!.energyCards.length,
    );
    expect(ownBenchOf(done).reduce((n, p) => n + p.energyCards.length, 0)).toBe(3);
    expect(attack('Cinderace|Turbo Flare', { ownBench: [] }).pendingSearch).toBeNull();
  });

  it('Overflowing Wishes: one search for each Benched Pokémon, a Basic [P] Energy attached to that Pokémon', () => {
    const asked = attack('Mega Gardevoir ex|Overflowing Wishes', {
      ownBench: [mon({ name: 'A' }), mon({ name: 'B' }), mon({ name: 'C' })],
      tweak: deckOf(psychic, fire, psychic, psychic),
    });
    expect(asked.pendingSearch).toMatchObject({ attachTo: 0, max: 1 });
    const second = search(asked, [0]);
    expect(second.pendingSearch).toMatchObject({ attachTo: 1 });
    const third = search(second, []);
    expect(third.pendingSearch).toMatchObject({ attachTo: 2 });
    const done = search(third, [1]);
    expect(ownBenchOf(done).map((p) => p.energyCards.length)).toEqual([1, 0, 1]);
    expect(done.pendingSearch).toBeNull();
    // The deck is private: it is shown once even with nothing in it to find. With no cards there is no search.
    const nothing = (...ids: string[]) =>
      attack('Mega Gardevoir ex|Overflowing Wishes', {
        ownBench: [mon(), mon()],
        tweak: deckOf(...ids),
      });
    expect(nothing(fire).pendingSearch).toMatchObject({ attachTo: 0 });
    const over = search(nothing(fire, fire), []);
    expect(over.pendingSearch).toBeNull();
    expect(over.turn).toBe('bot');
    expect(nothing().pendingSearch).toBeNull();
    expect(
      ownBenchOf(
        botPlaysOut(
          attack('Mega Gardevoir ex|Overflowing Wishes', {
            ownBench: [mon(), mon()],
            tweak: deckOf(psychic, psychic),
          }),
        ),
      ).map((p) => p.energyCards.length),
    ).toEqual([1, 1]);
  });

  it('Evo-Powder: for each Benched Pokémon, a card that evolves from it goes onto it (not one just played)', () => {
    const eevee = named('Eevee');
    const vaporeon = named('Vaporeon ex');
    const jolteon = named('Jolteon ex');
    const board: Board = {
      ownBench: [makeMon(eevee), makeMon(eevee, { turnPlayed: 4 }), mon()],
      tweak: deckOf(vaporeon.id, jolteon.id),
    };
    const asked = attack('Vivillon|Evo-Powder', board);
    // The Eevee played this turn can't evolve, and nothing evolves from the third.
    expect(asked.pendingSearch).toMatchObject({ destination: 'evolve', attachTo: 0 });
    const done = search(asked, [0]);
    expect(ownBenchOf(done)[0].card.name).toBe('Vaporeon ex');
    expect(ownBenchOf(done)[0].evolvedFrom).toEqual([eevee.id]);
    expect(done.pendingSearch).toBeNull();
    // Taking nothing for the first leaves the next one's search, and the attack still ends the turn.
    const two = attack('Vivillon|Evo-Powder', {
      ...board,
      ownBench: [makeMon(eevee), makeMon(eevee)],
    });
    const next = search(two, []);
    expect(next.pendingSearch).toMatchObject({ attachTo: 1 });
    expect(search(next, []).turn).toBe('bot');
    expect(ownBenchOf(botPlaysOut(attack('Vivillon|Evo-Powder', board)))[0].card.name).not.toBe(
      'Eevee',
    );
  });

  it('Inviting Kiss: a Basic Pokémon from the deck onto the Bench, then an Energy moves to it from this Pokémon', () => {
    const basic = named('Eevee');
    const asked = attack('Jynx|Inviting Kiss', {
      self: { energyCards: [fire, water] },
      tweak: deckOf(basic.id),
    });
    expect(asked.pendingSearch).toMatchObject({ destination: 'bench', max: 1 });
    const choosing = search(asked, [0]);
    expect(ownBenchOf(choosing)).toHaveLength(2);
    const done = answer(choosing, [0]);
    expect(done.players.player.active!.energyCards).toEqual([water]);
    expect(ownBenchOf(done)[1].energyCards).toEqual([fire]);
    // Nothing found, nothing moved.
    const none = search(
      attack('Jynx|Inviting Kiss', { self: { energyCards: [fire] }, tweak: deckOf(fire) }),
      [],
    );
    expect(none.players.player.active!.energyCards).toEqual([fire]);
    expect(
      botPlaysOut(
        attack('Jynx|Inviting Kiss', { self: { energyCards: [fire] }, tweak: deckOf(basic.id) }),
      ).players.player.active!.energyCards,
    ).toEqual([]);
  });

  it('Leaflet Blessings: a Basic [G] Energy from your hand onto a Benched Pokémon, which is healed of all damage', () => {
    const board: Board = {
      ownBench: [hurt(3), hurt(5)],
      tweak: (state) => {
        state.players.player.hand = [fire, grass];
      },
    };
    const asked = attack('Leafeon|Leaflet Blessings', board);
    // Only the Basic [G] Energy card can be picked: it is chosen at once, then the Pokémon.
    expect(asked.pendingChoice!.handler).toBe('leafletTarget');
    const done = answer(asked, [1]);
    expect(ownBenchOf(done)[1]).toMatchObject({ damageCounters: 0, energyCards: [grass] });
    expect(ownBenchOf(done)[0].damageCounters).toBe(3);
    expect(done.players.player.hand).toEqual([fire]);
    expect(ownBenchOf(botFinishes(asked))[1].damageCounters).toBe(0);
    const none = attack('Leafeon|Leaflet Blessings', {
      ownBench: [hurt(3)],
      tweak: (state) => {
        state.players.player.hand = [fire];
      },
    });
    expect(none.pendingChoice).toBeNull();
    expect(ownBenchOf(none)[0].damageCounters).toBe(3);
  });
});
