import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyAction, createInitialState } from '../engine/actions';
import { deckSearch } from '../engine/effects';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import {
  actingPlayer,
  chooseAction,
  choosePromotion,
  chooseSearchAction,
  runBotSetup,
} from './bot';
import { boardSlots, isLiability, planFor, preEvolutions, shortfall } from './plan';
import { DECK_STRATEGIES } from './strategy/decks';

const written = DECK_STRATEGIES.slice();
const lucario = {
  deck: 'Mega Lucario',
  board: [{ card: 'Mega Lucario ex', count: 2 }, { card: 'Hariyama' }],
  attackers: { main: ['Mega Lucario ex'], secondary: ['Hariyama'] },
};
beforeAll(() => {
  DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, lucario);
});
afterAll(() => {
  DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, ...written);
});

const id = (name: string) => cardNamed(name).id;
const mon = (name: string, energy = 0) =>
  makeMon(cardNamed(name), { energyCards: Array(energy).fill(basicEnergyOf('Fighting')!.id) });

/** The bot's turn, playing Mega Lucario. */
function turn(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  { late = false } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(id));
  if (late) state.players.player.prizes = state.players.player.prizes.slice(0, 3);
  return state;
}

describe('what a plan is made of', () => {
  it('works out evolution lines, unpaid cost and liabilities', () => {
    expect(preEvolutions('Alakazam')).toEqual(['Kadabra', 'Abra']);
    expect(shortfall(['Fighting', 'Any'], ['Fighting', 'Fighting', 'Colorless'])).toBe(1);
    expect(isLiability(lucario, cardNamed('Meowth ex'))).toBe(true); // 2 Prizes, not an attacker
    expect(isLiability(lucario, cardNamed('Riolu'))).toBe(false); // becomes one
    expect(isLiability({ ...lucario, liabilities: [] }, cardNamed('Meowth ex'))).toBe(false);
  });

  it('counts the Pokémon in play against the ideal board, a pre-evolution holding its place', () => {
    const state = turn(mon('Riolu'), [mon('Mega Lucario ex')], []);
    expect(boardSlots(lucario, state, 'bot').map((slot) => slot.occupant)).toEqual([
      'Mega Lucario ex',
      'Riolu',
      null,
    ]);
  });

  it('is absent for a deck with nothing written, or an unknown one', () => {
    const state = turn(mon('Riolu'), [], []);
    expect(planFor(state, 'bot')).toBe(lucario);
    expect(planFor(state, 'player')).toBeNull();
  });
});

describe('building the board', () => {
  it('benches what the board is missing before anything else', () => {
    const state = turn(mon('Riolu'), [], ['Solrock', 'Makuhita']);
    expect(chooseAction(state, 'bot')).toMatchObject({ cardId: id('Makuhita') });
  });

  it('searches for the next stage the board is waiting on', () => {
    const state = turn(mon('Riolu'), [], []);
    state.players.bot.deck = [id('Solrock'), id('Meowth ex'), id('Mega Lucario ex')];
    state.pendingSearch = deckSearch('bot', 'test', {
      filter: { supertype: 'Pokemon' },
      max: 1,
      destination: 'hand',
    });
    expect(chooseSearchAction(state, 'bot')).toMatchObject({ picks: [2] });
  });
});

describe('attacking', () => {
  it('attaches Energy to the attacker, not just the Active', () => {
    const state = turn(mon('Solrock'), [mon('Mega Lucario ex')], []);
    state.players.bot.hand = [basicEnergyOf('Fighting')!.id];
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 0 });
  });

  it('retreats into an attacker that is ready', () => {
    const state = turn(mon('Solrock', 1), [mon('Mega Lucario ex', 2)], []);
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 0 });
  });

  it('promotes a ready attacker after a Knock Out', () => {
    const state = turn(mon('Solrock'), [mon('Meowth ex', 3), mon('Mega Lucario ex', 2)], []);
    state.phase = 'promotion';
    state.pendingPromotions = ['bot'];
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: 1 });
  });
});

