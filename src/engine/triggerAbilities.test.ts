import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { chooseAction } from '../ai/bot';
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
  withHand,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  retreat: 0,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 999 }],
};
const fire = basicEnergyOf('Fire')!.id;
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
/** The printing of a card that has its Ability (names are shared by printings, some without). */
const withAbility = (name: string): CardDef =>
  CARD_LIST.find((c) => c.name === name && (c.abilities ?? []).length > 0) ?? cardNamed(name);
const mon = (name: string, extra: Partial<PokemonInPlay> = {}) => makeMon(withAbility(name), extra);

/** The player's turn 4: `attacker` (tags make it an ex ...) hits `victim` for 999; `bench` is the bot's Bench. */
function attackState(
  victim: PokemonInPlay,
  {
    tags,
    bench = [],
    own = [],
    flip,
  }: {
    tags?: string[];
    bench?: PokemonInPlay[];
    own?: PokemonInPlay[];
    flip?: 'heads' | 'tails';
  } = {},
  attackerCard: CardDef = plain,
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', makeMon({ ...attackerCard, ...(tags ? { tags } : {}) }));
  state = withBench(state, 'player', [makeMon(plain), ...own]);
  state = withActive(state, 'bot', victim);
  state = withBench(state, 'bot', [makeMon(plain), ...bench]);
  if (flip) state.rngState = rngFor(flip);
  return state;
}
const hit = (state: GameState) =>
  act(state, {
    type: 'Attack',
    player: 'player',
    attackIndex: state.players.player.active!.card.attacks!.findIndex((a) => a.name === 'Hit'),
  });
/** Prize cards the player took by the attack. */
const taken = (before: GameState, after: GameState) =>
  before.players.player.prizes.length - after.players.player.prizes.length;
const prizesTaken = (state: GameState) => taken(state, hit(state));

describe('Abilities when Knocked Out by an attack: Prize cards', () => {
  it('Fragile Husk: none for an ex, normal otherwise', () => {
    expect(prizesTaken(attackState(mon('Shedinja'), { tags: ['ex'] }))).toBe(0);
    expect(prizesTaken(attackState(mon('Shedinja')))).toBe(1);
  });

  it("Oh No You Don't needs a Pecharunt ex in play", () => {
    const pecharunt = mon('Pecharunt ex');
    expect(prizesTaken(attackState(mon('Munkidori ex'), { bench: [pecharunt] }))).toBe(1);
    expect(prizesTaken(attackState(mon('Munkidori ex')))).toBe(2);
  });

  it('Shadowy Concealment: 1 fewer for a [D] Pokémon hit by an ex, once however many Mega Gengar', () => {
    const victim = makeMon({ ...plain, type: 'Darkness', prizeValue: 3 });
    const gengar = mon('Mega Gengar ex');
    expect(prizesTaken(attackState(victim, { tags: ['ex'], bench: [gengar] }))).toBe(2);
    expect(
      prizesTaken(attackState(victim, { tags: ['ex'], bench: [gengar, mon('Mega Gengar ex')] })),
    ).toBe(2);
    expect(prizesTaken(attackState(victim, { bench: [gengar] }))).toBe(3);
    expect(
      prizesTaken(
        attackState(makeMon({ ...plain, prizeValue: 3 }), { tags: ['ex'], bench: [gengar] }),
      ),
    ).toBe(3);
  });

  it('Greedy Eater: 1 more for a Basic Pokémon, not an Evolution', () => {
    const hydreigon = { ...withAbility('Hydreigon ex'), attacks: plain.attacks };
    expect(prizesTaken(attackState(makeMon(plain), {}, hydreigon))).toBe(2);
    expect(prizesTaken(attackState(mon('Scolipede'), {}, hydreigon))).toBe(1);
  });

  it('Wonder Kiss: a coin flip for 1 more when the Active Pokémon is Knocked Out, once with two Togekiss', () => {
    const togekiss = [mon('Togekiss'), mon('Togekiss')];
    expect(prizesTaken(attackState(makeMon(plain), { own: togekiss, flip: 'heads' }))).toBe(2);
    expect(prizesTaken(attackState(makeMon(plain), { own: togekiss, flip: 'tails' }))).toBe(1);
    expect(prizesTaken(attackState(makeMon(plain)))).toBe(1);
  });

  it('Fainting Spell: heads Knocks the attacker Out too, and its owner takes the Prize cards', () => {
    const heads = hit(attackState(mon('Gengar ex'), { flip: 'heads' }));
    expect(heads.players.player.discard).toContain(plain.id);
    expect(heads.players.bot.prizes.length).toBe(5);
    const tails = hit(attackState(mon('Gengar ex'), { flip: 'tails' }));
    expect(tails.players.player.active?.card.id).toBe(plain.id);
    expect(tails.players.bot.prizes.length).toBe(6);
  });
});

