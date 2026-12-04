import { afterAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canAttack,
  canPayCost,
  canPlayTrainer,
  trainerUnavailableReason,
  createInitialState,
  trainerKind,
  type Action,
} from './actions';
import { chooseAction, runBotSetup, actingPlayer } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { advanceTo } from './testUtils';
import { TRAINER_EFFECTS } from './effects';
import { energyOn } from './passives';
import { isLegendaryStadium } from './legendary';
import type { CardDef, EnergyType, GameState, PlayerId } from './types';

const other = (id: PlayerId): PlayerId => (id === 'player' ? 'bot' : 'player');
const apply = (state: GameState, action: Action) => applyAction(state, action);

// These tests are about the turn rules, so they use cards that have no effect of their own.
const ofKind = (kind: ReturnType<typeof trainerKind>) =>
  CARD_LIST.filter(
    (card) =>
      card.supertype === 'Trainer' &&
      trainerKind(card) === kind &&
      !(card.name in TRAINER_EFFECTS) &&
      !isLegendaryStadium(card), // two-half Stadiums have their own tests
  );
// Nearly every real Supporter and Item has an effect by now, so these tests use plain stand-ins (registered here
// and removed again afterwards: test files share the card database).
const STAND_INS: CardDef[] = (['Supporter', 'Item'] as const).flatMap((kind) =>
  [1, 2, 3].map((n) => ({
    id: `TEST-${kind.toUpperCase()}-${n}`,
    name: `Test ${kind} ${n}`,
    supertype: 'Trainer' as const,
    subtypes: [kind],
    text: 'Nothing happens.',
  })),
);
for (const card of STAND_INS) {
  CARD_LIST.push(card);
  CARD_DB[card.id] = card;
}
afterAll(() => {
  for (const card of STAND_INS) {
    CARD_LIST.splice(CARD_LIST.indexOf(card), 1);
    delete CARD_DB[card.id];
  }
});
const supporters = ofKind('Supporter');
const stadiums = ofKind('Stadium');
const items = ofKind('Item');
const tools = ofKind('Tool');
const energy = CARD_LIST.find(
  (card) => card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic'),
)!;

/** A basic Energy card providing this type (Colorless costs are paid with any Energy). */
const basicEnergyOf = (type: EnergyType) =>
  CARD_LIST.find(
    (card) =>
      card.supertype === 'Energy' &&
      (card.subtypes ?? []).includes('Basic') &&
      card.provides === type,
  );
/** Energy card ids that exactly pay an attack cost. */
const energyFor = (cost: EnergyType[]): string[] =>
  cost.map((type) => (basicEnergyOf(type === 'Colorless' ? 'Fire' : type) ?? energy).id);

/** A game in the main phase; `first` is the player who takes turn 1. */
function mainState(first: PlayerId = 'player'): GameState {
  let state = createInitialState(11);
  const winner = state.setup!.coinWinner;
  // The coin winner decides; arrange for `first` to go first either way.
  state = apply(state, { type: 'ChooseFirst', player: winner, first });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  if (state.phase !== 'main') throw new Error('setup did not finish');
  return state;
}

function withHand(state: GameState, id: PlayerId, hand: string[]): GameState {
  const copy = structuredClone(state);
  copy.players[id].hand = hand;
  return copy;
}

/** Skip to the other player's turn (turn 2, the second player's first turn). */
function nextTurn(state: GameState): GameState {
  return apply(state, { type: 'EndTurn', player: state.turn });
}

