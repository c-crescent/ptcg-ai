import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { abilityUnavailableReason } from './abilities';
import { attackUnavailableReason, retreatUnavailableReason } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  apply,
  basicEnergyOf,
  cardNamed,
  damagingAttack,
  energyFor,
  isBasicPokemon,
  mainState,
  makeMon,
  nextTurn,
  withActive,
  withBench,
  withHand,
} from './testUtils';
import type { CardDef, GameState } from './types';

/** The printing of a card that has the Ability being tested (names can have several printings). */
const byName = (name: string): CardDef =>
  CARD_LIST.find((card) => card.name === name && (card.abilities?.length ?? 0) > 0) ??
  CARD_LIST.find((card) => card.name === name)!;
const kangaskhan = byName('Mega Kangaskhan ex');
const fezandipiti = byName('Fezandipiti ex');
const lunatone = byName('Lunatone');
const solrock = byName('Solrock');
const fighting = basicEnergyOf('Fighting')!;
const shaymin = byName('Shaymin'); // passive Ability
const drilbur = byName('Drilbur'); // "when played" Ability
const metang = byName('Mandibuzz'); // activated Ability (Look for Prey) that is not implemented yet

/** The player's turn 3, with `mons` in play (the first is Active) and a known hand and deck. */
function turn3(...mons: CardDef[]): GameState {
  let state = advanceTo(mainState('player'), 3);
  expect(state.turn).toBe('player');
  state = withActive(state, 'player', makeMon(mons[0]));
  state = withBench(
    state,
    'player',
    mons.slice(1).map((card) => makeMon(card)),
  );
  return withHand(state, 'player', []);
}
const reason = (state: GameState, target: 'active' | number, index = 0) =>
  abilityUnavailableReason(state, 'player', target, index);
const use = (state: GameState, target: 'active' | number, index = 0) =>
  apply(state, { type: 'UseAbility', player: 'player', target, abilityIndex: index });

describe('Ability: Run Errand (Mega Kangaskhan ex)', () => {
  it('draws 2 cards once per turn, only from the Active Spot', () => {
    let state = turn3(kangaskhan);
    expect(reason(state, 'active')).toBeNull();
    const deck = state.players.player.deck.length;
    state = use(state, 'active');
    expect(state.players.player.hand).toHaveLength(2);
    expect(state.players.player.deck).toHaveLength(deck - 2);
    expect(reason(state, 'active')).toBe('Already used this turn');
    expect(use(state, 'active')).toBe(state);
    // It does not end the turn, and it is available again next turn.
    expect(state.turn).toBe('player');
    state = advanceTo(state, 5);
    expect(reason(state, 'active')).toBeNull();
  });

  it('cannot be used from the Bench', () => {
    const state = turn3(solrock, kangaskhan);
    expect(reason(state, 0)).toBe('Only while this Pokémon is in the Active Spot');
    expect(use(state, 0)).toBe(state);
  });
});

describe('Ability: Flip the Script (Fezandipiti ex)', () => {
  it("needs one of your Pokemon to have been Knocked Out during your opponent's last turn", () => {
    let state = turn3(fezandipiti);
    expect(reason(state, 'active')).toBe(
      "None of your Pokémon were Knocked Out during your opponent's last turn",
    );
    // Recorded as turn 2, the opponent's last turn.
    state = structuredClone(state);
    state.knockedOutTurn.player = state.turnNumber - 1;
    expect(reason(state, 'active')).toBeNull();
    state = use(state, 'active');
    expect(state.players.player.hand).toHaveLength(3);
    expect(reason(state, 'active')).toBe('Already used this turn');
  });

  it('records when a Pokemon of yours is Knocked Out, and expires a turn later', () => {
    // The bot Knocks Out the player's Active during turn 2 (the bot's turn); the player has a bench.
    let state = advanceTo(mainState('player'), 4);
    expect(state.turn).toBe('bot');
    const attacker = CARD_LIST.find(
      (card) =>
        isBasicPokemon(card) &&
        (card.hp ?? 0) >= 100 &&
        (card.attacks ?? []).some((a) => a.damage > 0),
    )!;
    const index = damagingAttack(attacker);
    state = withActive(
      state,
      'bot',
      makeMon(attacker, { energyCards: energyFor(attacker.attacks![index].cost) }),
    );
    state = withActive(state, 'player', makeMon(fezandipiti, { damageCounters: 999 }));
    state = withBench(state, 'player', [makeMon(fezandipiti)]);
    state = apply(state, { type: 'Attack', player: 'bot', attackIndex: index });
    expect(state.phase).toBe('promotion');
    state = apply(state, { type: 'Promote', player: 'player', benchIndex: 0 });
    expect(state.turn).toBe('player');
    expect(reason(state, 'active')).toBeNull(); // Knocked Out during the opponent's last turn
    // Two turns later it no longer counts.
    state = advanceTo(state, state.turnNumber + 2);
    expect(reason(state, 'active')).not.toBeNull();
  });
});

