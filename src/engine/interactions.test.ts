import { expect } from 'vitest';
import { CARD_LIST } from '../cards/data';
import { eachRow } from '../eachRow';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason, trainerUnavailableReason } from './actions';
import { effectiveHp, retreatCostOf } from './passives';
import { advanceTo, cardNamed, energyFor, mainState, makeMon, rngFor } from './testUtils';
import type { GameState, PlayerId, PokemonInPlay } from './types';

/**
 * Cards acting on each other that the 2026-12-23 scan found wrong (rulings.md, "Card interactions"). Each check plays the
 * pair in the engine on the player's turn 4, both sides empty but for the Pokémon given.
 */

const id = (name: string) => cardNamed(name).id;
/** The printing of `name` with this Ability. */
const withAbility = (name: string, ability: string) => {
  const found = CARD_LIST.find(
    (card) => card.name === name && card.abilities?.some((one) => one.name === ability),
  );
  if (!found) throw new Error(`card not found: ${name} with ${ability}`);
  return found;
};
/** A Pokémon in play, by name or (with `ability`) the printing that has it. */
const mon = (name: string, ability?: string, over: Partial<PokemonInPlay> = {}) =>
  makeMon(ability ? withAbility(name, ability) : cardNamed(name), over);

interface Side {
  active: PokemonInPlay;
  bench?: PokemonInPlay[];
  hand?: string[];
  discard?: string[];
}
function board(player: Side, bot: Side, stadium?: string, turn = 4): GameState {
  const state = structuredClone(advanceTo(mainState('bot'), turn));
  for (const [who, side] of [
    ['player', player],
    ['bot', bot],
  ] as [PlayerId, Side][]) {
    const to = state.players[who];
    to.active = side.active;
    to.bench = side.bench ?? [];
    to.hand = side.hand ?? [];
    to.discard = side.discard ?? [];
  }
  if (stadium) {
    state.stadium = id(stadium);
    state.stadiumOwner = 'player';
  }
  return state;
}

/** A Pokémon with the Energy its attack costs. */
const ready = (name: string, attack: string, over: Partial<PokemonInPlay> = {}) => {
  const card = cardNamed(name, attack);
  return makeMon(card, {
    energyCards: energyFor(card.attacks!.find((one) => one.name === attack)!.cost),
    ...over,
  });
};
/** Answer every choice: the option `want` names when it is there, else the first. */
function settle(state: GameState, want?: { owner: PlayerId; slot: 'active' | number }): GameState {
  let now = state;
  if (now.pendingSearch)
    now = applyAction(now, { type: 'ResolveSearch', player: now.pendingSearch.player, picks: [] });
  for (let step = 0; step < 6 && now.pendingChoice; step += 1) {
    const { options, player } = now.pendingChoice;
    const at = options.findIndex(
      (one) => one.kind === 'pokemon' && one.owner === want?.owner && one.slot === want.slot,
    );
    now = applyAction(now, { type: 'ResolveChoice', player, picks: [Math.max(0, at)] });
  }
  return now;
}
function attack(state: GameState, name: string, extra: { addon?: boolean } = {}): GameState {
  const attackIndex = state.players.player.active!.card.attacks!.findIndex((a) => a.name === name);
  const next = applyAction(state, { type: 'Attack', player: 'player', attackIndex, ...extra });
  expect(next, name).not.toBe(state);
  return next;
}
const ability = (state: GameState, target: 'active' | number) =>
  applyAction(state, { type: 'UseAbility', player: 'player', target, abilityIndex: 0 });
const duskull = () => mon('Duskull');
const wall = () => mon('Mega Audino ex');

describe('Energy provided, not Energy cards', () => {
  it('Psychic (Rabsca, Alakazam, Beheeyem) counts Ignition Energy on an Evolution Pokémon as 3', () =>
    eachRow(
      [
        ['Rabsca', 100],
        ['Alakazam', 160],
        ['Beheeyem', 170],
      ] as const,
      (name, damage) => {
        const target = mon('Mega Lopunny ex', undefined, { energyCards: [id('Ignition Energy')] });
        target.card = { ...target.card, weakness: undefined, resistance: undefined };
        const done = attack(
          board({ active: ready(name, 'Psychic') }, { active: target }),
          'Psychic',
        );
        expect(done.players.bot.active!.damageCounters * 10).toBe(damage);
      },
    ));

  it('Magnetic Burst counts the Energy in play', () => {
    const shocks = ready('Sandy Shocks', 'Magnetic Burst');
    const bench = [mon('Mega Lopunny ex', undefined, { energyCards: [id('Ignition Energy')] })];
    const done = attack(board({ active: shocks, bench }, { active: wall() }), 'Magnetic Burst');
    expect(done.players.bot.active!.damageCounters).toBe(9);
  });

  it('Energy of every type switches on Adrena-Power, Metal Bridge and Scale Up', () => {
    for (const energy of ['Legacy Energy', 'Prism Energy']) {
      const okidogi = mon('Okidogi', 'Adrena-Power', { energyCards: [id(energy)] });
      expect(effectiveHp(board({ active: okidogi }, { active: wall() }), okidogi)).toBe(230);
    }
    const heavy = mon('Iron Thorns ex', undefined, { energyCards: [id('Legacy Energy')] });
    const metal = board(
      { active: heavy, bench: [mon('Archaludon', 'Metal Bridge')] },
      { active: wall() },
    );
    expect(retreatCostOf(metal, 'player', heavy).cost).toBe(0);
    const tree = mon('Alolan Exeggutor', 'Scale Up', {
      energyCards: [...energyFor(Array(5).fill('Grass')), id('Legacy Energy')],
    });
    expect(effectiveHp(board({ active: tree }, { active: wall() }), tree)).toBe(400);
  });
});

