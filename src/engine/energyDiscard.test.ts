import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
import { applyAction } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, EnergyType, GameState } from './types';

/** Batch M: attacks that discard Energy (from the attacker, from the Defending Pokémon, or for damage). */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Colorless',
  abilities: undefined,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});
type Tweak = (state: GameState) => void;

const E = (type: EnergyType) => basicEnergyOf(type)!.id;
const special = CARD_LIST.find(
  (c) =>
    c.supertype === 'Energy' && c.subtypes?.includes('Special') && c.name === 'Enriching Energy',
)!.id;
const tool = named('Air Balloon').id;
const me = (s: GameState) => s.players.player;
const foe = (s: GameState) => s.players.bot;
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;

function setup(key: string, tweak?: Tweak): { state: GameState; index: number } {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(state, 'player', [makeMon(named('Solrock'))]);
  // (Slaking ex can't attack unless the opponent has a Pokémon ex or V in play.)
  state = withActive(
    state,
    'bot',
    makeMon(cardName === 'Slaking ex' ? { ...wall(), tags: ['ex'] } : wall()),
  );
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  tweak?.(state);
  return { state, index };
}
function attackWith(
  key: string,
  tweak?: Tweak,
  extra: { addon?: boolean; picks?: number[] } = {},
): GameState {
  const { state, index } = setup(key, tweak);
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index, ...extra });
}
/** Answer the pending choice with its first `min` options. */
const answer = (state: GameState) =>
  state.pendingChoice
    ? applyAction(state, {
        type: 'ResolveChoice',
        player: state.pendingChoice.player,
        picks: state.pendingChoice.options.slice(0, state.pendingChoice.min).map((_, i) => i),
      })
    : state;
const more =
  (...ids: string[]): Tweak =>
  (s) =>
    me(s).active!.energyCards.push(...ids);
const foeEnergy =
  (...ids: string[]): Tweak =>
  (s) =>
    (foe(s).active!.energyCards = [...ids]);

