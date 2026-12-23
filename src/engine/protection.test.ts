import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from './actions';
import { addEffect } from './lasting';
import { placeDamageCounters } from './effects';
import {
  attackEffectsPreventedReason,
  countersPreventedReason,
  damagePreventedReason,
} from './passives';
import { inflictStatus } from './status';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, EnergyType, GameState, PokemonInPlay } from './types';

/** Batch V: Abilities that prevent damage and effects or take less damage. */

const base = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!;
const plain = (extra: Partial<CardDef> = {}): CardDef => ({
  ...base,
  hp: 990,
  type: 'Colorless',
  weakness: undefined,
  resistance: undefined,
  retreat: 0,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 30 }],
  ...extra,
});
const withAbility = (name: string, ability: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).some((a) => a.name === ability))!;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(
    { ...withAbility(name, ability), weakness: undefined, resistance: undefined },
    { turnPlayed: 1, ...extra },
  );
const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const special = CARD_LIST.find(
  (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
)!.id;
const ex = { tags: ['ex'] };

/** The player's turn 4: their Active attacks the bot's Active (`defender`) with `damage`; `bench` is the bot's Bench. */
function fight(
  defender: PokemonInPlay,
  {
    attacker = plain(),
    bench = [],
    damage = 30,
  }: { attacker?: CardDef; bench?: PokemonInPlay[]; damage?: number } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon({ ...attacker, attacks: [{ name: 'Hit', cost: [], damage }] }),
  );
  state = withBench(state, 'player', [makeMon(plain())]);
  state = withActive(state, 'bot', defender);
  return withBench(state, 'bot', bench);
}
const hit = (state: GameState) =>
  applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0 }).players.bot.active!
    .damageCounters;

