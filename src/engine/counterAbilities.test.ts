import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { abilityUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

/** Batch U: Abilities that place damage counters, heal and switch. */

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 999 }],
};
const withAbility = (name: string, ability: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).some((a) => a.name === ability))!;
const energy = (type: EnergyType) => basicEnergyOf(type)!.id;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(withAbility(name, ability), { turnPlayed: 1, ...extra });

/** The player's turn 4: `holder` Active (or Benched), a plain Pokémon in the other spot; the bot has two plain ones. */
function game(
  holder: PokemonInPlay,
  { onBench = false, hand = [] }: { onBench?: boolean; hand?: string[] } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', onBench ? makeMon(plain) : holder);
  state = withBench(state, 'player', [onBench ? holder : makeMon(plain)]);
  state = withActive(state, 'bot', makeMon(plain));
  state = withBench(state, 'bot', [makeMon(plain), makeMon(plain)]);
  state.players.player.hand = hand;
  return state;
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const holderOf = (state: GameState, ability: string) => {
  const side = state.players.player;
  const holder = [side.active!, ...side.bench].find((p) =>
    (p.card.abilities ?? []).some((a) => a.name === ability),
  )!;
  return {
    holder,
    slot: (side.active === holder ? 'active' : side.bench.indexOf(holder)) as 'active' | number,
  };
};
const reason = (state: GameState, ability: string) => {
  const { holder, slot } = holderOf(state, ability);
  return abilityUnavailableReason(
    state,
    'player',
    slot,
    holder.card.abilities!.findIndex((a) => a.name === ability),
  );
};
const use = (state: GameState, ability: string) => {
  const { holder, slot } = holderOf(state, ability);
  return act(state, {
    type: 'UseAbility',
    player: 'player',
    target: slot,
    abilityIndex: holder.card.abilities!.findIndex((a) => a.name === ability),
  });
};
function settle(state: GameState, who: PlayerId = 'player'): GameState {
  let next = state;
  for (
    let i = 0;
    i < 12 &&
    (next.pendingSearch || next.pendingChoice || next.pendingConfirm || next.pendingAttach);
    i++
  ) {
    next = applyAction(next, chooseAction(next, next.pendingChoice?.player ?? who));
  }
  return next;
}
const yes = (state: GameState) =>
  act(state, { type: 'ResolveConfirm', player: 'player', yes: true });
const counters = (state: GameState, who: PlayerId = 'bot') =>
  [state.players[who].active!, ...state.players[who].bench].map((p) => p.damageCounters);
const evolve = (_base: string, evolution: string, ability: string, damage = 0) => {
  const card = withAbility(evolution, ability);
  const base = card.evolvesFrom!;
  const state = game(makeMon(cardNamed(base), { turnPlayed: 1, damageCounters: damage }), {
    hand: [card.id],
  });
  return act(state, { type: 'Evolve', player: 'player', cardId: card.id, target: 'active' });
};

describe('Activated Abilities: counters, heals, switches', () => {
  it('Cursed Blast, Mortal Shuriken: counters on the opponent’s Pokémon', () => {
    // Dusclops puts 5 counters and is Knocked Out (the opponent takes its Prize card); Dusknoir 13.
    for (const [name, count] of [
      ['Dusclops', 5],
      ['Dusknoir', 13],
    ] as const) {
      const state = game(mon(name, 'Cursed Blast'), { onBench: true });
      const prizes = state.players.bot.prizes.length;
      const done = settle(use(state, 'Cursed Blast'));
      expect(counters(done).reduce((a, b) => a + b, 0)).toBe(count);
      expect(done.players.player.bench.some((p) => p.card.name === name)).toBe(false);
      expect(done.players.bot.prizes.length).toBe(prizes - 1);
    }
    // Mortal Shuriken: Active only, discards a Basic [W] Energy from the hand, 6 counters.
    let state = game(mon('Mega Greninja ex', 'Mortal Shuriken'), { hand: [energy('Fire')] });
    expect(reason(state, 'Mortal Shuriken')).toMatch(/Basic \[W\]/);
    state.players.player.hand = [energy('Water')];
    const done = settle(use(state, 'Mortal Shuriken'));
    expect(counters(done).reduce((a, b) => a + b, 0)).toBe(6);
    expect(done.players.player.hand).toEqual([]);
    state = game(mon('Mega Greninja ex', 'Mortal Shuriken'), {
      onBench: true,
      hand: [energy('Water')],
    });
    expect(reason(state, 'Mortal Shuriken')).toMatch(/Active/);
  });

  it('Lovely Fragrance, Share Happiness, Excited Heal, Evidence Gathering', () => {
    let state = game(mon("Erika's Vileplume ex", 'Lovely Fragrance'));
    expect(reason(state, 'Lovely Fragrance')).toMatch(/damaged/);
    state.players.player.active!.damageCounters = 5;
    state.players.player.bench[0].damageCounters = 1;
    expect(counters(use(state, 'Lovely Fragrance'), 'player')).toEqual([2, 0]);

    state = game(mon('Nidorina', 'Share Happiness'));
    state.players.player.bench[0].damageCounters = 5;
    expect(counters(settle(use(state, 'Share Happiness')), 'player')).toEqual([0, 2]);

    // Ludicolo needs a [G] Mega Evolution Pokémon ex in play.
    const mega = CARD_LIST.find(
      (c) =>
        c.supertype === 'Pokemon' &&
        c.type === 'Grass' &&
        c.tags?.includes('Mega') &&
        c.tags?.includes('ex'),
    )!;
    state = game(mon('Ludicolo', 'Excited Heal'));
    state.players.player.bench[0].damageCounters = 8;
    expect(reason(state, 'Excited Heal')).toMatch(/Mega/);
    state.players.player.bench = [makeMon(mega, { damageCounters: 8 })];
    expect(counters(settle(use(state, 'Excited Heal')), 'player')).toEqual([0, 2]);

    // Gumshoos: a card from the hand and the top card of the deck trade places.
    state = game(mon('Gumshoos', 'Evidence Gathering'), { hand: [cardNamed('Solrock').id] });
    state.players.player.deck = [energy('Fire'), ...state.players.player.deck];
    const done = settle(use(state, 'Evidence Gathering'));
    expect(done.players.player.hand).toEqual([energy('Fire')]);
    expect(done.players.player.deck[0]).toBe(cardNamed('Solrock').id);
  });

  it('Sky Transport and Torrential Whirlpool switch Pokémon', () => {
    let state = game(mon('Mega Dragonite ex', 'Sky Transport'));
    const swapped = settle(use(state, 'Sky Transport'));
    expect(swapped.players.player.active!.card.name).not.toBe('Mega Dragonite ex');
    expect(swapped.players.player.bench[0].card.name).toBe('Mega Dragonite ex');

    state = game(mon('Samurott', 'Torrential Whirlpool'));
    const before = state.players.bot.active!;
    const done = settle(use(state, 'Torrential Whirlpool'));
    expect(done.players.player.bench[0].card.name).toBe('Samurott');
    expect(done.players.bot.active).not.toBe(before);
    expect(done.players.bot.bench.some((p) => p.instanceId === before.instanceId)).toBe(true);
  });
});

describe('Abilities when a Pokémon evolves', () => {
  it('Defiant Horn, Biting Spree, Sneaky Bite, Wafting Heal', () => {
    const horn = settle(yes(evolve("Hop's Wooloo", "Hop's Dubwool", 'Defiant Horn')));
    expect(horn.players.bot.active!.instanceId).not.toBe(
      evolve("Hop's Wooloo", "Hop's Dubwool", 'Defiant Horn').players.bot.active!.instanceId,
    );

    const spree = settle(yes(evolve('Zubat', "Team Rocket's Crobat ex", 'Biting Spree')));
    expect(counters(spree).filter((n) => n === 2)).toHaveLength(2);
    const bite = settle(yes(evolve('Zubat', "Team Rocket's Golbat", 'Sneaky Bite')));
    expect(counters(bite).reduce((a, b) => a + b, 0)).toBe(2);

    // Whimsicott: only offered for a damaged [G] Active Pokémon; heals it and discards its Energy.
    expect(evolve('Cottonee', 'Whimsicott', 'Wafting Heal').pendingConfirm).toBeFalsy();
    let state = game(
      makeMon(cardNamed('Cottonee'), {
        turnPlayed: 1,
        damageCounters: 4,
        energyCards: [energy('Grass')],
      }),
      {
        hand: [withAbility('Whimsicott', 'Wafting Heal').id],
      },
    );
    state = act(state, {
      type: 'Evolve',
      player: 'player',
      cardId: state.players.player.hand[0],
      target: 'active',
    });
    const done = yes(state);
    expect(done.players.player.active!.damageCounters).toBe(0);
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.players.player.discard).toContain(energy('Grass'));
  });
});

