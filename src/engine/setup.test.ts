import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState, isBasicPokemon, type Action } from './actions';
import { chooseSetupAction, runBotSetup } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
import type { GameState, PlayerId } from './types';

const other = (id: PlayerId): PlayerId => (id === 'player' ? 'bot' : 'player');

function apply(state: GameState, action: Action): GameState {
  return applyAction(state, action);
}

/** First Basic Pokemon card in a player's hand. */
function basicInHand(state: GameState, id: PlayerId): string {
  const cardId = state.players[id].hand.find((candidate) => isBasicPokemon(CARD_DB[candidate]));
  if (!cardId) throw new Error(`no Basic Pokemon in ${id}'s hand`);
  return cardId;
}

/** A state where the coin-flip winner has chosen to go first. */
function chosen(seed = 1): GameState {
  const state = createInitialState(seed);
  const winner = state.setup!.coinWinner;
  return apply(state, { type: 'ChooseFirst', player: winner, first: winner });
}

describe('setup: opening', () => {
  it('flips a coin and waits for the first-player choice before drawing (rulebook p.18)', () => {
    const fresh = createInitialState(7);
    expect(fresh.phase).toBe('setup');
    expect(fresh.firstPlayer).toBeNull();
    for (const id of ['player', 'bot'] as const) {
      expect(fresh.players[id].hand).toHaveLength(0);
      expect(fresh.players[id].deck).toHaveLength(60);
    }
  });

  it('deals 7 cards each, with a Basic Pokemon, once who goes first is chosen', () => {
    const state = chosen(7);
    for (const id of ['player', 'bot'] as const) {
      const player = state.players[id];
      expect(player.hand).toHaveLength(7);
      expect(player.deck).toHaveLength(53);
      expect(player.hand.some((card) => isBasicPokemon(CARD_DB[card]))).toBe(true);
      expect(player.active).toBeNull();
      expect(player.prizes).toHaveLength(0);
    }
  });

  it('lets only the coin-flip winner choose, and nothing else happens before that', () => {
    const state = createInitialState(7);
    const winner = state.setup!.coinWinner;

    const cardId = state.players[winner].deck.find((id) => isBasicPokemon(CARD_DB[id]))!;
    expect(apply(state, { type: 'SetActive', player: winner, cardId })).toBe(state);
    expect(apply(state, { type: 'ChooseFirst', player: other(winner), first: other(winner) })).toBe(
      state,
    );

    const after = apply(state, { type: 'ChooseFirst', player: winner, first: other(winner) });
    expect(after.firstPlayer).toBe(other(winner));
    // The choice can't be changed afterwards.
    expect(apply(after, { type: 'ChooseFirst', player: winner, first: winner })).toBe(after);
  });

  it('flips both ways across seeds', () => {
    const winners = new Set<PlayerId>();
    for (let seed = 1; seed <= 40; seed += 1)
      winners.add(createInitialState(seed).setup!.coinWinner);
    expect(winners.size).toBe(2);
  });

  it('lets the loser of the last game choose in place of the flip, with the same shuffle', () => {
    for (const chooser of ['player', 'bot'] as const) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const state = createInitialState(seed, { firstChooser: chooser });
        expect(state.setup!.coinWinner).toBe(chooser);
        expect(state.setup!.loserChooses).toBe(true);
        expect(state.rngState).toBe(createInitialState(seed).rngState);
        expect(apply(state, { type: 'ChooseFirst', player: other(chooser), first: chooser })).toBe(state);
        expect(apply(state, { type: 'ChooseFirst', player: chooser, first: other(chooser) }).firstPlayer).toBe(other(chooser));
      }
    }
    expect(createInitialState(1).setup!.loserChooses).toBeUndefined();
  });
});

