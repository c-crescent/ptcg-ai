import { expect } from 'vitest';
import { BOT_CARDS, CARD_DB } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { botDeck } from '../opponents';
import { describe, it } from '../testGroup';
import { actingPlayer, chooseAction } from './bot';
import { coinPivot } from './coinPivot';
import { holds } from './conditions';
import { burnsFuel, keepFuel, wastesFuel } from './fuel';
import { offPlan } from './pilot/rules';
import { strategyFor } from './strategy/decks';

/** Gholdengo Lunatone's own rules (docs/ai/gholdengo-lunatone.md). */

const DECK = 'Gholdengo Lunatone';
const named = (name: string) => BOT_CARDS.find((card) => card.name === name)!.id;
const mon = (name: string, overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[named(name)], { turnPlayed: 0, ...overrides });
const METAL = { energyCards: [named('Metal Energy')] };
const fighting = (count: number) => Array<string>(count).fill('Fighting Energy');

function game(active: PokemonInPlay, bench: PokemonInPlay[], hand: string[], foe: PokemonInPlay) {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK, player: 'Raging Bolt Ogerpon' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  state = withActive(state, 'player', foe);
  state = withBench(state, 'player', [mon('Hoothoot')]);
  state.players.bot.deck = botDeck(DECK)!.cards.slice(0, 30);
  return state;
}

const coin = (overrides: Partial<PokemonInPlay> = {}) =>
  mon('Gholdengo ex', { ...METAL, ...overrides });
const balloon = { tools: [named('Air Balloon')] };

describe('Coin Bonus from two Actives', () => {
  it('draws 4 cards: 2 in front, a free retreat, 2 in front again', () => {
    const state = game(coin(balloon), [coin()], [], mon('Raging Bolt ex'));
    let now: GameState = state;
    for (let guard = 0; guard < 4; guard += 1) {
      const action = chooseAction(now, actingPlayer(now));
      if (action.type === 'Attack' || action.type === 'EndTurn') break;
      now = applyAction(now, action);
    }
    expect(state.players.bot.deck.length - now.players.bot.deck.length).toBe(4);
  });

  it('stays when the retreat costs Energy, or the other one could not attack', () => {
    expect(coinPivot(game(coin(), [coin()], [], mon('Raging Bolt ex')), 'bot')).toBeNull();
    const bare = game(coin(balloon), [mon('Gholdengo ex')], [], mon('Raging Bolt ex'));
    expect(coinPivot(bare, 'bot')).toBeNull();
  });
});

describe('fuel for Make It Rain', () => {
  // Raging Bolt ex has 240 HP: 5 Energy.
  const board = (count: number) =>
    game(coin(), [mon('Solrock'), mon('Lunatone')], fighting(count), mon('Raging Bolt ex'));

  it("isn't thrown away with Lunar Cycle when the Knock Out needs it", () => {
    expect(burnsFuel(board(5), 'bot', 'Lunar Cycle')).toBe(true);
    expect(burnsFuel(board(6), 'bot', 'Lunar Cycle')).toBe(false);
    expect(burnsFuel(board(3), 'bot', 'Lunar Cycle')).toBe(false);
  });

  it("isn't attached either", () => {
    const withMetal = (count: number) =>
      game(
        coin(),
        [mon('Gimmighoul')],
        [...fighting(count), 'Metal Energy'],
        mon('Raging Bolt ex'),
      );
    const metal = {
      type: 'AttachEnergy',
      player: 'bot',
      cardId: named('Metal Energy'),
      target: 0,
    } as const;
    const end = { type: 'EndTurn', player: 'bot' } as const;
    expect(keepFuel(withMetal(4), 'bot', metal, () => end)).not.toBe(metal);
    expect(keepFuel(withMetal(5), 'bot', metal, () => end)).toBe(metal);
  });
});

describe('lines of the pilot', () => {
  it('attach fuel only where the plan does', () => {
    const onto = (bench: PokemonInPlay, energy = 'Fighting Energy') =>
      wastesFuel(game(mon('Solrock'), [bench], [energy], mon('Raging Bolt ex')), 'bot', {
        type: 'AttachEnergy',
        player: 'bot',
        cardId: named(energy),
        target: 0,
      });
    expect(onto(mon('Lunatone'))).toBe(true);
    expect(onto(mon('Solrock'))).toBe(false);
    expect(onto(mon('Gholdengo ex'))).toBe(true);
    expect(onto(mon('Gholdengo ex'), 'Metal Energy')).toBe(false);
  });
});

/** What the owner's won game of 2027-01-02 showed. */
describe("the plan's rules", () => {
  const end = { type: 'EndTurn', player: 'bot' } as const;
  const attach = (energy: string, target: 'active' | number) =>
    ({ type: 'AttachEnergy', player: 'bot', cardId: named(energy), target }) as const;

  it('put Legacy Energy on the attacking Gholdengo ex before a Metal Energy', () => {
    const state = game(
      mon('Gholdengo ex'),
      [],
      ['Metal Energy', 'Legacy Energy'],
      mon('Raging Bolt ex'),
    );
    expect(keepFuel(state, 'bot', attach('Metal Energy', 'active'), () => end)).toMatchObject({
      cardId: named('Legacy Energy'),
      target: 'active',
    });
  });

  it('keep Fighting Energy off a Benched Gimmighoul', () => {
    const state = game(coin(), [mon('Gimmighoul')], fighting(1), mon('Raging Bolt ex'));
    expect(keepFuel(state, 'bot', attach('Fighting Energy', 0), () => end)).toBe(end);
  });

  it("hold for the pilot's lines too", () => {
    const skips = offPlan(chooseAction);
    const hand = [
      'Lunatone',
      'Superior Energy Retrieval',
      "Boss's Orders",
      'Metal Energy',
      'Nest Ball',
    ];
    const state = game(
      mon('Solrock'),
      [mon('Lunatone'), mon('Gimmighoul')],
      hand,
      mon('Raging Bolt ex'),
    );
    state.players.bot.discard = [named('Fighting Energy')];
    const skipped = (action: Action) => skips(state, 'bot', action, applyAction(state, action));
    const play = (card: string) =>
      skipped({ type: 'UseTrainer', player: 'bot', cardId: named(card) });
    // A second Lunatone, one Energy back for two cards, and Boss's Orders with no Knock Out.
    expect(skipped({ type: 'PlayBasicToBench', player: 'bot', cardId: named('Lunatone') })).toBe(
      true,
    );
    expect(play('Superior Energy Retrieval')).toBe(true);
    expect(play("Boss's Orders")).toBe(true);
    expect(play('Nest Ball')).toBe(false);
  });
});

describe('Picnic Basket', () => {
  const worth = (mine: number[], theirs: number) => {
    const state = game(
      coin({ damageCounters: mine[0] }),
      mine.slice(1).map((n) => mon('Solrock', { damageCounters: n })),
      [],
      mon('Raging Bolt ex', { damageCounters: theirs }),
    );
    return (min: number) =>
      holds(state, 'bot', strategyFor(DECK)!, { healAllWorth: { min, max: min } });
  };
  it('counts what it heals on both sides', () => {
    expect(worth([3, 5, 1], 0)(7)).toBe(true);
    expect(worth([3, 5, 1], 9)(4)).toBe(true);
  });
});