describe('Ability: Lunar Cycle (Lunatone)', () => {
  it('needs Solrock in play and a Basic Fighting Energy in hand, then discards it and draws 3', () => {
    let state = turn3(lunatone);
    expect(reason(state, 'active')).toBe('Needs Solrock in play');

    state = turn3(lunatone, solrock);
    expect(reason(state, 'active')).toBe('Needs a Basic Fighting Energy in your hand');

    state = withHand(state, 'player', [fighting.id, fighting.id]);
    expect(reason(state, 'active')).toBeNull();
    state = use(state, 'active');
    expect(state.players.player.hand).toHaveLength(1 + 3);
    expect(state.players.player.discard).toContain(fighting.id);
  });

  it('can\'t be used twice in a turn, even by two Lunatone ("can\'t use more than 1 Lunar Cycle")', () => {
    let state = turn3(lunatone, solrock, lunatone);
    state = withHand(state, 'player', [fighting.id, fighting.id, fighting.id]);
    state = use(state, 'active');
    expect(reason(state, 1)).toBe('Already used this turn');
  });
});

describe('abilities that cannot be used', () => {
  it('explains why: passive, triggered when played, or not implemented yet', () => {
    expect(reason(turn3(shaymin), 'active')).toBe('Passive: always in effect');
    expect(reason(turn3(drilbur), 'active')).toBe('Triggers when this Pokémon is played');
    expect(reason(turn3(metang), 'active')).toBe('Not implemented yet');
  });

  it('is only possible on your own turn', () => {
    const state = turn3(kangaskhan);
    expect(abilityUnavailableReason(state, 'bot', 'active', 0)).not.toBeNull();
    const botTurn = nextTurn(state);
    expect(abilityUnavailableReason(botTurn, 'player', 'active', 0)).toBe('Not your turn');
  });

  it('returns a reason for a missing Pokemon or Ability', () => {
    const state = turn3(kangaskhan);
    expect(reason(state, 3)).toBe('No such Ability');
    expect(reason(state, 'active', 4)).toBe('No such Ability');
  });
});

describe('attack and retreat availability reasons', () => {
  const attacker = CARD_LIST.find(
    (card) =>
      isBasicPokemon(card) && (card.attacks ?? []).some((a) => a.damage > 0 && a.cost.length > 0),
  )!;
  const index = damagingAttack(attacker);
  const charged = (state: GameState) =>
    withActive(
      state,
      'player',
      makeMon(attacker, { energyCards: energyFor(attacker.attacks![index].cost) }),
    );

  it('attack: usable when everything allows it', () => {
    expect(attackUnavailableReason(charged(turn3(attacker)), 'player', index)).toBeNull();
  });

  it('attack: says why not', () => {
    const base = turn3(attacker);
    expect(attackUnavailableReason(base, 'player', index)).toBe('Not enough Energy');
    expect(attackUnavailableReason(base, 'player', 9)).toBe('No such attack');
    expect(attackUnavailableReason(nextTurn(charged(base)), 'player', index)).toBe('Not your turn');
    const first = withActive(mainState('player'), 'player', makeMon(attacker));
    expect(attackUnavailableReason(first, 'player', index)).toBe(
      "The first player can't attack on their first turn",
    );
    const asleep = withActive(base, 'player', makeMon(attacker, { status: ['Asleep'] }));
    expect(attackUnavailableReason(asleep, 'player', index)).toBe("Asleep Pokémon can't attack");
    const paralyzed = withActive(base, 'player', makeMon(attacker, { status: ['Paralyzed'] }));
    expect(attackUnavailableReason(paralyzed, 'player', index)).toBe(
      "Paralyzed Pokémon can't attack",
    );
  });

  it('retreat: says why not, and matches what the engine accepts', () => {
    let state = withBench(turn3(attacker), 'player', [makeMon(solrock)]);
    const cost = attacker.retreat ?? 0;
    const retreatable = (s: GameState) => retreatUnavailableReason(s, 'player', 0) === null;
    if (cost > 0) {
      expect(retreatUnavailableReason(state, 'player', 0)).toBe(`Needs ${cost} Energy to retreat`);
      expect(apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 })).toBe(state);
    }
    state = withActive(
      state,
      'player',
      makeMon(attacker, { energyCards: energyFor(Array(cost).fill('Colorless')) }),
    );
    expect(retreatable(state)).toBe(true);
    expect(apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 })).not.toBe(state);
    expect(retreatUnavailableReason(state, 'player', 4)).toBe('Nothing to switch with');
    const asleep = withActive(
      state,
      'player',
      makeMon(attacker, {
        status: ['Asleep'],
        energyCards: energyFor(Array(cost).fill('Colorless')),
      }),
    );
    expect(retreatUnavailableReason(asleep, 'player', 0)).toBe("Asleep Pokémon can't retreat");
  });
});