describe('liabilities late in the game', () => {
  it.each(['Fezandipiti ex', 'Shaymin'])('%s is played early, and held back late', (name) => {
    const shaymin = CARD_LIST.find((card) => card.name === name && card.abilities?.length)!;
    const bench = (late: boolean) => {
      const state = turn(mon('Mega Lucario ex'), [mon('Solrock')], [], { late });
      // (Shaymin is only worth a place against a deck that can hit the Bench.)
      state.players.player.active = makeMon(cardNamed('Cacturne', 'Linear Attack'));
      state.players.bot.hand = [shaymin.id];
      return chooseAction(state, 'bot').type;
    };
    expect(bench(false)).toBe('PlayBasicToBench');
    expect(bench(true)).not.toBe('PlayBasicToBench');
  });

  it('are benched early, not late', () => {
    const bench = (late: boolean) =>
      chooseAction(
        turn(mon('Mega Lucario ex'), [mon('Solrock')], ['Fezandipiti ex'], { late }),
        'bot',
      ).type;
    expect(bench(false)).toBe('PlayBasicToBench');
    expect(bench(true)).not.toBe('PlayBasicToBench');
  });

  it('are benched late only when there is nothing else to fall back on', () => {
    const state = turn(mon('Mega Lucario ex'), [], ['Meowth ex'], { late: true });
    expect(chooseAction(state, 'bot').type).toBe('PlayBasicToBench');
  });

  it('are not promoted while something else can be, and leave the Active Spot', () => {
    const state = turn(mon('Meowth ex', 3), [mon('Solrock')], [], { late: true });
    // Nothing to finish, and a striker that wins with the Meowth ex (2 Prizes) and the Solrock.
    delete state.deckLists; // (closed lists: the opponent is assumed to have a gust)
    state.players.player.active = makeMon({
      ...cardNamed('Solrock'),
      hp: 990,
      attacks: [{ name: 'Big', cost: [], damage: 300, text: '' }],
    });
    expect(chooseAction(state, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 0 });
    const knocked = turn(mon('Riolu'), [mon('Meowth ex', 3), mon('Solrock')], [], { late: true });
    knocked.players.player.active = state.players.player.active;
    delete knocked.deckLists;
    knocked.phase = 'promotion';
    knocked.pendingPromotions = ['bot'];
    expect(choosePromotion(knocked, 'bot')).toMatchObject({ benchIndex: 1 });
  });
});

describe('a liability whose Ability is needed (Meowth ex fetches a Supporter)', () => {
  const play = (hand: string[], setup = (state: GameState) => state) => {
    const state = setup(turn(mon('Riolu'), [mon('Solrock')], hand, { late: true }));
    // (An opponent with nothing to take it with: whether exposing it loses the game is prizeMap.test.ts.)
    state.players.player.active!.card = { ...state.players.player.active!.card, attacks: [] };
    state.players.bot.deck.unshift(id('Judge'));
    return chooseAction(state, 'bot');
  };
  const benched = { type: 'PlayBasicToBench', cardId: id('Meowth ex') };

  it('is benched late when there is no Supporter and the plan is unfinished', () => {
    expect(play(['Meowth ex'])).toMatchObject(benched);
  });

  it('stays in hand when a Supporter is already there or has been played', () => {
    expect(play(['Meowth ex', 'Judge'])).not.toMatchObject(benched);
    const played = (state: GameState) => {
      state.turnFlags.supporterPlayed = true;
      return state;
    };
    expect(play(['Meowth ex'], played)).not.toMatchObject(benched);
  });

  it('stays in hand while its Ability is switched off', () => {
    const watchtower = (state: GameState) => {
      state.stadium = id("Team Rocket's Watchtower");
      return state;
    };
    expect(play(['Meowth ex'], watchtower)).not.toMatchObject(benched);
  });

  it('is fetched to the hand when its Ability is needed', () => {
    const state = turn(mon('Mega Lucario ex'), [mon('Mega Lucario ex'), mon('Hariyama')], [], {
      late: true,
    });
    state.players.bot.deck = [id('Solrock'), id('Meowth ex'), id('Judge')];
    state.pendingSearch = deckSearch('bot', 'test', {
      filter: { supertype: 'Pokemon' },
      max: 1,
      destination: 'hand',
    });
    // The board is full but nothing has Energy to attack, so a Supporter is still wanted.
    expect(chooseSearchAction(state, 'bot')).toMatchObject({ picks: [1] });
  });
});

describe('whole games with a plan for every deck', () => {
  it('finish without a rejected action', () => {
    // Stand-in plans: each deck's highest-HP Pokémon attack, and make up its board.
    const plans = OPPONENT_DECKS.map((deck) => {
      const names = [...new Set(deck.cards.map((card) => CARD_DB[card]))]
        .filter((card) => card.supertype === 'Pokemon')
        .sort((a, b) => (b.hp ?? 0) - (a.hp ?? 0))
        .map((card) => card.name);
      return {
        deck: deck.name,
        board: names.slice(0, 3).map((card) => ({ card, count: 2 })),
        attackers: { main: names.slice(0, 1), secondary: names.slice(1, 3) },
      };
    });
    DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, ...plans);
    OPPONENT_DECKS.forEach((deck, number) => {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const other = OPPONENT_DECKS[(number + seed) % OPPONENT_DECKS.length];
        let state = createInitialState(seed * 131 + number, {
          playerDeck: deck.cards,
          botDeck: other.cards,
          deckNames: { player: deck.name, bot: other.name },
        });
        const winner = state.setup!.coinWinner;
        state = applyAction(state, { type: 'ChooseFirst', player: winner, first: winner });
        state = runBotSetup(runBotSetup(state, 'player'), 'bot');
        const label = `${deck.name} vs ${other.name} seed ${seed}`;
        for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
          const action = chooseAction(state, actingPlayer(state));
          const next = applyAction(state, action);
          expect(next, `${label} step ${steps}: ${JSON.stringify(action)}`).not.toBe(state);
          state = next;
        }
        expect(state.phase, label).toBe('game-over');
      }
    });
    DECK_STRATEGIES.splice(0, DECK_STRATEGIES.length, lucario);
  });
});