describe('Energy attached from the hand by an effect', () => {
  it('sets off Gnawing Curse', () => {
    const curse = { active: mon('Gengar ex', 'Gnawing Curse') };
    const fire = energyFor(['Fire'])[0];
    const flame = board(
      {
        active: wall(),
        bench: [mon("Ethan's Ho-Oh ex", 'Golden Flame')],
        hand: [fire],
      },
      curse,
    );
    expect(settle(ability(flame, 0)).players.player.bench[0].damageCounters).toBe(2);

    for (const [name, move] of [
      ['Chansey', 'Lucky Attachment'],
      ['Alolan Exeggutor ex', 'Tropical Frenzy'],
    ]) {
      const held = attack(board({ active: ready(name, move), hand: [fire] }, curse), move);
      const done = applyAction(held, {
        type: 'ResolveAttach',
        player: 'player',
        card: 0,
        target: 'active',
      });
      expect(done.players.player.active!.damageCounters, move).toBe(2);
    }

    const water = energyFor(['Water'])[0];
    const wave = board({ active: ready('Gorebyss', 'Crescendo Wave'), hand: [water] }, curse);
    const waved = applyAction(wave, {
      type: 'Attack',
      player: 'player',
      attackIndex: wave.players.player.active!.card.attacks!.findIndex(
        (one) => one.name === 'Crescendo Wave',
      ),
      picks: [0],
    });
    expect(waved.players.player.active!.damageCounters).toBe(2);
  });
});

describe('Knock Outs by an attack', () => {
  const taken = (state: GameState) => 6 - state.players.player.prizes.length;

  it('Shadowy Concealment counts for the only Mega Gengar ex itself', () => {
    const gengar = mon('Mega Gengar ex', 'Shadowy Concealment', { damageCounters: 34 });
    const state = board(
      { active: ready('Cinderace ex', 'Flare Strike') },
      { active: gengar, bench: [duskull()] },
    );
    expect(taken(attack(state, 'Flare Strike'))).toBe(2);
  });

  it('An Ability switched off by Midnight Fluttering stays off as its Pokémon is Knocked Out', () => {
    for (const [name, power] of [
      ['Maractus', 'Exploding Needles'],
      ['Gengar ex', 'Fainting Spell'],
    ]) {
      const victim = mon(name, power);
      victim.damageCounters = victim.card.hp! / 10 - 1;
      const state = board(
        { active: ready('Flutter Mane', 'Hex Hurl'), bench: [duskull()] },
        { active: victim, bench: [duskull()] },
      );
      state.rngState = rngFor('heads');
      const done = settle(attack(state, 'Hex Hurl'));
      expect(done.players.bot.active, name).not.toBe(victim);
      expect(done.players.player.active?.damageCounters, name).toBe(0);
    }
  });

  it('An attacker that switched itself out is still the Attacking Pokémon', () => {
    const storm = (victim: PokemonInPlay) =>
      settle(
        attack(
          board(
            { active: ready('Flygon ex', 'Reversing Storm'), bench: [mon('Bouffalant')] },
            { active: victim, bench: [duskull()] },
          ),
          'Reversing Storm',
        ),
      );
    const needles = storm(mon('Maractus', 'Exploding Needles')).players.player;
    expect(needles.active!.card.name).toBe('Bouffalant');
    expect(needles.active!.damageCounters).toBe(0);
    expect(needles.bench[0].damageCounters).toBe(6);
    expect(taken(storm(mon('Shedinja', 'Fragile Husk')))).toBe(0);
  });
});

