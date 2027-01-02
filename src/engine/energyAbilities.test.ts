import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { abilityUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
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
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

/** Batch T: Abilities that attach Energy, and the few that were grouped with them. */

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 999 }],
};
const ofType = (type: EnergyType): CardDef => ({ ...plain, type, name: `Plain ${type}` });
const withAbility = (name: string, ability: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).some((a) => a.name === ability))!;
const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(withAbility(name, ability), { turnPlayed: 1, ...extra });
const deckOf = (...front: string[]) => [...front, ...Array(20).fill(cardNamed('Solrock').id)];

/** The player's turn 4: `holder` on the Active Spot (or the Bench), a plain Pokémon in the other spot. */
function game(
  holder: PokemonInPlay,
  {
    onBench = false,
    hand = [],
    deck,
    discard = [],
  }: Partial<{
    onBench: boolean;
    hand: string[];
    deck: string[];
    discard: string[];
  }> = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', onBench ? makeMon(plain) : holder);
  state = withBench(state, 'player', [onBench ? holder : makeMon(plain)]);
  state = withActive(state, 'bot', makeMon(plain));
  state.players.player.hand = hand;
  state.players.player.discard = discard;
  if (deck) state.players.player.deck = deck;
  return state;
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const holderOf = (state: GameState, ability: string) => {
  const side = state.players.player;
  const all = [side.active!, ...side.bench];
  const holder = all.find((p) => (p.card.abilities ?? []).some((a) => a.name === ability))!;
  return {
    holder,
    slot: (side.active === holder ? 'active' : side.bench.indexOf(holder)) as 'active' | number,
  };
};
const reason = (state: GameState, ability: string) => {
  const { holder, slot } = holderOf(state, ability);
  const index = holder.card.abilities!.findIndex((a) => a.name === ability);
  return abilityUnavailableReason(state, 'player', slot, index);
};
const use = (state: GameState, ability: string) => {
  const { holder, slot } = holderOf(state, ability);
  const index = holder.card.abilities!.findIndex((a) => a.name === ability);
  return act(state, { type: 'UseAbility', player: 'player', target: slot, abilityIndex: index });
};
/** Let the bot answer whatever the player is asked, until nothing is pending. */
function settle(state: GameState, who: PlayerId = 'player'): GameState {
  let next = state;
  for (
    let i = 0;
    i < 12 &&
    (next.pendingSearch || next.pendingChoice || next.pendingConfirm || next.pendingAttach);
    i++
  ) {
    next = applyAction(next, chooseAction(next, who));
  }
  return next;
}
const attach = (state: GameState, card: number, target: 'active' | number) =>
  applyAction(state, { type: 'ResolveAttach', player: 'player', card, target });
const all = (state: GameState, who: PlayerId = 'player') => [
  state.players[who].active!,
  ...state.players[who].bench,
];
const attached = (state: GameState) => all(state).reduce((n, p) => n + p.energyCards.length, 0);
const yes = (state: GameState) =>
  act(state, { type: 'ResolveConfirm', player: 'player', yes: true });

describe('Energy attached from the hand or the discard pile by an Ability', () => {
  it('Stone Arms, Inferno Fandango, Pyro Dance, Electric Streamer, Excited Turbo', () => {
    // Barbaracle: a Basic [F] Energy from the hand to a [F] Pokémon (only the Fighting card is held).
    let state = game(mon('Barbaracle', 'Stone Arms'), { hand: [energy('Fire')] });
    expect(reason(state, 'Stone Arms')).toMatch(/Basic \[F\]/);
    state = game(mon('Barbaracle', 'Stone Arms'), {
      hand: [energy('Fighting'), energy('Fighting')],
    });
    const asked = use(state, 'Stone Arms');
    expect(asked.pendingAttach!.cards).toHaveLength(1);
    expect(attach(asked, 0, 0)).toBe(asked); // the Bench Pokémon isn't [F]
    const done = act(asked, { type: 'ResolveAttach', player: 'player', card: 0, target: 'active' });
    expect(done.players.player.active!.energyCards).toEqual([energy('Fighting')]);
    expect(done.players.player.hand).toEqual([energy('Fighting')]);

    // Emboar: as often as you like.
    state = game(mon('Emboar', 'Inferno Fandango'), { hand: [energy('Fire'), energy('Fire')] });
    let step = act(use(state, 'Inferno Fandango'), {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 'active',
    });
    expect(reason(step, 'Inferno Fandango')).toBeNull();
    step = act(use(step, 'Inferno Fandango'), {
      type: 'ResolveAttach',
      player: 'player',
      card: 0,
      target: 0,
    });
    expect(attached(step)).toBe(2);
    expect(reason(step, 'Inferno Fandango')).toMatch(/Basic \[R\]/);

    // Infernape: one [R], one [F], or one of each: two cards are held, and no second of a type.
    state = game(mon('Infernape', 'Pyro Dance'), {
      hand: [energy('Fire'), energy('Fire'), energy('Fighting'), energy('Water')],
    });
    const dance = use(state, 'Pyro Dance');
    expect(dance.pendingAttach!.cards.map((id) => CARD_DB[id].provides).sort()).toEqual([
      'Fighting',
      'Fire',
    ]);
    expect(attached(settle(dance))).toBe(2);

    // Iono's Bellibolt ex: only Iono's Pokémon.
    state = game(mon("Iono's Bellibolt ex", 'Electric Streamer'), { hand: [energy('Lightning')] });
    const streamer = use(state, 'Electric Streamer');
    expect(attach(streamer, 0, 0)).toBe(streamer);
    expect(attach(streamer, 0, 'active')).not.toBe(streamer);

    // Oricorio ex: needs a [R] Mega Evolution Pokémon ex, and goes on a Benched [R] Pokémon.
    const mega = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' &&
        c.type === 'Fire' &&
        c.tags?.includes('Mega') &&
        c.tags?.includes('ex'),
    )!;
    state = game(mon('Oricorio ex', 'Excited Turbo'), { onBench: true, hand: [energy('Fire')] });
    expect(reason(state, 'Excited Turbo')).toMatch(/Mega/);
    state = withActive(state, 'player', makeMon(mega));
    expect(reason(state, 'Excited Turbo')).toBeNull();
    const turbo = use(state, 'Excited Turbo');
    expect(attach(turbo, 0, 'active')).toBe(turbo); // Benched only
    expect(attach(turbo, 0, 0)).not.toBe(turbo);
  });

  it('Seething Spirit, Dynamotor, Charging Up, Overvolt Discharge', () => {
    // Blaziken ex: any Basic Energy, from the discard pile, to any Pokémon.
    let state = game(mon('Blaziken ex', 'Seething Spirit'), {
      discard: [energy('Water'), energy('Water'), energy('Lightning')],
    });
    let done = settle(use(state, 'Seething Spirit'));
    expect(attached(done)).toBe(1);
    expect(done.players.player.discard).toHaveLength(2);

    // Eelektrik: a [L] Energy card to a Benched Pokémon.
    // A Special Energy in the discard pile isn't a [L] Energy card.
    const voltaic = CARD_LIST.find((c) => c.name === 'Voltaic Lightning Energy')!.id;
    state = game(mon('Eelektrik', 'Dynamotor'), { discard: [voltaic] });
    expect(reason(state, 'Dynamotor')).toBe('No Basic [L] Energy card in your discard pile');
    state = game(mon('Eelektrik', 'Dynamotor'), { discard: [voltaic, energy('Lightning')] });
    const dynamo = use(state, 'Dynamotor');
    expect(attach(dynamo, 0, 'active')).toBe(dynamo);
    expect(attach(dynamo, 0, 0).players.player.bench[0].energyCards).toEqual([energy('Lightning')]);

    // Team Rocket's Spidops: to itself, without being asked where.
    state = game(mon("Team Rocket's Spidops", 'Charging Up'), {
      onBench: true,
      discard: [energy('Fire')],
    });
    done = settle(use(state, 'Charging Up'));
    expect(done.players.player.bench[0].energyCards).toEqual([energy('Fire')]);
    expect(done.players.player.discard).toEqual([]);

    // Magneton: up to 3 Basic Energy to [L] Pokémon; then Magneton is Knocked Out (the opponent takes a Prize card).
    state = game(mon('Magneton', 'Overvolt Discharge'), {
      onBench: true,
      discard: Array(4).fill(energy('Lightning')),
    });
    state.players.player.active = makeMon(ofType('Lightning'));
    const prizes = state.players.bot.prizes.length;
    done = settle(use(state, 'Overvolt Discharge'));
    expect(done.players.player.active!.energyCards).toHaveLength(3);
    expect(done.players.player.bench.some((p) => p.card.name === 'Magneton')).toBe(false);
    expect(done.players.player.discard).toContain(cardNamed('Magneton').id);
    expect(done.players.bot.prizes.length).toBe(prizes - 1);
  });

  it('Beat Scales and Energized Steps look at the top of the deck', () => {
    const top = [energy('Fire'), cardNamed('Solrock').id, energy('Water'), energy('Fire')];
    const state = game(mon('Kommo-o', 'Beat Scales'), { deck: deckOf(...top) });
    const looked = use(state, 'Beat Scales');
    expect(looked.pendingAttach!.cards).toHaveLength(6);
    const done = settle(looked);
    expect(done.players.player.active!.energyCards).toHaveLength(3); // the [N] Pokémon is the only target
    expect(done.players.player.deck).toHaveLength(state.players.player.deck.length - 3);

    const grumpig = withAbility('Grumpig', 'Energized Steps');
    const spoink = makeMon(cardNamed('Spoink'), { turnPlayed: 1 });
    const evolving = game(spoink, { hand: [grumpig.id], deck: deckOf(...top) });
    const asked = act(evolving, {
      type: 'Evolve',
      player: 'player',
      cardId: grumpig.id,
      target: 'active',
    });
    expect(asked.pendingConfirm).toMatchObject({ source: 'Energized Steps' });
    const after = settle(yes(asked));
    expect(attached(after)).toBe(3);
  });
});