describe('Knocked Out by damage counters an attack placed (Powerful Hand): not "by damage from an attack"', () => {
  const alakazam = CARD_LIST.find(
    (c) => c.name === 'Alakazam' && c.attacks?.some((attack) => attack.name === 'Powerful Hand'),
  )!;
  const psychic = basicEnergyOf('Psychic')!.id;
  /** Powerful Hand with 2 cards in hand (4 counters) on a Pokémon with 40 HP left. */
  const counters = (name: string, extra: Partial<PokemonInPlay> = {}, flip?: 'heads') => {
    const victim = mon(name, extra);
    victim.damageCounters = victim.card.hp! / 10 - 4;
    let state = attackState(victim, { flip }, alakazam);
    state.players.player.active!.energyCards = [psychic];
    state = withHand(state, 'player', [fire, fire]);
    const after = act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
    expect(after.players.bot.active?.instanceId).not.toBe(victim.instanceId);
    return { before: state, after };
  };

  it("Fainting Spell, Exploding Needles, Infinite Shadow and Final Chain don't work", () => {
    eachRow(['Gengar ex', 'Maractus', 'Gengar', 'Pecharunt'], (name) => {
      const { before, after } = counters(name, {}, 'heads');
      expect(after.players.player.active!.card.id).toBe(alakazam.id);
      expect(after.players.player.active!.damageCounters).toBe(0);
      expect(after.coinFlips ?? []).toEqual(before.coinFlips ?? []);
      expect(after.pendingSearch).toBeNull();
      expect(after.players.bot.discard).toContain(withAbility(name).id);
      expect(after.knockedOutNames!.at(-1)!.byAttack).toBeUndefined();
      // (It was still Knocked Out during this turn, for Flip the Script.)
      expect(after.knockedOutTurn.bot).toBe(before.turnNumber);
    });
  });

  it("Tenacious Body doesn't flip, and Amulet of Hope and Legacy Energy do nothing", () => {
    expect(counters('Mega Hawlucha ex', {}, 'heads').after.players.bot.active?.card.name).not.toBe(
      'Mega Hawlucha ex',
    );
    const { before, after } = counters('Shedinja', {
      tools: [cardNamed('Amulet of Hope').id],
      energyCards: [cardNamed('Legacy Energy').id],
    });
    expect(after.pendingSearch).toBeNull();
    expect(taken(before, after)).toBe(1);
  });
});

describe('Abilities that keep a Pokémon from being Knocked Out', () => {
  it('Resolute Heart: only at full HP', () => {
    const full = hit(attackState(mon('Pikachu ex')));
    expect(full.players.bot.active!.card.name).toBe('Pikachu ex');
    expect(full.players.bot.active!.damageCounters).toBe(19);
    const hurt = hit(attackState(mon('Pikachu ex', { damageCounters: 1 })));
    expect(hurt.players.bot.active?.card.name).not.toBe('Pikachu ex');
  });

  it('Tenacious Body: a coin flip, heads leaves 10 HP', () => {
    const saved = hit(attackState(mon('Mega Hawlucha ex'), { flip: 'heads' }));
    expect(saved.players.bot.active!.card.name).toBe('Mega Hawlucha ex');
    expect(saved.players.bot.active!.damageCounters).toBe(24);
    const gone = hit(attackState(mon('Mega Hawlucha ex'), { flip: 'tails' }));
    expect(gone.players.bot.active?.card.name).not.toBe('Mega Hawlucha ex');
  });
});