describe('Abilities that prevent damage', () => {
  it('stop the attackers they name, and only those', () => {
    for (const [name, ability, stopped, passed] of [
      // [Pokémon, Ability, an attacker it stops, one it doesn't]
      ['Crustle', 'Mysterious Rock Inn', plain(ex), plain()],
      ['Sylveon', 'Safeguard', plain(ex), plain()],
      [
        'Farigiraf ex',
        'Armor Tail',
        plain({ ...ex, subtypes: ['Basic'] }),
        plain({ ...ex, subtypes: ['Stage 1'] }),
      ],
      [
        'Cornerstone Mask Ogerpon ex',
        'Cornerstone Stance',
        plain({ abilities: [{ name: 'A', effect: 'x' }] }),
        plain(),
      ],
      ['Milotic ex', 'Sparkling Scales', plain({ tags: ['Tera'] }), plain()],
    ] as [string, string, CardDef, CardDef][]) {
      expect(hit(fight(mon(name, ability), { attacker: stopped }))).toBe(0);
      expect(hit(fight(mon(name, ability), { attacker: passed }))).toBe(3);
    }
    // Carracosta: an attacker with a Special Energy attached.
    const shell = () => mon('Carracosta', 'Mighty Shell');
    const charged = plain();
    let state = fight(shell(), { attacker: charged });
    state.players.player.active!.energyCards = [special];
    expect(
      applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0 }).players.bot.active!
        .damageCounters,
    ).toBe(0);
    expect(hit(fight(shell()))).toBe(3);
    // Bastiodon on the Bench: attackers with 2 or less Energy attached, for every Pokémon of its player.
    const bastion = () => mon('Bastiodon', 'Ancient Bulwark');
    expect(hit(fight(makeMon(plain()), { bench: [bastion()] }))).toBe(0);
    state = fight(makeMon(plain()), { bench: [bastion()] });
    state.players.player.active!.energyCards = [energy('Fire'), energy('Fire'), energy('Fire')];
    expect(
      applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0 }).players.bot.active!
        .damageCounters,
    ).toBe(3);
    // Not while Bastiodon is the Active Pokémon.
    expect(hit(fight(bastion()))).toBe(3);
  });

  it('do not stop attacks that ignore effects on the Active Pokémon', () => {
    const wall = () => mon('Crustle', 'Mysterious Rock Inn');
    for (const [name, attack, counters] of [
      ['Mega Lopunny ex', 'Spiky Hopper', 16],
      ['Mega Lopunny ex', 'Gale Thrust', 0],
      ['Dudunsparce ex', 'Destructive Drill', 15],
    ] as [string, string, number][]) {
      const card = CARD_LIST.find(
        (c) => c.name === name && c.attacks?.some((a) => a.name === attack),
      )!;
      const attackIndex = card.attacks!.findIndex((a) => a.name === attack);
      const state = fight(wall());
      state.players.player.active = makeMon(card, {
        energyCards: [energy('Fire'), energy('Fire'), energy('Fire')],
      });
      // (150 HP: a Knock Out leaves no Active to read, so the wall gets HP to spare.)
      state.players.bot.active!.card = { ...state.players.bot.active!.card, hp: 300 };
      expect(
        applyAction(state, { type: 'Attack', player: 'player', attackIndex }).players.bot.active!
          .damageCounters,
        attack,
      ).toBe(counters);
    }
  });

  it('Smooth Coat and Adrena-Pheromone flip a coin', () => {
    const cinccino = () => mon('Cinccino ex', 'Smooth Coat');
    const heads = fight(cinccino());
    heads.rngState = rngFor('heads');
    expect(hit(heads)).toBe(0);
    const tails = fight(cinccino());
    tails.rngState = rngFor('tails');
    expect(hit(tails)).toBe(3);
    // Fezandipiti needs a [D] Energy attached.
    const bare = fight(mon('Fezandipiti', 'Adrena-Pheromone'));
    bare.rngState = rngFor('heads');
    expect(hit(bare)).toBe(3);
    const dark = fight(
      mon('Fezandipiti', 'Adrena-Pheromone', { energyCards: [energy('Darkness')] }),
    );
    dark.rngState = rngFor('heads');
    expect(hit(dark)).toBe(0);
  });

  it('Misty’s Magikarp, Poltchageist and Rabsca protect the Bench from damage and effects', () => {
    for (const [name, ability] of [
      ["Misty's Magikarp", 'So Submerged'],
      ['Poltchageist', 'Storehouse Hideaway'],
    ] as const) {
      const holder = mon(name, ability);
      const state = fight(makeMon(plain()), { bench: [holder] });
      const attacker = state.players.player.active!;
      expect(damagePreventedReason(state, 'player', 'bot', 0, holder, attacker)).toBe(ability);
      expect(attackEffectsPreventedReason(state, 'player', 'bot', holder, attacker)).toBe(ability);
      // Active, it protects nothing.
      const active = fight(mon(name, ability), { damage: 10 });
      expect(hit(active)).toBe(1);
    }
    const rabsca = mon('Rabsca', 'Spherical Shield');
    const other = makeMon(plain());
    const state = fight(makeMon(plain()), { bench: [rabsca, other] });
    const attacker = state.players.player.active!;
    expect(damagePreventedReason(state, 'player', 'bot', 1, other, attacker)).toBe(
      'Spherical Shield',
    );
    expect(attackEffectsPreventedReason(state, 'player', 'bot', other, attacker)).toBe(
      'Spherical Shield',
    );
    expect(hit(state)).toBe(3); // the Active Pokémon isn't covered
  });
});

describe('Abilities that take less damage', () => {
  it('Exoskeleton, Diamond Coat, Tundra Wall, Curly Wall, Stone Palace', () => {
    expect(hit(fight(mon('Kakuna', 'Exoskeleton'), { damage: 30 }))).toBe(1);
    expect(hit(fight(mon('Mega Diancie ex', 'Diamond Coat'), { damage: 30 }))).toBe(0);
    // Aurorus lowers damage to any of its player's Pokémon that has [W] Energy by 50, not one without.
    const aurorus = () => mon('Aurorus', 'Tundra Wall');
    expect(
      hit(
        fight(makeMon(plain(), { energyCards: [energy('Water')] }), {
          bench: [aurorus()],
          damage: 90,
        }),
      ),
    ).toBe(4);
    expect(hit(fight(makeMon(plain()), { bench: [aurorus()], damage: 90 }))).toBe(9);
    // Two Aurorus don't stack.
    expect(
      hit(
        fight(makeMon(plain(), { energyCards: [energy('Water')] }), {
          bench: [aurorus(), aurorus()],
          damage: 90,
        }),
      ),
    ).toBe(4);
    // Bouffalant: needs another Bouffalant in play.
    const bouffalant = () => mon('Bouffalant', 'Curly Wall');
    expect(hit(fight(makeMon(plain()), { bench: [bouffalant(), bouffalant()], damage: 90 }))).toBe(
      3,
    );
    expect(hit(fight(makeMon(plain()), { bench: [bouffalant()], damage: 90 }))).toBe(9);
    // Steven's Carbink on the Bench: Steven's Pokémon take 30 less.
    const stevens = () => makeMon(plain({ name: "Steven's Test" }));
    expect(
      hit(fight(stevens(), { bench: [mon("Steven's Carbink", 'Stone Palace')], damage: 90 })),
    ).toBe(6);
    expect(
      hit(
        fight(makeMon(plain()), { bench: [mon("Steven's Carbink", 'Stone Palace')], damage: 90 }),
      ),
    ).toBe(9);
  });
});