describe('first-turn restrictions', () => {
  it('first player cannot attack on turn 1; the second player can on turn 2', () => {
    let state = mainState('player');
    expect(state.turn).toBe('player');
    expect(state.turnNumber).toBe(1);
    expect(canAttack(state, 'player')).toBe(false);
    expect(apply(state, { type: 'Attack', player: 'player', attackIndex: 0 })).toBe(state);

    state = nextTurn(state);
    expect(state.turn).toBe('bot');
    expect(state.turnNumber).toBe(2);
    expect(canAttack(state, 'bot')).toBe(true);
    expect(canAttack(state, 'player')).toBe(false); // not their turn

    // Back on the first player's second turn (turn 3), attacking is allowed again.
    state = nextTurn(state);
    expect(state.turnNumber).toBe(3);
    expect(canAttack(state, 'player')).toBe(true);
  });

  it('applies to whichever player goes first', () => {
    const state = mainState('bot');
    expect(state.turn).toBe('bot');
    expect(canAttack(state, 'bot')).toBe(false);
    expect(canAttack(nextTurn(state), 'player')).toBe(true);
  });

  it('the first player cannot play a Supporter on turn 1, but can play Items', () => {
    const state = withHand(mainState('player'), 'player', [supporters[0].id, items[0].id]);
    expect(canPlayTrainer(state, 'player', supporters[0].id)).toBe(false);
    expect(apply(state, { type: 'UseTrainer', player: 'player', cardId: supporters[0].id })).toBe(
      state,
    );
    expect(canPlayTrainer(state, 'player', items[0].id)).toBe(true);
  });

  it('the second player may play a Supporter on their first turn', () => {
    let state = mainState('player');
    state = withHand(state, 'bot', [supporters[0].id]);
    state = nextTurn(state);
    expect(canPlayTrainer(state, 'bot', supporters[0].id)).toBe(true);
  });
});

describe('Trainer limits', () => {
  it('allows one Supporter per turn and resets next turn', () => {
    let state = mainState('player');
    state = nextTurn(state); // bot's turn 2: Supporters are legal
    state = withHand(state, 'bot', [supporters[0].id, supporters[1].id]);
    state = apply(state, { type: 'UseTrainer', player: 'bot', cardId: supporters[0].id });
    expect(state.players.bot.discard).toContain(supporters[0].id);
    expect(canPlayTrainer(state, 'bot', supporters[1].id)).toBe(false);
    expect(apply(state, { type: 'UseTrainer', player: 'bot', cardId: supporters[1].id })).toBe(
      state,
    );

    state = nextTurn(nextTurn(state)); // bot's turn 4
    state = withHand(state, 'bot', [supporters[1].id]);
    expect(canPlayTrainer(state, 'bot', supporters[1].id)).toBe(true);
  });

  it('allows any number of Items', () => {
    let state = withHand(mainState('player'), 'player', [items[0].id, items[1].id, items[2].id]);
    for (const item of [items[0], items[1], items[2]]) {
      state = apply(state, { type: 'UseTrainer', player: 'player', cardId: item.id });
    }
    expect(state.players.player.hand).toHaveLength(0);
    expect(state.players.player.discard).toEqual(
      expect.arrayContaining([items[0].id, items[1].id, items[2].id]),
    );
  });

  it('only the player whose turn it is can play Trainers', () => {
    const state = withHand(mainState('player'), 'bot', [items[0].id]);
    expect(canPlayTrainer(state, 'bot', items[0].id)).toBe(false);
  });

  it('cards not in hand cannot be played', () => {
    const state = withHand(mainState('player'), 'player', []);
    expect(canPlayTrainer(state, 'player', items[0].id)).toBe(false);
  });
});