describe('Abilities when the Active Pokémon is damaged', () => {
  it('Incandescent Body burns and Poison Point poisons the attacker, even when Knocked Out', () =>
    eachRow(
      [
        ['Heatran', 'Burned'],
        ['Scolipede', 'Poisoned'],
      ],
      (name, status) => {
        // Tails: a Burned Pokémon doesn't recover at the Checkup.
        const state = attackState(mon(name), { flip: 'tails' });
        state.players.player.active!.card = {
          ...plain,
          attacks: [{ name: 'Hit', cost: [], damage: 30 }],
        };
        const alive = hit(state);
        expect(alive.players.player.active!.status).toEqual([status]);
        const dead = hit(attackState(mon(name), { flip: 'tails' }));
        expect(dead.players.player.active!.status).toEqual([status]);
      },
    ));
});

describe('Abilities when played or evolved', () => {
  const answerYes = (state: GameState) =>
    act(state, { type: 'ResolveConfirm', player: 'player', yes: true });

  it('Sudden Shearing discards the top card of their deck', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    const durant = withAbility('Durant ex');
    state = withHand(state, 'player', [durant.id]);
    const top = state.players.bot.deck[0];
    const asked = act(state, { type: 'PlayBasicToBench', player: 'player', cardId: durant.id });
    expect(asked.pendingConfirm).toMatchObject({ source: 'Sudden Shearing' });
    const done = answerYes(asked);
    expect(done.players.bot.discard).toContain(top);
    expect(done.players.bot.deck).toHaveLength(state.players.bot.deck.length - 1);
  });

  function evolveState(evolution: string, base: string): { state: GameState; id: string } {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    const id = withAbility(evolution).id;
    state = withActive(state, 'player', makeMon(cardNamed(base), { turnPlayed: 1 }));
    state = withHand(state, 'player', [id]);
    state = withActive(state, 'bot', makeMon(plain));
    return { state, id };
  }
  const evolve = (state: GameState, cardId: string) =>
    act(state, { type: 'Evolve', player: 'player', cardId, target: 'active' });

  it('Inviting Wink puts any number of their Basic Pokémon onto their Bench', () => {
    const { state, id } = evolveState("Lillie's Ribombee", "Lillie's Cutiefly");
    const basic = cardNamed('Solrock').id;
    const other = cardNamed('Lunatone').id;
    state.players.bot.hand = [basic, other, fire];
    const before = state.players.bot.bench.length;
    const asked = answerYes(evolve(state, id));
    expect(asked.pendingChoice).toMatchObject({ min: 0, max: 5 - before });
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const done = act(asked, { type: 'ResolveChoice', player: 'player', picks: [0, 1] });
    expect(done.players.bot.bench.length).toBe(before + 2);
    expect(done.players.bot.hand).toEqual([fire]);
    // The bot answers legally, taking none, some or all.
    const bot = applyAction(asked, chooseAction(asked, 'player'));
    expect(bot.pendingChoice).toBeFalsy();
  });

  it('Haphazard Hammer: heads discards an Energy from their Active Pokémon', () => {
    const { state, id } = evolveState('Tinkatuff', 'Tinkatink');
    state.players.bot.active!.energyCards = [fire, fire];
    state.rngState = rngFor('heads');
    const asked = answerYes(evolve(state, id));
    expect(asked.pendingChoice).toBeTruthy();
    const done = applyAction(asked, chooseAction(asked, 'player'));
    expect(done.players.bot.active!.energyCards).toHaveLength(1);
    const tails = { ...state, rngState: rngFor('tails') };
    expect(answerYes(evolve(tails, id)).players.bot.active!.energyCards).toHaveLength(2);
  });
});