describe('Protection', () => {
  const banette = () => mon('Banette', "Hide 'n' Sneak");

  it("Hide 'n' Sneak stops attack effects and Abilities, also against Midnight Fluttering", () => {
    const zubat = () => ready('Zubat', 'Supersonic');
    expect(
      attack(board({ active: zubat() }, { active: banette() }), 'Supersonic').players.bot.active!
        .status,
    ).toEqual([]);
    for (const active of [duskull(), mon('Flutter Mane', 'Midnight Fluttering')]) {
      const state = board(
        { active, bench: [mon('Dusclops', 'Cursed Blast')] },
        { active: banette() },
      );
      expect(settle(ability(state, 0)).players.bot.active!.damageCounters).toBe(0);
    }
    const burned = board({ active: mon('Volcanion ex', 'Scalding Steam') }, { active: banette() });
    expect(ability(burned, 'active').players.bot.active!.status).toEqual([]);
  });

  it("Hide 'n' Sneak doesn't stop an Energy card's counters", () => {
    const spiky = mon('Mega Audino ex', undefined, { energyCards: [id('Spiky Energy')] });
    const state = board({ active: ready('Banette', 'Puppet Pull') }, { active: spiky });
    expect(settle(attack(state, 'Puppet Pull')).players.player.active!.damageCounters).toBe(2);
  });

  it('Cleaning Up and Slight Shift respect what protects the Pokémon', () => {
    const skeledirge = mon('Skeledirge', 'Unaware', { tools: [id('Survival Brace')] });
    const cleaned = attack(
      board({ active: ready('Minccino', 'Cleaning Up') }, { active: skeledirge }),
      'Cleaning Up',
    );
    expect(settle(cleaned).players.bot.active!.tools).toHaveLength(1);

    const elgyem = ready('Elgyem', 'Slight Shift', { energyCards: [id('Prism Energy')] });
    const shifted = attack(
      board(
        { active: elgyem },
        {
          active: mon('Bouffalant', undefined, { energyCards: energyFor(['Fire']) }),
          bench: [mon('Carracosta', 'Mighty Shell')],
        },
      ),
      'Slight Shift',
    );
    expect(settle(shifted).players.bot.bench[0].energyCards).toEqual([]);
  });

  it("Diamond Coat doesn't reduce Spiky Hopper", () => {
    const state = board(
      { active: ready('Mega Lopunny ex', 'Spiky Hopper') },
      { active: mon('Mega Diancie ex', 'Diamond Coat') },
    );
    expect(attack(state, 'Spiky Hopper').players.bot.active!.damageCounters).toBe(16);
  });

  it("A Tool doesn't reduce these attacks either, and a Berry isn't used up", () => {
    // Custom Vest against a Mega Evolution Pokémon ex, Babiri Berry against a [M] Pokémon: 60 less from other attacks.
    for (const [name, move, tool, counters] of [
      ['Mega Lopunny ex', 'Spiky Hopper', 'Custom Vest', 16],
      ['Jirachi ex', 'Swift', 'Babiri Berry', 15],
    ] as const) {
      const wearer = mon('Iron Thorns ex', undefined, { tools: [id(tool)] });
      const hit = attack(board({ active: ready(name, move) }, { active: wearer }), move);
      expect(hit.players.bot.active!.damageCounters, tool).toBe(counters);
      expect(hit.players.bot.active!.tools).toEqual([id(tool)]);
    }
  });

  it('Mentally Calm leaves Crobat ex its cards', () => {
    const state = board(
      { active: ready("Team Rocket's Crobat ex", "Assassin's Return"), bench: [duskull()] },
      { active: wall(), bench: [mon('Milotic', 'Mentally Calm')] },
    );
    const before = state.players.player.active!.energyCards.length;
    const done = attack(state, "Assassin's Return", { addon: true }).players.player.active!;
    expect(done.card.name).toBe("Team Rocket's Crobat ex");
    expect(done.energyCards).toHaveLength(before);
  });
});

describe('Abilities switched off', () => {
  it('Midnight Fluttering ends Initialization, and Boom Boom Groove needs a working Festival Lead', () => {
    const mane = () => mon('Flutter Mane', 'Midnight Fluttering');
    const latias = mon('Latias ex', 'Skyliner');
    const free = board(
      { active: mane(), bench: [latias] },
      { active: mon('Iron Thorns ex', 'Initialization') },
    );
    expect(retreatCostOf(free, 'player', free.players.player.active!).cost).toBe(0);

    const groove = (active: PokemonInPlay) =>
      board(
        { active: mon('Dipplin', 'Festival Lead'), bench: [mon('Thwackey', 'Boom Boom Groove')] },
        { active },
      );
    const on = groove(wall());
    expect(ability(on, 0)).not.toBe(on);
    const off = groove(mane());
    expect(ability(off, 0)).toBe(off);
  });

  it('Memory Helix keeps the conditions of the attack it borrows', () => {
    const terapagos = makeMon(cardNamed('Terapagos ex', 'Unified Beatdown'));
    const mew = mon('Mew ex', 'Memory Helix', { energyCards: energyFor(['Psychic', 'Psychic']) });
    const state = board({ active: mew, bench: [terapagos] }, { active: wall() }, undefined, 2);
    const index = terapagos.card.attacks!.findIndex((one) => one.name === 'Unified Beatdown');
    expect(attackUnavailableReason(state, 'player', index, 0)).toMatch(/first turn/);
  });
});