describe('setup: placing Pokemon', () => {
  it('requires an Active Pokemon and swaps it back to hand when replaced', () => {
    let state = chosen();
    expect(apply(state, { type: 'ConfirmSetup', player: 'player' })).toBe(state);

    const basics = state.players.player.hand.filter((c) => isBasicPokemon(CARD_DB[c]));
    state = apply(state, { type: 'SetActive', player: 'player', cardId: basics[0] });
    expect(state.players.player.active?.card.id).toBe(basics[0]);
    expect(state.players.player.hand).toHaveLength(6);

    // Non-Basic cards can't be chosen.
    const notBasic = state.players.player.hand.find((c) => !isBasicPokemon(CARD_DB[c]));
    if (notBasic) {
      expect(apply(state, { type: 'SetActive', player: 'player', cardId: notBasic })).toBe(state);
    }

    // Replacing the Active returns the old one to the hand.
    const handBefore = state.players.player.hand.length;
    const swapTo = state.players.player.hand.find(
      (c) => isBasicPokemon(CARD_DB[c]) && c !== basics[0],
    );
    if (swapTo) {
      const swapped = apply(state, { type: 'SetActive', player: 'player', cardId: swapTo });
      expect(swapped.players.player.active?.card.id).toBe(swapTo);
      expect(swapped.players.player.hand).toHaveLength(handBefore);
      expect(swapped.players.player.hand).toContain(basics[0]);
    }
  });

  it('benches up to 5 Basics and can return Pokemon to the hand', () => {
    let state = chosen();
    // Give the player a hand full of Basics so the cap is reachable.
    const basic = basicInHand(state, 'player');
    state = structuredClone(state);
    state.players.player.hand = Array(8).fill(basic);
    state = apply(state, { type: 'SetActive', player: 'player', cardId: basic });
    for (let i = 0; i < 5; i += 1) {
      state = apply(state, { type: 'PlayBasicToBench', player: 'player', cardId: basic });
    }
    expect(state.players.player.bench).toHaveLength(5);
    const full = apply(state, { type: 'PlayBasicToBench', player: 'player', cardId: basic });
    expect(full).toBe(state); // 6th Basic is rejected

    const handBefore = state.players.player.hand.length;
    state = apply(state, { type: 'ReturnToHand', player: 'player', target: 0 });
    expect(state.players.player.bench).toHaveLength(4);
    expect(state.players.player.hand).toHaveLength(handBefore + 1);
    state = apply(state, { type: 'ReturnToHand', player: 'player', target: 'active' });
    expect(state.players.player.active).toBeNull();
  });

  it('cannot end the turn or attack during setup', () => {
    const state = chosen();
    expect(apply(state, { type: 'EndTurn', player: 'player' })).toBe(state);
    expect(apply(state, { type: 'EndTurn', player: 'bot' })).toBe(state);
    expect(apply(state, { type: 'Attack', player: 'player', attackIndex: 0 })).toBe(state);
  });
});

describe('setup: confirming', () => {
  it('sets aside 6 Prize cards from the deck and locks in the Active Pokemon', () => {
    let state = chosen();
    state = apply(state, {
      type: 'SetActive',
      player: 'player',
      cardId: basicInHand(state, 'player'),
    });
    const deckBefore = state.players.player.deck.length;
    state = apply(state, { type: 'ConfirmSetup', player: 'player' });

    expect(state.players.player.prizes).toHaveLength(6);
    expect(state.players.player.deck).toHaveLength(deckBefore - 6);
    expect(state.setup!.stage.player).toBe('ready');
    // Further placement is rejected once ready.
    expect(apply(state, { type: 'ReturnToHand', player: 'player', target: 'active' })).toBe(state);
    expect(apply(state, { type: 'ConfirmSetup', player: 'player' })).toBe(state);
  });

  it('starts the game when both are ready: first player takes the turn and draws', () => {
    let state = chosen(3);
    const first = state.firstPlayer!;
    state = runBotSetup(state, 'bot');
    state = runBotSetup(state, 'player');
    expect(state.phase).toBe('main');
    expect(state.setup).toBeNull();
    expect(state.turn).toBe(first);
    expect(state.turnNumber).toBe(1);

    const firstHand = state.players[first].hand.length;
    const secondHand = state.players[other(first)].hand.length;
    // 7 cards + 1 draw for the first player (plus any benched Basics left the hand).
    const benched = (id: PlayerId) => state.players[id].bench.length + 1;
    expect(firstHand + benched(first)).toBe(8);
    expect(secondHand + benched(other(first))).toBe(7);
    expect(state.players.player.prizes).toHaveLength(6);
    expect(state.players.bot.prizes).toHaveLength(6);
  });
});

