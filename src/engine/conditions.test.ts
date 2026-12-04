import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay, StatusCondition } from './types';
import { eachRow } from '../eachRow';

/** Batch F: attacks that give Special Conditions. One row per attack, so a failure names the card. */

const wall = (type: CardDef['type'] = 'Water', overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});

/** Use `card`'s attack on a wall; returns the state after it. */
function attackWith(
  key: string,
  options: {
    coin?: 'heads' | 'tails';
    attacker?: Partial<PokemonInPlay>;
    defender?: PokemonInPlay;
    addon?: boolean;
  } = {},
): GameState {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  const attacker = makeMon(card, {
    energyCards: energyFor(card.attacks![index].cost),
    ...options.attacker,
  });
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', attacker);
  state = withActive(state, 'bot', options.defender ?? makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  state.rngState = rngFor(options.coin ?? 'tails'); // (the Checkup after the attack flips for Sleep and Burn too)
  return applyAction(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: index,
    ...(options.addon !== undefined ? { addon: options.addon } : {}),
  });
}
/** The conditions given during the attack, from the log (the Checkup after it can already have cured some). */
const statusOf = (state: GameState) =>
  [
    ...new Set(
      state.log.flatMap((line) => {
        const found = /is now (Asleep|Burned|Confused|Paralyzed|Poisoned)\.$/.exec(line);
        return found ? [found[1]] : [];
      }),
    ),
  ].sort();
/** The damage the attack dealt to the Defending Pokémon (Checkup damage not counted). */
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const sorted = (...s: StatusCondition[]) => s.sort();

const plain: [string, StatusCondition[]][] = [
  ['Amaura|Icy Wind', ['Asleep']],
  ['Exeggcute|Hypnosis', ['Asleep']],
  ['Poliwrath|Hypnosis', ['Asleep']],
  ['Milotic ex|Hypno Splash', ['Asleep']],
  ['Brute Bonnet|Poison Spray', ['Poisoned']],
  ["Erika's Gloom|Poison Spray", ['Poisoned']],
  ["Team Rocket's Zubat|Poison Spray", ['Poisoned']],
  ['Foongus|Toxic Spore', ['Poisoned']],
  ['Skorupi|Poison Jab', ['Poisoned']],
  ['Spinarak|Poison Sting', ['Poisoned']],
  ['Venipede|Spit Poison', ['Poisoned']],
  ['Cofagrigus|Perplex', ['Confused']],
  ['Farigiraf|Eerie Wave', ['Confused']],
  ['Mr. Mime|Eerie Wave', ['Confused']],
  ['Reuniclus|Brain Shake', ['Confused']],
  ['Swablu|Disarming Voice', ['Confused']],
  ["Team Rocket's Golbat|Confuse Ray", ['Confused']],
  ["Team Rocket's Persian ex|Cruel Slash", ['Confused']],
  ['Umbreon ex|Moon Mirage', ['Confused']],
  ['Zubat|Supersonic', ['Confused']],
  ['Fuecoco|Heat Burn', ['Burned']],
  ['Hisuian Arcanine|Searing Flame', ['Burned']],
  ['Volcanion|Singe', ['Burned']],
  ['Vulpix|Singe', ['Burned']],
  ['Crobat|Poison Sound Wave', ['Confused', 'Poisoned']],
  ['Dustox|Twilight Poison', ['Asleep', 'Poisoned']],
  ["Erika's Vileplume ex|Bloom Powder", ['Asleep', 'Poisoned']],
  ['Mega Delphox ex|Eerie Glow', ['Burned', 'Confused']],
  ["Team Rocket's Houndoom|Cruel Coal", ['Burned', 'Confused']],
];

const onHeads: [string, StatusCondition][] = [
  ['Dedenne|Thunder Shock', 'Paralyzed'],
  ["Erika's Tangela|Bind", 'Paralyzed'],
  ['Frogadier|Numbing Water', 'Paralyzed'],
  ['Jynx|Psy Bolt', 'Paralyzed'],
  ['Onix|Bind', 'Paralyzed'],
  ['Servine|Wrap', 'Paralyzed'],
  ["Team Rocket's Ekans|Drag Down", 'Paralyzed'],
  ["Team Rocket's Flaaffy|Thunder Shock", 'Paralyzed'],
  ['Zapdos|Thunder Wave', 'Paralyzed'],
  ['Magmar|Searing Flame', 'Burned'],
  ['Magmortar|Searing Flame', 'Burned'],
];