describe('Stadium', () => {
  it('stays in play, is shared, and only one can be played per turn', () => {
    let state = withHand(mainState('player'), 'player', [stadiums[0].id, stadiums[1].id]);
    state = apply(state, { type: 'UseTrainer', player: 'player', cardId: stadiums[0].id });
    expect(state.stadium).toBe(stadiums[0].id);
    expect(state.stadiumOwner).toBe('player');
    expect(state.players.player.discard).not.toContain(stadiums[0].id);
    // Second Stadium the same turn is rejected.
    expect(canPlayTrainer(state, 'player', stadiums[1].id)).toBe(false);
  });

  it('rejects a Stadium with the same name as the one in play', () => {
    let state = withHand(mainState('player'), 'player', [stadiums[0].id]);
    state = apply(state, { type: 'UseTrainer', player: 'player', cardId: stadiums[0].id });
    state = nextTurn(state);
    const sameName = stadiums.find(
      (card) => card.name === stadiums[0].name && card.id !== stadiums[0].id,
    );
    state = withHand(state, 'bot', [stadiums[0].id, ...(sameName ? [sameName.id] : [])]);
    expect(canPlayTrainer(state, 'bot', stadiums[0].id)).toBe(false);
    if (sameName) expect(canPlayTrainer(state, 'bot', sameName.id)).toBe(false);
  });

  it('a different Stadium replaces it; the old one goes to its owner discard', () => {
    let state = withHand(mainState('player'), 'player', [stadiums[0].id]);
    state = apply(state, { type: 'UseTrainer', player: 'player', cardId: stadiums[0].id });
    state = nextTurn(state);
    const different = stadiums.find((card) => card.name !== stadiums[0].name)!;
    state = withHand(state, 'bot', [different.id]);
    state = apply(state, { type: 'UseTrainer', player: 'bot', cardId: different.id });
    expect(state.stadium).toBe(different.id);
    expect(state.stadiumOwner).toBe('bot');
    // The first Stadium was the player's, so it is in the player's discard pile.
    expect(state.players.player.discard).toContain(stadiums[0].id);
    expect(state.players.bot.discard).not.toContain(stadiums[0].id);
  });
});

describe('Pokemon Tools', () => {
  it('attaches one Tool per Pokemon, to the Active or the Bench', () => {
    let state = mainState('player');
    // Make sure the player has a benched Pokemon to test with.
    state = structuredClone(state);
    const bench = structuredClone(state.players.player.active!);
    bench.instanceId = 'bench-test';
    state.players.player.bench = [bench];
    state.players.player.hand = [tools[0].id, tools[1].id, tools[2].id];

    state = apply(state, {
      type: 'AttachTool',
      player: 'player',
      cardId: tools[0].id,
      target: 'active',
    });
    expect(state.players.player.active!.tools).toEqual([tools[0].id]);
    expect(state.players.player.hand).not.toContain(tools[0].id);

    // A second Tool on the same Pokemon is rejected.
    expect(
      apply(state, { type: 'AttachTool', player: 'player', cardId: tools[1].id, target: 'active' }),
    ).toBe(state);
    // But it can go on the Bench.
    state = apply(state, { type: 'AttachTool', player: 'player', cardId: tools[1].id, target: 0 });
    expect(state.players.player.bench[0].tools).toEqual([tools[1].id]);
  });

  it('cannot be attached from UseTrainer, from outside the hand, or to nothing', () => {
    const state = withHand(mainState('player'), 'player', [tools[0].id]);
    expect(canPlayTrainer(state, 'player', tools[0].id)).toBe(false);
    expect(apply(state, { type: 'UseTrainer', player: 'player', cardId: tools[0].id })).toBe(state);
    expect(
      apply(state, { type: 'AttachTool', player: 'player', cardId: tools[1].id, target: 'active' }),
    ).toBe(state); // not in hand
    expect(
      apply(state, { type: 'AttachTool', player: 'player', cardId: tools[0].id, target: 3 }),
    ).toBe(state); // empty bench slot
    expect(
      apply(state, { type: 'AttachTool', player: 'bot', cardId: tools[0].id, target: 'active' }),
    ).toBe(state); // not their turn
  });

  it('go to the discard pile with the Pokemon when it is Knocked Out', () => {
    let state = mainState('bot');
    state = nextTurn(state); // player's turn 2: attacks allowed
    state = structuredClone(state);
    const target = state.players.bot.active!;
    target.tools = [tools[0].id, tools[1].id]; // a rare effect can allow a second Tool
    target.damageCounters = 999;
    const attacker = state.players.player.active!;
    const index = (attacker.card.attacks ?? []).findIndex((a) => a.damage > 0);
    expect(index).toBeGreaterThanOrEqual(0);
    attacker.energyCards = energyFor(attacker.card.attacks![index].cost);
    state.players.bot.bench = []; // so the Knock Out ends the game, keeping the check simple
    state = apply(state, { type: 'Attack', player: 'player', attackIndex: index });
    expect(state.players.bot.discard).toEqual(
      expect.arrayContaining([target.card.id, tools[0].id, tools[1].id]),
    );
  });
});