describe('setup: mulligans', () => {
  const basicPokemon = CARD_LIST.find((c) => isBasicPokemon(c) && (c.attacks?.length ?? 0) > 0)!;
  const energy = CARD_LIST.find(
    (c) => c.supertype === 'Energy' && (c.subtypes ?? []).includes('Basic'),
  )!;
  // 1 Basic in 60 cards: the opening hand almost always has none, forcing mulligans.
  const thinDeck = [basicPokemon.id, ...Array(59).fill(energy.id)];

  function thinState(): GameState {
    for (let seed = 1; seed < 200; seed += 1) {
      const fresh = createInitialState(seed, { playerDeck: thinDeck });
      const winner = fresh.setup!.coinWinner;
      const state = apply(fresh, { type: 'ChooseFirst', player: winner, first: winner });
      if (state.setup!.mulligans.player > 0 && state.setup!.mulligans.bot === 0) return state;
    }
    throw new Error('no seed produced a one-sided mulligan');
  }

  it('redraws until a Basic Pokemon is in hand and offers the opponent bonus draws', () => {
    const state = thinState();
    const { mulligans, bonusDraws } = state.setup!;
    // (The hand's one Basic is placed as the Active at once: 7 cards drawn.)
    expect(state.players.player.hand).toHaveLength(6);
    expect(state.players.player.active?.card.id).toBe(basicPokemon.id);
    expect(state.players.player.deck).toHaveLength(53);
    expect(bonusDraws.bot).toBe(mulligans.player);
    expect(bonusDraws.player).toBe(0);
  });

  it('gives the other player a bonus stage: draw after prizes, then bench drawn Basics', () => {
    let state = thinState();
    const extra = state.setup!.bonusDraws.bot;

    // Bonus draws are not available before the bot has set up its Active and prizes.
    expect(apply(state, { type: 'DrawMulliganBonus', player: 'bot', count: 1 })).toBe(state);

    // Bot places and confirms: it lands in the bonus stage (not ready).
    let actions = 0;
    while (state.setup!.stage.bot === 'place') {
      state = apply(state, chooseSetupAction(state, 'bot')!);
      actions += 1;
      expect(actions).toBeLessThan(20);
    }
    expect(state.setup!.stage.bot).toBe('bonus');
    expect(state.players.bot.prizes).toHaveLength(6);
    // Active is locked now.
    expect(apply(state, { type: 'ReturnToHand', player: 'bot', target: 'active' })).toBe(state);

    const deckBefore = state.players.bot.deck.length;
    const handBefore = state.players.bot.hand.length;
    // Asking for more than allowed draws only the allowance.
    state = apply(state, { type: 'DrawMulliganBonus', player: 'bot', count: 99 });
    expect(state.players.bot.deck).toHaveLength(deckBefore - extra);
    expect(state.players.bot.hand).toHaveLength(handBefore + extra);
    // Only once.
    expect(apply(state, { type: 'DrawMulliganBonus', player: 'bot', count: 1 })).toBe(state);

    state = apply(state, { type: 'ConfirmSetup', player: 'bot' });
    expect(state.setup!.stage.bot).toBe('ready');
  });

  it('cancels out when both players need a mulligan', () => {
    for (let seed = 1; seed < 300; seed += 1) {
      const fresh = createInitialState(seed, { playerDeck: thinDeck, botDeck: thinDeck });
      const winner = fresh.setup!.coinWinner;
      const state = apply(fresh, { type: 'ChooseFirst', player: winner, first: winner });
      const { mulligans, bonusDraws } = state.setup!;
      expect(bonusDraws.player).toBe(Math.max(0, mulligans.bot - mulligans.player));
      expect(bonusDraws.bot).toBe(Math.max(0, mulligans.player - mulligans.bot));
      expect(Math.min(bonusDraws.player, bonusDraws.bot)).toBe(0);
    }
  });
});

describe('a lone Basic Pokémon in the opening hand', () => {
  const basicsIn = (hand: string[]) => hand.filter((id) => isBasicPokemon(CARD_DB[id])).length;

  it('is placed as the Active Pokémon automatically once the first-player choice is made', () => {
    let found = 0;
    for (let seed = 1; seed < 400 && found < 3; seed += 1) {
      const fresh = createInitialState(seed);
      const winner = fresh.setup!.coinWinner;
      const state = applyAction(fresh, { type: 'ChooseFirst', player: winner, first: 'player' });
      // (The Basics drawn: the ones still in hand and an Active placed automatically.)
      const count = basicsIn(state.players.player.hand) + (state.players.player.active ? 1 : 0);
      if (count === 1) {
        found += 1;
        expect(state.players.player.active).not.toBeNull();
        expect(basicsIn(state.players.player.hand)).toBe(0);
        // It can still be taken back
        const back = applyAction(state, {
          type: 'ReturnToHand',
          player: 'player',
          target: 'active',
        });
        expect(back.players.player.active).toBeNull();
      } else {
        expect(state.players.player.active).toBeNull(); // several Basics: the player chooses
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});