describe('Discard Energy from this Pokémon', () => {
  it('N of them, the player choosing which (all of them when there are no more)', () =>
    eachRow(
      [
        ...[
          'Braixen|Flamethrower',
          'Charcadet|Flamethrower',
          'Charmander|Ember',
          'Galarian Obstagoon|Punk Smash',
          'Glalie|Crazy Headbutt',
          'Infernape|Scorching Fire',
          'Lampent|Fire Blast',
          'Monferno|Heat Blow',
          'Salandit|Ember',
          'Salazzle|Flamethrower',
          'Silvally|Air Slash',
          'Slaking ex|Great Swing',
          "Team Rocket's Houndoom|Scorching Fire",
          'Reshiram ex|Blazing Burst',
        ].map((key) => [key, 1] as [string, number]),
        ...[
          'Bouffalant|Smashing Headbutt',
          'Iron Boulder ex|Power Stomp',
          'Kyogre|Swirling Waves',
          'Luxray|Strong Volt',
          'Mamoswine|Blizzard Edge',
          'Mega Camerupt ex|Volcanic Meteor',
          'Mega Dragonite ex|Ryuno Glide',
          'Salamence ex|Dragon Impact',
          'Slither Wing|Smashing Wing',
          'Tapu Koko|Thunder Blast',
          'Regice ex|Ice Prison',
        ].map((key) => [key, 2] as [string, number]),
        ['Pikachu ex|Topaz Bolt', 3] as [string, number],
      ],
      (key, count) => {
        const asked = attackWith(key, more(E('Fire'), E('Fire'), E('Fire'), E('Fire')));
        const before = asked.players.player.active!.energyCards.length;
        expect(asked.pendingChoice?.min).toBe(count);
        expect(asked.turn).toBe('player'); // the turn waits for the answer
        const done = answer(asked);
        expect(done.players.player.active!.energyCards).toHaveLength(before - count);
        expect(done.turn).toBe('bot');
        // With no more than N attached (just the cost), all of them go without a question.
        const forced = attackWith(key);
        if (setup(key).state.players.player.active!.energyCards.length <= count) {
          expect(forced.pendingChoice).toBeNull();
          expect(forced.players.player.active!.energyCards).toEqual([]);
        }
      },
    ));

  it('Deerling discards a [G] Energy only', () => {
    const done = attackWith('Deerling|Leaf Litter Tackle', (s) => {
      me(s).active!.energyCards = [E('Fire'), E('Grass'), E('Fire')];
    });
    expect(done.players.player.active!.energyCards).toEqual([E('Fire'), E('Fire')]);
  });

  it('all of them', () =>
    eachRow(
      [
        'Ceruledge ex|Raging Amethyst',
        'Clawitzer|Aqua Launcher',
        "Cynthia's Garchomp ex|Draconic Buster",
        'Klinklang|Hyper Ray',
        'Luxray ex|Volt Strike',
        'Mega Latias ex|Illusory Impulse',
        'Zapdos|Thunderbolt',
        'Weavile|Hail Claw',
        'Umbreon ex|Onyx',
      ],
      (key) => {
        const done = attackWith(key, more(E('Fire')));
        expect(done.players.player.active!.energyCards).toEqual([]);
        expect(done.players.player.discard.length).toBeGreaterThan(1);
      },
    ));

  it('and the rest: Paralysis, a Prize card, damage for Prizes taken', () => {
    eachRow(['Regice ex|Ice Prison', 'Weavile|Hail Claw'], (key) => {
      expect(answer(attackWith(key)).players.bot.active!.status).toContain('Paralyzed');
    });
    const onyx = attackWith('Umbreon ex|Onyx');
    expect(onyx.players.player.prizes).toHaveLength(5);
    expect(onyx.prizeLog?.at(-1)).toMatchObject({ player: 'player', count: 1 });
    const blaze = attackWith('Reshiram ex|Blazing Burst', (s) => {
      foe(s).prizes = foe(s).prizes.slice(0, 4);
    });
    expect(dealt(blaze)).toBe(
      named('Reshiram ex', 'Blazing Burst').attacks!.find((x) => x.name === 'Blazing Burst')!
        .damage + 100,
    );
  });

  it('Dynamic Blaze: 140 more and discard all only against an Evolution Pokémon', () => {
    const key = 'Hearthflame Mask Ogerpon ex|Dynamic Blaze';
    const base = named('Hearthflame Mask Ogerpon ex', 'Dynamic Blaze').attacks!.find(
      (a) => a.name === 'Dynamic Blaze',
    )!.damage;
    const basic = attackWith(key);
    expect(dealt(basic)).toBe(base);
    expect(basic.players.player.active!.energyCards.length).toBeGreaterThan(0);
    const evolved = attackWith(key, (s) => {
      foe(s).active!.card = wall({ subtypes: ['Stage 1'] });
    });
    expect(dealt(evolved)).toBe(base + 140);
    expect(evolved.players.player.active!.energyCards).toEqual([]);
  });
});