describe('attached Energy cards', () => {
  it('are recorded as cards, and provide their type for attack costs', () => {
    const fire = basicEnergyOf('Fire')!;
    let state = withHand(mainState('player'), 'player', [fire.id]);
    state = apply(state, {
      type: 'AttachEnergy',
      player: 'player',
      cardId: fire.id,
      target: 'active',
    });
    const active = state.players.player.active!;
    expect(active.energyCards).toEqual([fire.id]);
    expect(energyOn(state, active)).toEqual(['Fire']);
    expect(canPayCost(energyOn(state, active), ['Fire'])).toBe(true);
    expect(canPayCost(energyOn(state, active), ['Water'])).toBe(false);
  });

  it('all go to the discard pile with a Knocked Out Pokemon', () => {
    let state = mainState('bot');
    state = nextTurn(state);
    state = structuredClone(state);
    const target = state.players.bot.active!;
    const fire = basicEnergyOf('Fire')!;
    const water = basicEnergyOf('Water')!;
    target.energyCards = [fire.id, water.id, fire.id];
    target.damageCounters = 999;
    state.players.bot.bench = [];
    const discardBefore = state.players.bot.discard.length;
    const attacker = state.players.player.active!;
    const index = (attacker.card.attacks ?? []).findIndex((a) => a.damage > 0);
    attacker.energyCards = energyFor(attacker.card.attacks![index].cost);
    state = apply(state, { type: 'Attack', player: 'player', attackIndex: index });

    const discard = state.players.bot.discard;
    expect(discard).toHaveLength(discardBefore + 1 + 3); // the Pokemon + 3 Energy cards
    expect(discard.filter((id) => id === fire.id)).toHaveLength(2);
    expect(discard.filter((id) => id === water.id)).toHaveLength(1);
  });

  it('are discarded to pay the retreat cost, and retreating needs enough of them', () => {
    let state = mainState('player');
    state = structuredClone(state);
    const me = state.players.player;
    const bench = structuredClone(me.active!);
    bench.instanceId = 'retreat-bench';
    bench.energyCards = [];
    me.bench = [bench];
    me.active!.card = { ...me.active!.card, retreat: 2 };
    const fire = basicEnergyOf('Fire')!.id;

    me.active!.energyCards = [fire]; // 1 Energy for a retreat cost of 2
    expect(apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 })).toBe(state);

    me.active!.energyCards = [fire, fire, fire];
    const discardBefore = me.discard.length;
    const retreated = apply(state, { type: 'Retreat', player: 'player', benchIndex: 0 });
    expect(retreated.players.player.active!.instanceId).toBe('retreat-bench');
    // The old Active went to the Bench keeping the 1 Energy left over; 2 went to the discard pile.
    expect(retreated.players.player.bench[0].energyCards).toEqual([fire]);
    expect(retreated.players.player.discard).toHaveLength(discardBefore + 2);
  });
});