describe('Passive Abilities in Batch U', () => {
  /** The player attacks (999 damage) the bot's Active Pokémon, which is `holder`. */
  const attackBot = (holder: PokemonInPlay, tweak?: (state: GameState) => void) => {
    const state = game(makeMon(plain));
    state.players.bot.active = holder;
    tweak?.(state);
    return act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
  };

  it('Counterattack Quills, Automated Combat, Counterattacking Crest, Exploding Needles, Spiteful Swirl', () => {
    const quills = attackBot(mon("Hop's Pincurchin ex", 'Counterattack Quills'));
    expect(quills.players.player.active!.damageCounters).toBe(3);
    expect(
      attackBot(mon('Iron Jugulis', 'Automated Combat')).players.player.active!.damageCounters,
    ).toBe(3);
    expect(
      attackBot(mon('Mega Scrafty ex', 'Counterattacking Crest')).players.player.active!
        .damageCounters,
    ).toBe(5);
    expect(
      attackBot(mon('Maractus', 'Exploding Needles')).players.player.active!.damageCounters,
    ).toBe(6);
    // Spiritomb on the Bench reacts when the Active [D] Pokémon is damaged: 1 counter for each Spiritomb.
    const swirl = attackBot(makeMon({ ...plain, type: 'Darkness' }), (state) => {
      state.players.bot.bench = [
        mon('Spiritomb', 'Spiteful Swirl'),
        mon('Spiritomb', 'Spiteful Swirl'),
      ];
    });
    expect(swirl.players.player.active!.damageCounters).toBe(2);
    const colorless = attackBot(makeMon(plain), (state) => {
      state.players.bot.bench = [mon('Spiritomb', 'Spiteful Swirl')];
    });
    expect(colorless.players.player.active!.damageCounters).toBe(0);
  });

  it('Pokémon Checkup: Freezing Shroud, Magma Surge, Toxic Subjugation, Sand Stream', () => {
    // Froslass: 1 counter on each Pokémon that has an Ability, except any Froslass.
    const shroud = game(mon('Froslass', 'Freezing Shroud'));
    shroud.players.bot.bench = [mon('Shuckle', 'Fermented Juice'), makeMon(plain)];
    const after = nextTurn(shroud);
    expect(after.players.bot.bench.map((p) => p.damageCounters)).toEqual([1, 0]);
    expect(after.players.player.active!.damageCounters).toBe(0); // Froslass itself

    // Magmortar: 3 more counters on a Burned opposing Pokémon (and Burn's own 2).
    const magma = game(mon('Magmortar', 'Magma Surge'));
    magma.players.bot.active!.status = ['Burned'];
    expect(nextTurn(magma).players.bot.active!.damageCounters).toBe(5);
    // Pecharunt (Active): 5 more on a Poisoned one.
    const toxic = game(mon('Pecharunt', 'Toxic Subjugation'));
    toxic.players.bot.active!.status = ['Poisoned'];
    expect(nextTurn(toxic).players.bot.active!.damageCounters).toBe(6);
    // Team Rocket's Tyranitar (Active): 2 on each opposing Basic Pokémon.
    const sand = game(mon("Team Rocket's Tyranitar", 'Sand Stream'));
    expect(counters(nextTurn(sand))).toEqual([2, 2, 2]);
  });

  it('a Knock Out in Pokémon Checkup is between turns: no Flip the Script, Active or Benched', () => {
    const fezandipiti = () => mon('Fezandipiti ex', 'Flip the Script');
    const last = () => {
      const shuckle = mon('Shuckle', 'Fermented Juice');
      return { ...shuckle, damageCounters: shuckle.card.hp! / 10 - 1 };
    };
    const script = (state: GameState) => abilityUnavailableReason(state, 'bot', 'active', 0);
    // The player's turn ends, and Freezing Shroud Knocks Out one of the bot's: Active first, then on the Bench.
    for (const active of [true, false]) {
      let state = game(mon('Froslass', 'Freezing Shroud'));
      state.players.bot.active = active ? last() : fezandipiti();
      state.players.bot.bench = active ? [fezandipiti(), makeMon(plain)] : [last(), makeMon(plain)];
      const hand = state.players.bot.hand.length;
      state = act(state, { type: 'EndTurn', player: 'player' });
      if (active) {
        expect(state.phase).toBe('promotion');
        expect(state.players.bot.hand).toHaveLength(hand); // the bot's turn hasn't begun
        state = act(state, { type: 'Promote', player: 'bot', benchIndex: 0 });
      }
      expect(state.turn).toBe('bot');
      expect(state.players.player.prizes).toHaveLength(5);
      expect(state.players.bot.active!.card.name).toBe('Fezandipiti ex');
      expect(script(state)).toMatch(/None of your Pokémon were Knocked Out/);
      expect(state.knockedOutTurn.bot).toBeNull();
      expect(state.knockedOutNames!.at(-1)).toEqual({
        player: 'bot',
        name: 'Shuckle',
        type: 'Grass',
      });
      // Prize cards are taken before the next player draws.
      expect(state.log.indexOf('Shuckle was knocked out!')).toBeLessThan(
        state.log.lastIndexOf("bot's turn."),
      );
    }
    // The other way round: the player's own Benched Pokémon falls as their turn ends, two turns before their next.
    let own = game(mon('Froslass', 'Freezing Shroud'));
    own.players.player.bench = [last(), fezandipiti()];
    own = nextTurn(nextTurn(own));
    expect(own.turn).toBe('player');
    expect(own.players.player.bench).toHaveLength(1);
    expect(abilityUnavailableReason(own, 'player', 0, 0)).toMatch(/None of your Pokémon were/);
  });

  it('Life-Locked, Watchful Eye, Darkest Impulse', () => {
    // Yveltal: the opponent's Active Pokémon can't be healed.
    let state = game(mon('Nidorina', 'Share Happiness'));
    state.players.player.active!.damageCounters = 5;
    state.players.bot.bench = [mon('Yveltal', 'Life-Locked')];
    expect(settle(use(state, 'Share Happiness')).players.player.active!.damageCounters).toBe(5);
    state.players.bot.bench = [makeMon(plain)];
    expect(settle(use(state, 'Share Happiness')).players.player.active!.damageCounters).toBe(2);

    // Patrat: Adrena-Brain can't be used.
    state = game(mon('Munkidori', 'Adrena-Brain', { energyCards: [energy('Darkness')] }));
    state.players.player.bench[0].damageCounters = 3;
    expect(reason(state, 'Adrena-Brain')).toBeNull();
    state.players.bot.bench = [mon('Patrat', 'Watchful Eye')];
    expect(reason(state, 'Adrena-Brain')).toMatch(/Watchful Eye/);

    // Team Rocket's Ampharos: 4 counters on a Pokémon the opponent evolves from their hand (once, however many).
    const evolved = (ampharos: number) => {
      const base = CARD_LIST.find(
        (c) => c.evolvesFrom && c.supertype === 'Pokemon' && !c.abilities?.length,
      )!;
      const pre = CARD_LIST.find((c) => c.name === base.evolvesFrom && c.supertype === 'Pokemon')!;
      let game2 = game(makeMon(plain));
      game2 = nextTurn(game2); // the bot's turn
      game2.players.bot.active = makeMon(pre, { turnPlayed: 1 });
      game2.players.bot.hand = [base.id];
      game2.players.player.bench = Array.from({ length: ampharos }, () =>
        mon("Team Rocket's Ampharos", 'Darkest Impulse'),
      );
      return applyAction(game2, {
        type: 'Evolve',
        player: 'bot',
        cardId: base.id,
        target: 'active',
      }).players.bot.active!.damageCounters;
    };
    expect(evolved(0)).toBe(0);
    expect(evolved(2)).toBe(4);
  });
});
