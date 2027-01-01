import {
  applyAction,
  createInitialState,
  isBasicPokemon,
  type Action,
  type NewGameOptions,
} from './actions';
import { expect } from 'vitest';
import { actingPlayer, chooseAction, runBotSetup } from '../ai/bot';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { SETTLED_DECKS } from '../opponents';
import { mulberry32Step } from './rng';
import type { CardDef, EnergyType, GameState, PlayerId, PokemonInPlay } from './types';

export { other } from './helpers';
export const apply = (state: GameState, action: Action): GameState => applyAction(state, action);

/** A game in the main phase; `first` is the player who takes turn 1. */
export function mainState(
  first: PlayerId = 'player',
  options: { tiebreaker?: boolean } = {},
): GameState {
  let state = createInitialState(11, options);
  const winner = state.setup!.coinWinner;
  state = apply(state, { type: 'ChooseFirst', player: winner, first });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  if (state.phase !== 'main') throw new Error('setup did not finish');
  return state;
}

export function withHand(state: GameState, id: PlayerId, hand: string[]): GameState {
  const copy = structuredClone(state);
  copy.players[id].hand = hand;
  return copy;
}

/** End the current player's turn. */
export const nextTurn = (state: GameState): GameState =>
  apply(state, { type: 'EndTurn', player: state.turn });

/** Advance until it is `turnNumber` (ending turns with the player to move). */
export function advanceTo(state: GameState, turnNumber: number): GameState {
  let current = state;
  while (current.turnNumber < turnNumber) current = nextTurn(current);
  return current;
}

export const basicEnergyOf = (type: EnergyType): CardDef | undefined =>
  CARD_LIST.find(
    (card) =>
      card.supertype === 'Energy' &&
      (card.subtypes ?? []).includes('Basic') &&
      card.provides === type,
  );

const anyEnergy = CARD_LIST.find(
  (card) => card.supertype === 'Energy' && (card.subtypes ?? []).includes('Basic'),
)!;

/** Energy card ids that exactly pay an attack cost (Colorless is paid with Fire Energy). */
export const energyFor = (cost: EnergyType[]): string[] =>
  cost.map((type) => (basicEnergyOf(type === 'Colorless' ? 'Fire' : type) ?? anyEnergy).id);

/** A PokemonInPlay for a card, in play since turn 1 unless overridden. */
export function makeMon(card: CardDef, overrides: Partial<PokemonInPlay> = {}): PokemonInPlay {
  return {
    instanceId: `test-${card.id}-${Math.random().toString(36).slice(2, 8)}`,
    card,
    damageCounters: 0,
    energyCards: [],
    evolvedFrom: [],
    status: [],
    turnPlayed: 1,
    tools: [],
    ...overrides,
  };
}

/** Put a Pokemon in a player's Active spot (cloning the state). */
export function withActive(state: GameState, id: PlayerId, mon: PokemonInPlay): GameState {
  const copy = structuredClone(state);
  copy.players[id].active = mon;
  return copy;
}

export function withBench(state: GameState, id: PlayerId, bench: PokemonInPlay[]): GameState {
  const copy = structuredClone(state);
  copy.players[id].bench = bench;
  return copy;
}

/** An rngState whose next coin flip comes up as asked (heads = value < 0.5). */
export function rngFor(flip: 'heads' | 'tails'): number {
  for (let seed = 1; seed < 10000; seed += 1) {
    const [value] = mulberry32Step(seed);
    if (value < 0.5 === (flip === 'heads')) return seed;
  }
  throw new Error('no seed found');
}

/** Index of an attack that deals damage. */
export function damagingAttack(card: CardDef): number {
  const index = (card.attacks ?? []).findIndex((attack) => attack.damage > 0);
  if (index < 0) throw new Error(`${card.name} has no damaging attack`);
  return index;
}

export { isBasicPokemon };

/**
 * A card from the card data by name. Names are shared between printings, so give an attack name to get a
 * printing that has that attack. Throws when there is none, so a typo fails the test loudly.
 */
export function cardNamed(name: string, attackName?: string): CardDef {
  // (The main game's cards first, then the Journey-only ones.)
  const found = Object.values(CARD_DB).find(
    (card) =>
      card.name === name &&
      (!attackName || (card.attacks ?? []).some((a) => a.name === attackName)),
  );
  if (!found) throw new Error(`card not found: ${name}${attackName ? ` with ${attackName}` : ''}`);
  return found;
}

/**
 * Plays a whole bot-vs-bot game and fails on any action the engine rejects or a game that doesn't end.
 * Returns how many times a Pokémon evolved.
 */
export function playBotGame(seed: number, options: NewGameOptions, label: string): number {
  let state = createInitialState(seed, options);
  const winner = state.setup!.coinWinner;
  state = applyAction(state, { type: 'ChooseFirst', player: winner, first: winner });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  let evolutions = 0;
  for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
    const action = chooseAction(state, actingPlayer(state));
    const next = applyAction(state, action);
    expect(next, `${label} step ${steps}: ${JSON.stringify(action)}`).not.toBe(state);
    if (action.type === 'Evolve') evolutions += 1;
    state = next;
  }
  expect(state.phase, label).toBe('game-over');
  return evolutions;
}

/**
 * Every sixth opponent deck, from `first`, plays one game with its plan against the next deck, so each deck is
 * played on both sides. Six files, so that they run in parallel.
 */
export function playPlanGames(first: number): void {
  SETTLED_DECKS.forEach((deck, number) => {
    if (number % 6 !== first) return;
    const other = SETTLED_DECKS[(number + 1) % SETTLED_DECKS.length];
    playBotGame(
      101 + number,
      {
        playerDeck: deck.cards,
        botDeck: other.cards,
        deckNames: { player: deck.name, bot: other.name },
      },
      `${deck.name} vs ${other.name}`,
    );
  });
}