describe('once-per-turn flags', () => {
  it('Energy attaches once per turn and the flag resets on the next turn', () => {
    let state = withHand(mainState('player'), 'player', [energy.id, energy.id]);
    state = apply(state, {
      type: 'AttachEnergy',
      player: 'player',
      cardId: energy.id,
      target: 'active',
    });
    expect(state.turnFlags.energyAttached).toBe(true);
    expect(
      apply(state, { type: 'AttachEnergy', player: 'player', cardId: energy.id, target: 'active' }),
    ).toBe(state);

    state = nextTurn(nextTurn(state));
    expect(state.turn).toBe('player');
    expect(state.turnFlags).toEqual({
      energyAttached: false,
      attacked: false,
      retreated: false,
      supporterPlayed: false,
      stadiumPlayed: false,
      abilitiesUsed: [],
    });
  });
});

describe('bot follows the turn rules', () => {
  it('never picks an action the engine rejects over a full game', () => {
    // (`games.test.ts` plays more; two seeds cover going first and second.)
    for (const seed of [1, 2]) {
      let state = createInitialState(seed);
      const winner = state.setup!.coinWinner;
      state = apply(state, {
        type: 'ChooseFirst',
        player: winner,
        first: seed % 2 ? winner : other(winner),
      });
      state = runBotSetup(runBotSetup(state, 'player'), 'bot');
      let steps = 0;
      while (state.phase !== 'game-over' && steps < 3000) {
        const action = chooseAction(state, actingPlayer(state));
        const next = apply(state, action);
        expect(next, `seed ${seed} step ${steps}: ${JSON.stringify(action)}`).not.toBe(state);
        state = next;
        steps += 1;
      }
      expect(state.phase).toBe('game-over');
    }
  });
});

describe('card data used by these tests', () => {
  it('has enough Supporters, Items, Stadiums and Tools', () => {
    expect(supporters.length).toBeGreaterThan(1);
    expect(items.length).toBeGreaterThan(2);
    expect(new Set(stadiums.map((s) => s.name)).size).toBeGreaterThan(1);
    expect(tools.length).toBeGreaterThan(2);
    expect(CARD_DB[tools[0].id].supertype).toBe('Trainer');
  });
});

describe('why a Trainer cannot be played', () => {
  const reason = (state: GameState, id: string, who: PlayerId = 'player') =>
    trainerUnavailableReason(state, who, id);

  it('is null exactly when canPlayTrainer is true', () => {
    const state = withHand(advanceTo(mainState('player'), 3), 'player', [
      supporters[0].id,
      items[0].id,
      stadiums[0].id,
      tools[0].id,
    ]);
    for (const id of state.players.player.hand) {
      expect(reason(state, id) === null).toBe(canPlayTrainer(state, 'player', id));
    }
  });

  it('explains each refusal', () => {
    let state = withHand(mainState('player'), 'player', [
      supporters[0].id,
      items[0].id,
      tools[0].id,
    ]);
    expect(reason(state, supporters[0].id)).toBe(
      "The first player can't play a Supporter on their first turn",
    );
    expect(reason(state, items[0].id)).toBeNull();
    expect(reason(state, tools[0].id)).toBe('Attach a Tool to a Pokémon instead');
    expect(reason(state, 'NOPE')).toBe('Not in your hand');
    expect(reason(state, items[0].id, 'bot')).toBe('Not your turn');

    state = withHand(advanceTo(state, 3), 'player', [supporters[0].id, supporters[1].id]);
    state = apply(state, { type: 'UseTrainer', player: 'player', cardId: supporters[0].id });
    expect(reason(state, supporters[1].id)).toBe('Already played a Supporter this turn');

    let stadiumState = withHand(advanceTo(mainState('player'), 3), 'player', [stadiums[0].id]);
    stadiumState = apply(stadiumState, {
      type: 'UseTrainer',
      player: 'player',
      cardId: stadiums[0].id,
    });
    expect(reason(withHand(stadiumState, 'player', [stadiums[1].id]), stadiums[1].id)).toBe(
      'Already played a Stadium this turn',
    );
    const later = withHand(advanceTo(stadiumState, 5), 'player', [stadiums[0].id]);
    expect(reason(later, stadiums[0].id)).toBe('A Stadium with the same name is already in play');
  });
});