describe('Energy attached by an Ability when a Pokémon is played, evolves or moves', () => {
  const evolve = (
    base: string,
    evolution: string,
    ability: string,
    extra: Parameters<typeof game>[1],
  ) => {
    const card = withAbility(evolution, ability);
    const state = game(makeMon(cardNamed(base), { turnPlayed: 1 }), {
      ...extra,
      hand: [card.id, ...(extra?.hand ?? [])],
    });
    return act(state, { type: 'Evolve', player: 'player', cardId: card.id, target: 'active' });
  };

  it('Assemble Alloy, Spike-Clad, Punk Up, Battle-Hardened, Impromptu Carrier', () => {
    // Archaludon ex: up to 2 Basic [M] Energy from the discard pile, to [M] Pokémon.
    let asked = evolve('Duraludon', 'Archaludon ex', 'Assemble Alloy', {
      discard: Array(3).fill(energy('Metal')),
    });
    let done = settle(yes(asked));
    expect(done.players.player.active!.energyCards).toHaveLength(2);
    expect(done.players.player.discard).toHaveLength(1);

    // Lycanroc: up to 2 Spiky Energy from the discard pile, to itself.
    const spiky = cardNamed('Spiky Energy').id;
    asked = evolve('Rockruff', 'Lycanroc', 'Spike-Clad', {
      discard: [spiky, spiky, spiky, energy('Fire')],
    });
    done = settle(yes(asked));
    expect(done.players.player.active!.energyCards).toEqual([spiky, spiky]);

    // Marnie's Grimmsnarl ex: up to 5 Basic [D] Energy from the deck, to Marnie's Pokémon only.
    asked = evolve("Marnie's Morgrem", "Marnie's Grimmsnarl ex", 'Punk Up', {
      deck: deckOf(...Array(6).fill(energy('Darkness'))),
    });
    // (Picked here: the bot takes only what it needs, see ai/punkUp.ts.)
    const punk = yes(asked);
    const darkness = punk.players.player.deck.flatMap((id, i) =>
      id === energy('Darkness') ? [i] : [],
    );
    const take = (n: number) =>
      applyAction(punk, { type: 'ResolveSearch', player: 'player', picks: darkness.slice(0, n) });
    expect(take(6)).toBe(punk);
    done = settle(take(5));
    expect(done.players.player.active!.energyCards).toHaveLength(5);
    expect(done.players.player.bench[0].energyCards).toHaveLength(0);

    // Bloodmoon Ursaluna: up to 2 Basic [F] Energy from the hand, when played to the Bench.
    const ursaluna = withAbility('Bloodmoon Ursaluna', 'Battle-Hardened');
    const played = act(
      game(makeMon(plain), { hand: [ursaluna.id, ...Array(3).fill(energy('Fighting'))] }),
      { type: 'PlayBasicToBench', player: 'player', cardId: ursaluna.id },
    );
    done = settle(yes(played));
    const bloodmoon = done.players.player.bench.find((p) => p.card.name === 'Bloodmoon Ursaluna')!;
    expect(bloodmoon.energyCards).toHaveLength(2);
    expect(done.players.player.hand).toHaveLength(1);

    // Farfetch'd: a Pokémon Tool from the deck, onto itself.
    const farfetchd = withAbility("Farfetch'd", 'Impromptu Carrier');
    const tool = cardNamed('Rescue Board').id;
    const carried = act(game(makeMon(plain), { hand: [farfetchd.id], deck: deckOf(tool) }), {
      type: 'PlayBasicToBench',
      player: 'player',
      cardId: farfetchd.id,
    });
    done = settle(yes(carried));
    expect(done.players.player.bench.find((p) => p.card.name === "Farfetch'd")!.tools).toEqual([
      tool,
    ]);
  });

  it('Fall Back to Reload, Buzzing Boost, Zero to Hero when moving between the Active Spot and the Bench', () => {
    const retreat = (state: GameState) =>
      act(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    // Clawitzer moves to the Bench: up to 2 Basic [W] Energy from the hand to it.
    let state = game(
      mon('Clawitzer', 'Fall Back to Reload', { energyCards: [energy('Fire'), energy('Fire')] }),
      {
        hand: Array(3).fill(energy('Water')),
      },
    );
    let done = settle(yes(retreat(state)));
    expect(done.players.player.bench[0].card.name).toBe('Clawitzer');
    expect(done.players.player.bench[0].energyCards).toHaveLength(2);
    expect(done.players.player.hand).toHaveLength(1);

    // Yanmega ex moves to the Active Spot: up to 3 Basic [G] Energy from the deck to it.
    state = game(mon('Yanmega ex', 'Buzzing Boost'), {
      onBench: true,
      deck: deckOf(...Array(4).fill(energy('Grass'))),
    });
    done = settle(yes(retreat(state)));
    expect(done.players.player.active!.card.name).toBe('Yanmega ex');
    expect(done.players.player.active!.energyCards).toHaveLength(3);
    // Moving again the same turn doesn't offer it again.
    const back = applyAction(done, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(back.pendingConfirm).toBeFalsy();

    // Palafin moves to the Bench: a Palafin ex from the deck takes its place, with everything on it.
    const palafinEx = cardNamed('Palafin ex').id;
    state = game(
      mon('Palafin', 'Zero to Hero', { energyCards: [energy('Water')], damageCounters: 2 }),
      {
        deck: deckOf(palafinEx),
      },
    );
    const palafin = state.players.player.active!.card.id;
    done = settle(yes(retreat(state)));
    const swapped = done.players.player.bench[0];
    expect(swapped.card.name).toBe('Palafin ex');
    expect(swapped.damageCounters).toBe(2);
    expect(swapped.energyCards).toEqual([]); // paid for the retreat
    expect(done.players.player.deck).toContain(palafin);
    expect(done.players.player.deck).not.toContain(palafinEx);
  });
});

describe('Searches and other Abilities in Batch T', () => {
  it('X-Boot, Sinister Surge, Evolutionary Guidance, Boisterous Wind, Fermented Juice', () => {
    // Steven's Metagross ex: one [P], one [M] or one of each, onto [P] and [M] Pokémon.
    let state = game(mon("Steven's Metagross ex", 'X-Boot'), {
      deck: deckOf(energy('Psychic'), energy('Psychic'), energy('Metal'), energy('Fire')),
    });
    let done = settle(use(state, 'X-Boot'));
    expect(attached(done)).toBe(2);
    expect(
      all(done)
        .flatMap((p) => p.energyCards)
        .map((id) => CARD_DB[id].provides)
        .sort(),
    ).toEqual(['Metal', 'Psychic']);

    // Toxtricity: a Basic [D] Energy from the deck to a Benched [D] Pokémon, which gets 2 damage counters.
    state = game(mon('Toxtricity', 'Sinister Surge'), { deck: deckOf(energy('Darkness')) });
    expect(reason(state, 'Sinister Surge')).toMatch(/Benched/);
    state.players.player.bench = [makeMon(ofType('Darkness'))];
    const surge = use(state, 'Sinister Surge');
    expect(surge.pendingSearch).toMatchObject({ scope: { kind: 'all' }, destination: 'attach' }); // the deck is shown
    const found = applyAction(surge, { type: 'ResolveSearch', player: 'player', picks: [0] });
    expect(attach(found, 0, 'active')).toBe(found); // a Benched one only
    const nothing = applyAction(surge, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(nothing.players.player.bench[0].damageCounters).toBe(0);
    done = settle(surge);
    expect(done.players.player.bench[0]).toMatchObject({
      energyCards: [energy('Darkness')],
      damageCounters: 2,
    });

    // Dragonair: needs Energy on itself.
    const evolution = CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.evolvesFrom)!.id;
    state = game(mon('Dragonair', 'Evolutionary Guidance'), {
      deck: deckOf(evolution),
    });
    expect(reason(state, 'Evolutionary Guidance')).toMatch(/no Energy/);
    state.players.player.active!.energyCards = [energy('Water')];
    done = settle(use(state, 'Evolutionary Guidance'));
    expect(done.players.player.hand).toContain(evolution);

    // Dustox: heads puts an Energy from the opponent's Active Pokémon into their hand.
    state = game(mon('Dustox', 'Boisterous Wind'));
    expect(reason(state, 'Boisterous Wind')).toMatch(/no Energy/);
    state.players.bot.active!.energyCards = [energy('Fire')];
    state.rngState = rngFor('heads');
    done = settle(use(state, 'Boisterous Wind'));
    expect(done.players.bot.active!.energyCards).toEqual([]);
    expect(done.players.bot.hand).toContain(energy('Fire'));

    // Shuckle: needs [G] Energy on itself, heals 30.
    state = game(mon('Shuckle', 'Fermented Juice'));
    state.players.player.bench[0].damageCounters = 5;
    expect(reason(state, 'Fermented Juice')).toMatch(/\[G\]/);
    state.players.player.active!.energyCards = [energy('Grass')];
    done = settle(use(state, 'Fermented Juice'));
    expect(done.players.player.bench[0].damageCounters).toBe(2);
  });
});

describe('Passive Abilities in Batch T', () => {
  /** The player attacks (999 damage, enough to Knock Out anything) the bot's Active Pokémon. */
  const attackBot = (state: GameState) =>
    act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
  const defend = (holder: PokemonInPlay) => {
    let state = game(makeMon(plain));
    state = withActive(state, 'bot', holder);
    state = withBench(state, 'bot', [makeMon(plain)]);
    return state;
  };

  it('Needly Armor and Pummeling Payback: counters on the attacker, even when Knocked Out', () => {
    let hit = attackBot(
      defend(
        mon('Chesnaught', 'Needly Armor', {
          energyCards: [energy('Grass'), energy('Grass'), energy('Fire')],
        }),
      ),
    );
    expect(hit.players.player.active!.damageCounters).toBe(6);
    hit = attackBot(
      defend(
        mon('Orthworm ex', 'Pummeling Payback', {
          energyCards: [energy('Metal'), energy('Metal'), energy('Metal')],
        }),
      ),
    );
    expect(hit.players.player.active!.damageCounters).toBe(6);
  });

  it('Infinite Shadow and Diver’s Catch: what a Knock Out puts into the hand', () => {
    const gengar = mon('Gengar', 'Infinite Shadow', { energyCards: [energy('Darkness')] });
    const hit = attackBot(defend(gengar));
    expect(hit.players.bot.hand).toContain(gengar.card.id);
    expect(hit.players.bot.discard).not.toContain(gengar.card.id);
    expect(hit.players.bot.discard).toContain(energy('Darkness')); // attached cards are discarded

    const huntail = mon('Huntail', "Diver's Catch", {
      energyCards: [energy('Water'), energy('Fire'), energy('Water')],
    });
    const after = attackBot(defend(huntail));
    expect(after.players.bot.hand.filter((id) => id === energy('Water'))).toHaveLength(2);
    expect(after.players.bot.discard).toContain(energy('Fire'));
    expect(after.players.bot.discard).toContain(huntail.card.id);
  });

  it('Gnawing Curse and Auto Heal: reactions to Energy attached from the hand', () => {
    // The player attaches from their hand while the opponent has a Gengar ex.
    let state = game(makeMon(plain), { hand: [energy('Fire')] });
    state = withActive(state, 'bot', mon('Gengar ex', 'Gnawing Curse'));
    const cursed = act(state, {
      type: 'AttachEnergy',
      player: 'player',
      cardId: energy('Fire'),
      target: 'active',
    });
    expect(cursed.players.player.active!.damageCounters).toBe(2);

    // Magearna in the Active Spot heals 90 from the Pokémon that gets it.
    state = game(mon('Magearna', 'Auto Heal'), { hand: [energy('Fire'), energy('Fire')] });
    state.players.player.active!.damageCounters = 5;
    state.players.player.bench[0].damageCounters = 12;
    const healed = act(state, {
      type: 'AttachEnergy',
      player: 'player',
      cardId: energy('Fire'),
      target: 'active',
    });
    expect(healed.players.player.active!.damageCounters).toBe(0);
    // On the Bench it does nothing.
    const benched = game(mon('Magearna', 'Auto Heal'), { onBench: true, hand: [energy('Fire')] });
    benched.players.player.bench[0].damageCounters = 5;
    expect(
      act(benched, { type: 'AttachEnergy', player: 'player', cardId: energy('Fire'), target: 0 })
        .players.player.bench[0].damageCounters,
    ).toBe(5);
  });

  it('Mentally Calm: the opponent’s Pokémon and their cards stay out of the hand', () => {
    let state = game(mon('Dustox', 'Boisterous Wind'));
    state.players.bot.active!.energyCards = [energy('Fire')];
    expect(reason(state, 'Boisterous Wind')).toBeNull();
    state = withBench(state, 'player', [mon('Milotic', 'Mentally Calm')]);
    expect(reason(state, 'Boisterous Wind')).toMatch(/hand/);
  });
});
