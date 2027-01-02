import { expect } from 'vitest';
import { BOT_CARDS, CARD_DB } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { PokemonInPlay } from '../engine/types';
import { botDeck } from '../opponents';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { actingPlayer, chooseAction } from './bot';

/** Mega Absol Box's own rules (docs/ai/mega-absol-box.md). */

const DECK = 'Mega Absol Box';
const named = (name: string) => BOT_CARDS.find((card) => card.name === name)!.id;
const mon = (name: string, overrides: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[named(name)], { turnPlayed: 0, ...overrides });
const dark = (count: number) => ({
  energyCards: Array<string>(count).fill(named('Darkness Energy')),
});

function game(active: PokemonInPlay, bench: PokemonInPlay[], hand: string[], turn = 5) {
  let state = structuredClone(advanceTo(mainState('bot'), turn));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK, player: 'Raging Bolt Ogerpon' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  state = withActive(state, 'player', mon('Raging Bolt ex'));
  state = withBench(state, 'player', [mon('Hoothoot')]);
  state.players.bot.deck = botDeck(DECK)!.cards.slice();
  return state;
}

/** The bot's turn, as the log tells it. */
function played(state: ReturnType<typeof game>) {
  let now = state;
  const moves = [];
  for (let guard = 0; guard < 30 && now.turn === 'bot' && !now.winner; guard += 1) {
    const action = chooseAction(now, actingPlayer(now));
    moves.push(action);
    now = applyAction(now, action);
  }
  return { now, moves };
}

describe('Mega Absol Box', () => {
  it("pays for Turbo Energize with the turn's Energy, and both Energy it finds go to Mega Absol ex", () => {
    const state = game(
      mon('Munkidori'),
      [mon('Mega Absol ex')],
      ['Technical Machine: Turbo Energize', 'Darkness Energy'],
    );
    const { now } = played(state);
    expect(now.players.bot.bench[0].energyCards).toHaveLength(2);
  });

  it("plays Lillie's Determination when Terminal Period would do nothing", () => {
    const state = game(
      mon('Mega Absol ex', dark(2)),
      [mon('Munkidori'), mon('Mega Kangaskhan ex'), mon('Yveltal'), mon('Munkidori')],
      [
        "Lillie's Determination",
        'Counter Catcher',
        'Psyduck',
        'Night Stretcher',
        'Pecharunt ex',
        'Fezandipiti ex',
        'Latias ex',
      ],
    );
    const { moves } = played(state);
    expect(moves).toContainEqual(
      expect.objectContaining({ type: 'UseTrainer', cardId: named("Lillie's Determination") }),
    );
  });
});