describe('Abilities that prevent effects', () => {
  it('Unaware, Repelling Veil, Luminous Wing, Insomnia, Snow Camouflage', () => {
    const state = fight(makeMon(plain()));
    const attacker = state.players.player.active!;
    const unaware = mon('Skeledirge', 'Unaware');
    expect(attackEffectsPreventedReason(state, 'player', 'bot', unaware, attacker)).toBe('Unaware');
    expect(damagePreventedReason(state, 'player', 'bot', 'active', unaware, attacker)).toBeNull();
    // Team Rocket's Articuno: its player's Basic Team Rocket's Pokémon.
    const rocket = makeMon(plain({ name: "Team Rocket's Test" }));
    const veiled = fight(rocket, { bench: [mon("Team Rocket's Articuno", 'Repelling Veil')] });
    expect(attackEffectsPreventedReason(veiled, 'player', 'bot', rocket, attacker)).toBe(
      'Repelling Veil',
    );
    const rival = fight(makeMon(plain()), {
      bench: [mon("Team Rocket's Articuno", 'Repelling Veil')],
    });
    expect(
      attackEffectsPreventedReason(rival, 'player', 'bot', rival.players.bot.active!, attacker),
    ).toBeNull();
    // Luminous Wing: counters from the opponent's Abilities, not from its own player's.
    const clefable = mon('Mega Clefable ex', 'Luminous Wing');
    expect(countersPreventedReason(state, 'player', 'bot', 'active', clefable, null)).toBe(
      'Luminous Wing',
    );
    expect(countersPreventedReason(state, 'bot', 'bot', 'active', clefable, null)).toBeNull();
    // Insomnia: can't be Asleep, and the other conditions still work.
    const sleepy = fight(mon('Hoothoot', 'Insomnia'));
    expect(inflictStatus(sleepy, 'bot', 'Asleep', 'player')).toBe(false);
    expect(inflictStatus(sleepy, 'bot', 'Poisoned', 'player')).toBe(true);
    // Snow Camouflage: an Item or Supporter the opponent plays has no effect on Cetitan ex.
    const cetitan = mon('Cetitan ex', 'Snow Camouflage');
    const playing = fight(cetitan);
    const target = playing.players.bot.active!;
    expect(placeDamageCounters(playing, 'player', 'bot', 'active', target, 2, null, 'Test')).toBe(
      true,
    );
    playing.playZone = {
      cardId: cardNamed('Potion').id,
      player: 'player',
    } as GameState['playZone'];
    expect(placeDamageCounters(playing, 'player', 'bot', 'active', target, 2, null, 'Test')).toBe(
      false,
    );
  });

  it('Azure Seas: the attack ignores effects on the Defending Pokémon', () => {
    const wake = plain();
    const reduced = () => {
      const defender = makeMon(plain());
      const state = fight(defender, { attacker: wake, damage: 60 });
      addEffect(state, state.players.bot.active!, {
        kind: 'damageReduction',
        amount: 30,
        source: 'Test',
        inTurns: 0,
      });
      return state;
    };
    expect(hit(reduced())).toBe(3); // 60 - 30 without the Ability
    const walking = reduced();
    walking.players.player.active = makeMon({
      ...mon('Walking Wake ex', 'Azure Seas').card,
      attacks: [{ name: 'Hit', cost: [], damage: 60 }],
      weakness: undefined,
    });
    expect(
      applyAction(walking, { type: 'Attack', player: 'player', attackIndex: 0 }).players.bot.active!
        .damageCounters,
    ).toBe(6);
  });
});