describe("Discard Energy from the opponent's Active Pokémon", () => {
  const two = foeEnergy(E('Water'), special);

  it('one, the attacker choosing which', () =>
    eachRow(
      [
        'Decidueye ex|Crushing Arrow',
        'Duraludon|Hyper Beam',
        'Scream Tail ex|Crunch',
        'Shieldon|Smithereen Smash',
        "Team Rocket's Tyranitar|Demolition Tackle",
      ],
      (key) => {
        const asked = attackWith(key, two);
        expect(asked.pendingChoice?.player).toBe('player');
        const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks: [1] });
        expect(done.players.bot.active!.energyCards).toEqual([E('Water')]);
        expect(done.players.bot.discard).toContain(special);
      },
    ));

  it('on heads only', () =>
    eachRow(
      [
        'Croconaw|Crunch',
        'Gastly|Mysterious Beam',
        'Goldeen|Whirlpool',
        'Larvitar|Crunch',
        'Yveltal|Destructive Beam',
      ],
      (key) => {
        for (const flip of ['heads', 'tails'] as const) {
          const done = answer(
            attackWith(key, (s) => {
              two(s);
              s.rngState = rngFor(flip);
            }),
          );
          expect(done.players.bot.active!.energyCards).toHaveLength(flip === 'heads' ? 1 : 2);
        }
      },
    ));

  it('one for each heads (Hydreigon 3 coins, Lugia ex until tails)', () =>
    eachRow(['Hydreigon|Three-Headed Bite', 'Lugia ex|Hyper Whirlpool'], (key) => {
      for (let seed = 1; seed <= 6; seed += 1) {
        const lots = foeEnergy(...Array.from({ length: 6 }, () => E('Water')));
        const done = answer(
          attackWith(key, (s) => {
            lots(s);
            s.rngState = seed * 7919;
          }),
        );
        const heads = (done.coinFlips ?? []).filter((f) => f === 'heads').length;
        expect(done.players.bot.active!.energyCards).toHaveLength(6 - heads);
      }
    }));

  it("Special Energy only (Farfetch'd), and only a Pokémon ex (Turtonator)", () => {
    const mach = answer(attackWith("Farfetch'd|Mach Cut", two));
    expect(mach.players.bot.active!.energyCards).toEqual([E('Water')]);
    const plain = attackWith('Turtonator|Fully Singe', two);
    expect(plain.pendingChoice).toBeNull();
    expect(plain.players.bot.active!.energyCards).toHaveLength(2);
    const ex = attackWith('Turtonator|Fully Singe', (s) => {
      two(s);
      foe(s).active!.card = wall({ tags: ['ex'] });
    });
    expect(answer(ex).players.bot.active!.energyCards).toHaveLength(1);
  });

  it('the bot picks a Special Energy', () => {
    const asked = attackWith('Duraludon|Hyper Beam', two);
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(done.players.bot.active!.energyCards).toEqual([E('Water')]);
  });

  it('Tools and Special Energy from every Pokémon, or before the damage from the Active', () => {
    const load: Tweak = (s) => {
      for (const p of [foe(s).active!, foe(s).bench[0]]) {
        p.energyCards = [E('Water'), special];
        p.tools = [tool];
      }
    };
    const cursed = attackWith('Ceruledge|Cursed Edge', load);
    expect(cursed.players.bot.bench[0].energyCards).toEqual([E('Water')]);
    expect(cursed.players.bot.bench[0].tools).toEqual([tool]);
    const corrosive = attackWith('Mega Dragalge ex|Corrosive Liquid', load);
    for (const p of [corrosive.players.bot.active!, corrosive.players.bot.bench[0]]) {
      expect(p.energyCards).toEqual([E('Water')]);
      expect(p.tools).toEqual([]);
    }
    const dash = attackWith('Mow Rotom|Reaping Dash', load);
    expect(dash.players.bot.active!.tools).toEqual([]);
    expect(dash.players.bot.bench[0].tools).toEqual([tool]);
  });
});

