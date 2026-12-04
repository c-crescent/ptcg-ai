import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
import { applyAction } from './actions';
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

/** Batch P1: chosen-target and Bench damage, damage scaled by counters and Pokémon, damage counters, self-switches. */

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
const mon = (overrides: Partial<CardDef> = {}, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(wall(overrides), extra);
const hurt = (counters: number, overrides: Partial<CardDef> = {}) =>
  mon(overrides, { damageCounters: counters });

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