describe('Rare Candy plays the Stage 2 from the hand', () => {
  const candy = () => [id('Rare Candy'), withAbility('Alakazam', 'Psychic Draw').id];
  const facing = (bot: Side) => board({ active: mon('Abra'), hand: candy() }, bot);
  const reason = (state: GameState) => trainerUnavailableReason(state, 'player', id('Rare Candy'));

  it('Potent Glare and Evolution Jammer stop it; Darkest Impulse sees it', () => {
    expect(reason(facing({ active: wall() }))).toBeNull();
    expect(reason(facing({ active: mon("Team Rocket's Arbok", 'Potent Glare') }))).not.toBeNull();

    const jammer = board(
      { active: mon('Abra') },
      { active: ready('Bronzong', 'Evolution Jammer') },
      undefined,
      3,
    );
    const locked = applyAction(jammer, {
      type: 'Attack',
      player: 'bot',
      attackIndex: jammer.players.bot.active!.card.attacks!.findIndex(
        (one) => one.name === 'Evolution Jammer',
      ),
    });
    locked.players.player.hand = candy();
    expect(reason(locked)).toMatch(/Evolution Jammer/);

    const impulse = facing({
      active: wall(),
      bench: [mon("Team Rocket's Ampharos", 'Darkest Impulse')],
    });
    const evolved = settle(
      applyAction(impulse, { type: 'UseTrainer', player: 'player', cardId: id('Rare Candy') }),
    ).players.player.active!;
    expect(evolved.card.name).toBe('Alakazam');
    expect(evolved.damageCounters).toBe(4);
  });
});

describe('Stadiums and Tools', () => {
  it('Risky Ruins: Pokémon from the discard pile too', () => {
    const discard = [id('Duskull')];
    const come = board(
      { active: ready('Duskull', 'Come and Get You'), discard },
      { active: wall() },
      'Risky Ruins',
    );
    const fin = board(
      { active: mon('Alomomola', 'Gentle Fin'), discard },
      { active: wall() },
      'Risky Ruins',
    );
    for (const done of [attack(come, 'Come and Get You'), ability(fin, 'active')])
      expect(settle(done).players.player.bench[0].damageCounters).toBe(2);
  });

  it('Battle Cage: counters an attack moves to the Bench are lost, to the Active Pokémon they land', () => {
    const moved = (slot: 'active' | number) =>
      settle(
        attack(
          board(
            {
              active: ready('Cofagrigus', 'Extended Damagriiigus'),
              bench: [mon('Bouffalant', undefined, { damageCounters: 5 })],
            },
            { active: wall(), bench: [mon('Bouffalant')] },
            'Battle Cage',
          ),
          'Extended Damagriiigus',
        ),
        { owner: 'bot', slot },
      ).players;
    const bench = moved(0);
    expect(bench.player.bench[0].damageCounters).toBe(0);
    expect(bench.bot.bench[0].damageCounters).toBe(0);
    expect(moved('active').bot.active!.damageCounters).toBe(5);
  });

  it('Battle Cage lets the counters of an Energy card reach a Benched attacker', () => {
    const spiky = mon('Mega Audino ex', undefined, { energyCards: [id('Spiky Energy')] });
    const hit = board(
      { active: ready('Flygon ex', 'Reversing Storm'), bench: [mon('Bouffalant')] },
      { active: spiky },
      'Battle Cage',
    );
    const mine = settle(attack(hit, 'Reversing Storm')).players.player;
    expect(mine.bench[0].card.name).toBe('Flygon ex');
    expect(mine.bench[0].damageCounters).toBe(2);
  });

  it("Your own attack on your Bench: Full Metal Lab and Survival Brace don't help", () => {
    const quake = (benched: PokemonInPlay, stadium?: string) =>
      attack(
        board(
          { active: ready('Diggersby', 'Earthquake'), bench: [benched] },
          { active: wall() },
          stadium,
        ),
        'Earthquake',
      ).players.player.bench;
    expect(quake(mon('Beldum'), 'Full Metal Lab')[0].damageCounters).toBe(3);
    expect(quake(mon('Igglybuff', undefined, { tools: [id('Survival Brace')] }))).toEqual([]);
  });
});