describe('Discard Energy for damage', () => {
  const metal =
    (n: number): Tweak =>
    (s) => {
      me(s).active!.energyCards = Array.from({ length: n }, () => E('Metal'));
    };

  it('asks how many before the attack, and does damage for each', () => {
    const asked = attackWith('Scizor ex|Cross Breaker', metal(3));
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 2 });
    expect(asked.turnFlags.attacked).toBeFalsy();
    const pick = (picks: number[]) =>
      applyAction(asked, { type: 'ResolveChoice', player: 'player', picks });
    expect(pick([0, 1, 2])).toBe(asked); // up to 2
    const one = pick([0]);
    expect(dealt(one)).toBe(120);
    expect(one.players.player.active!.energyCards).toHaveLength(2);
    expect(one.turn).toBe('bot');
    const none = pick([]);
    expect(dealt(none)).toBe(0);
    expect(none.players.player.active!.energyCards).toHaveLength(3);
  });

  it('the cards each attack may discard', () =>
    eachRow(
      [
        // [key, tweak, options offered, max, per]
        ['Mega Diancie ex|Garland Ray', more(E('Fire'), E('Water')), -1, 2, 120],
        [
          "Ethan's Magcargo|Lava Burst",
          (s: GameState) =>
            (me(s).active!.energyCards = [E('Fire'), E('Water'), E('Fire'), E('Fire')]),
          3,
          3,
          70,
        ],
        [
          'Sinistcha|Spill the Tea',
          (s: GameState) => {
            me(s).active!.energyCards = [E('Grass'), E('Water')];
            me(s).bench[0].energyCards = [E('Grass'), E('Grass'), E('Grass')];
          },
          4,
          3,
          70,
        ],
        [
          'Mega Charizard X ex|Inferno X',
          (s: GameState) => {
            me(s).active!.energyCards = [E('Fire'), E('Fire')];
            me(s).bench[0].energyCards = [E('Fire'), E('Water'), special];
          },
          3,
          3,
          90,
        ],
        [
          'Raging Bolt ex|Bellowing Thunder',
          (s: GameState) => {
            me(s).active!.energyCards = [E('Lightning'), E('Fighting')];
            me(s).bench[0].energyCards = [E('Water'), special];
          },
          3,
          3,
          70,
        ],
      ] as [string, Tweak, number, number, number][],
      (key, tweak, offered, max, per) => {
        const asked = attackWith(key, tweak);
        const choice = asked.pendingChoice!;
        if (offered >= 0) expect(choice.options).toHaveLength(offered);
        expect(choice.max).toBe(max);
        const picks = Array.from({ length: max }, (_, i) => i);
        const done = applyAction(asked, { type: 'ResolveChoice', player: 'player', picks });
        expect(dealt(done)).toBe(per * max);
      },
    ));

  it('Heatran discards all its [M] Energy, 50 for each', () => {
    const done = attackWith('Heatran|Steel Burst', (s) => {
      me(s).active!.energyCards = [E('Metal'), E('Fire'), E('Metal'), E('Metal')];
    });
    expect(dealt(done)).toBe(150);
    expect(done.players.player.active!.energyCards).toEqual([E('Fire')]);
  });

  it('the bot discards what Knocks Out, Benched Energy first', () => {
    const asked = attackWith('Raging Bolt ex|Bellowing Thunder', (s) => {
      foe(s).active!.card = wall({ hp: 130 });
      me(s).active!.energyCards = [E('Lightning'), E('Fighting')];
      me(s).bench[0].energyCards = [E('Lightning'), E('Lightning'), E('Lightning')];
    });
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(done.players.player.bench[0]?.energyCards ?? []).toHaveLength(1);
    expect(done.players.player.active?.energyCards ?? []).toHaveLength(2);
  });
});

describe('May discard Energy for more', () => {
  it('Disaster Shock: 2 [L] Energy for Paralysis', () => {
    const tweak = more(E('Lightning'), E('Lightning'));
    const yes = attackWith('Mega Eelektross ex|Disaster Shock', tweak, { addon: true });
    expect(yes.players.bot.active!.status).toContain('Paralyzed');
    const no = attackWith('Mega Eelektross ex|Disaster Shock', tweak, { addon: false });
    expect(no.players.bot.active!.status).not.toContain('Paralyzed');
    const lightning = (s: GameState) =>
      s.players.player.active!.energyCards.filter((id) => id === E('Lightning')).length;
    expect(lightning(no) - lightning(yes)).toBe(2);
  });

  it('Riotous Blasting: all Energy for 130 more', () => {
    const key = 'Mega Manectric ex|Riotous Blasting';
    const no = attackWith(key, undefined, { addon: false });
    const yes = attackWith(key, undefined, { addon: true });
    expect(dealt(yes) - dealt(no)).toBe(130);
    expect(yes.players.player.active!.energyCards).toEqual([]);
  });

  it('Voltaic Lightning Energy the attack discards still adds 20 to its damage', () => {
    const voltaic = named('Voltaic Lightning Energy').id;
    const only =
      (...ids: string[]): Tweak =>
      (s) =>
        (me(s).active!.energyCards = ids);
    const basic = E('Lightning');
    const riotous = 'Mega Manectric ex|Riotous Blasting';
    const yes = attackWith(riotous, only(voltaic, voltaic, basic), { addon: true });
    expect(dealt(yes)).toBe(200 + 130 + 40);
    expect(yes.spentVoltaic).toBeNull(); // only for the attack that discarded it
    expect(dealt(attackWith(riotous, only(voltaic, voltaic, basic), { addon: false }))).toBe(240);
    const shock = 'Mega Eelektross ex|Disaster Shock';
    expect(dealt(attackWith(shock, only(voltaic, voltaic, basic), { addon: true }))).toBe(230);
  });
});