describe('the bot uses available Abilities', () => {
  it('uses Run Errand before doing anything else on its turn', () => {
    let state = advanceTo(mainState('player'), 4);
    state = withActive(state, 'player', makeMon(kangaskhan));
    expect(state.turn).toBe('bot');
    state = withActive(state, 'bot', makeMon(kangaskhan));
    state = withHand(state, 'bot', []);
    expect(chooseAction(state, 'bot')).toEqual({
      type: 'UseAbility',
      player: 'bot',
      target: 'active',
      abilityIndex: 0,
    });
  });
});

const grass = basicEnergyOf('Grass')!.id;
const answer = (state: GameState, ...picks: number[]) =>
  apply(state, { type: 'ResolveChoice', player: 'player', picks });

describe('Ability: Fan Call (Fan Rotom)', () => {
  const rotom = byName('Fan Rotom');

  it('searches for small Colorless Pokémon, only on the first turn and once between them', () => {
    let state = advanceTo(mainState('bot'), 2);
    state = withActive(state, 'player', makeMon(rotom));
    state = withBench(state, 'player', [makeMon(rotom)]);
    const done = use(state, 'active');
    expect(done.pendingSearch).toMatchObject({
      max: 3,
      filter: { supertype: 'Pokemon', type: 'Colorless', maxHp: 100 },
    });
    const answered = apply(done, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(reason(answered, 0)).toBe('Already used this turn');
    expect(reason(turn3(rotom), 'active')).toBe('Only during your first turn');
  });
});

describe('Abilities that attach Grass Energy from the hand', () => {
  it('Teal Dance: to itself, then draws a card', () => {
    const ogerpon = byName('Teal Mask Ogerpon ex');
    expect(reason(turn3(ogerpon), 'active')).toBe('Needs a Basic Grass Energy in your hand');
    const done = use(withHand(turn3(ogerpon), 'player', [grass]), 'active');
    expect(done.players.player.active!.energyCards).toEqual([grass]);
    expect(done.players.player.hand).toHaveLength(1);
    expect(reason(done, 'active')).toBe('Already used this turn');
  });

  it('Ripening Charge: to a chosen Pokémon, healing 30 from it', () => {
    let state = withHand(turn3(byName('Hydrapple ex'), solrock), 'player', [grass]);
    state.players.player.bench[0].damageCounters = 5;
    state = use(state, 'active');
    const done = answer(state, 1);
    expect(done.players.player.bench[0].energyCards).toEqual([grass]);
    expect(done.players.player.bench[0].damageCounters).toBe(2);
    expect(done.players.player.hand).toHaveLength(0);
  });
});

describe("Ability: Trade (N's Zoroark ex)", () => {
  it('discards a chosen card and draws 2', () => {
    const zoroark = byName("N's Zoroark ex");
    expect(reason(turn3(zoroark), 'active')).toBe('Needs a card in your hand to discard');
    const state = use(withHand(turn3(zoroark), 'player', [grass, fighting.id]), 'active');
    const done = answer(state, 1);
    expect(done.players.player.discard).toContain(fighting.id);
    expect(done.players.player.hand).toHaveLength(3);
  });
});

describe('Ability: Subjugating Chains (Pecharunt ex)', () => {
  const pecharunt = byName('Pecharunt ex');
  const dark = cardNamed('Munkidori'); // Psychic: not a target
  const zorua = cardNamed("N's Zorua");

  it('switches in a Benched Darkness Pokémon and Poisons it', () => {
    expect(reason(turn3(pecharunt, pecharunt, dark), 'active')).toBe(
      'No Benched [D] Pokémon to switch in',
    );
    const done = use(turn3(pecharunt, zorua), 'active');
    expect(done.players.player.active!.card.name).toBe("N's Zorua");
    expect(done.players.player.active!.status).toEqual(['Poisoned']);
    expect(reason(done, 0)).toBe('Already used this turn');
  });

  it('the bot leaves it alone', () => {
    const state = turn3(pecharunt, zorua);
    expect(chooseAction(state, 'player').type).not.toBe('UseAbility');
  });
});