describe('Special Condition attacks', () => {
  it('gives the Defending Pokémon its Special Conditions', () =>
    eachRow(plain, (key, expected) => {
      expect(statusOf(attackWith(key))).toEqual(sorted(...expected));
    }));

  it('heads gives the condition, tails nothing', () =>
    eachRow(onHeads, (key, status) => {
      expect(statusOf(attackWith(key, { coin: 'heads' }))).toEqual([status]);
      expect(statusOf(attackWith(key, { coin: 'tails' }))).toEqual([]);
    }));

  it('affects the attacker, not the Defending Pokémon', () =>
    eachRow(
      [
        ['Conkeldurr|Tantrum', 'Confused'],
        ['Wailord ex|Falling Down', 'Asleep'],
      ] as const,
      (key, status) => {
        const after = attackWith(key);
        expect(after.players.player.active!.status).toEqual([status]);
        expect(after.players.bot.active!.status).toEqual([]);
      },
    ));

  it('also stops it retreating during its next turn', () =>
    eachRow(
      [
        ['Pecharunt|Poison Chain', ['Poisoned']],
        ['Whirlipede|Poison Ring', ['Poisoned']],
        ['Scovillain ex|Chili Snapper Bind', ['Burned']],
        ["Team Rocket's Muk|Gooped Up", ['Confused']],
      ] as const,
      (key, status) => {
        const after = attackWith(key);
        expect(statusOf(after)).toEqual([...status]);
        expect(after.players.bot.active!.effects?.some((e) => e.kind === 'cantRetreat')).toBe(true);
      },
    ));

  it('Black Kyurem ex: Paralyzes a [N] Pokémon only', () => {
    expect(
      statusOf(attackWith('Black Kyurem ex|Ice Age', { defender: makeMon(wall('Dragon')) })),
    ).toEqual(['Paralyzed']);
    expect(statusOf(attackWith('Black Kyurem ex|Ice Age'))).toEqual([]);
  });

  it('Mega Camerupt ex: 160 more damage against a Burned Pokémon', () => {
    const base = named('Mega Camerupt ex').attacks!.find((a) => a.name === 'Roasting Heat')!.damage;
    const damage = (status: StatusCondition[]) =>
      dealt(
        attackWith('Mega Camerupt ex|Roasting Heat', { defender: makeMon(wall(), { status }) }),
      );
    expect(damage([])).toBe(base);
    expect(damage(['Burned'])).toBe(base + 160);
  });

  it('Scolipede: 90 more damage against a Poisoned Pokémon', () => {
    const base = named('Scolipede', 'Venoshock').attacks!.find(
      (a) => a.name === 'Venoshock',
    )!.damage;
    const damage = (status: StatusCondition[]) =>
      dealt(attackWith('Scolipede|Venoshock', { defender: makeMon(wall(), { status }) }));
    expect(damage([])).toBe(base);
    expect(damage(['Poisoned'])).toBe(base + 90);
  });

  it('Okidogi ex: 130 more damage when it is Poisoned itself', () => {
    const base = named('Okidogi ex', 'Chain-Crazed').attacks!.find(
      (a) => a.name === 'Chain-Crazed',
    )!.damage;
    const damage = (status: StatusCondition[]) =>
      dealt(attackWith('Okidogi ex|Chain-Crazed', { attacker: { status } }));
    expect(damage([])).toBe(base);
    expect(damage(['Poisoned'])).toBe(base + 130);
  });

  it('Drapion: 70 damage to itself, and Paralyzes and Poisons the Defending Pokémon', () => {
    const after = attackWith('Drapion|Hazardous Tail');
    expect(after.players.player.active!.damageCounters).toBe(7);
    expect(statusOf(after)).toEqual(['Paralyzed', 'Poisoned']);
  });

  it('Pawmot: the add-on is a choice, and costs 60 damage to itself', () => {
    const asked = attackWith('Pawmot|Voltaic Fist');
    expect(asked.pendingConfirm?.source).toBe('Voltaic Fist'); // "you may ..."
    const taken = attackWith('Pawmot|Voltaic Fist', { addon: true });
    expect(taken.players.player.active!.damageCounters).toBe(6);
    expect(statusOf(taken)).toEqual(['Paralyzed']);
    const declined = attackWith('Pawmot|Voltaic Fist', { addon: false });
    expect(declined.players.player.active!.damageCounters).toBe(0);
    expect(statusOf(declined)).toEqual([]);
  });

  it("N's Joltik: discards the Defending Pokémon's Tools first, and Paralyzes only if it did", () => {
    const tool = named("Hero's Cape").id;
    const withTool = attackWith("N's Joltik|Zapping Short", {
      defender: makeMon(wall(), { tools: [tool] }),
    });
    expect(withTool.players.bot.active!.tools).toEqual([]);
    expect(withTool.players.bot.discard).toContain(tool);
    expect(statusOf(withTool)).toEqual(['Paralyzed']);
    expect(statusOf(attackWith("N's Joltik|Zapping Short"))).toEqual([]);
  });

  it('is stopped by effect prevention (Mist Energy) but damage still counts', () => {
    const mist = named('Mist Energy').id;
    const after = attackWith('Amaura|Icy Wind', {
      defender: makeMon(wall(), { energyCards: [mist] }),
    });
    expect(statusOf(after)).toEqual([]);
  });
});
