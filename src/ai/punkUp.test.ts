import { expect } from 'vitest';
import { BOT_CARDS, CARD_DB } from '../cards/data';
import { applyAction } from '../engine/actions';
import type { GameState, PokemonInPlay } from '../engine/types';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import { botDeck } from '../opponents';
import { describe, it } from '../testGroup';
import { actingPlayer, chooseAction } from './bot';

const named = (name: string) => BOT_CARDS.find((card) => card.name === name)!.id;
const mon = (name: string) => makeMon(CARD_DB[named(name)], { turnPlayed: 0 });
const GRIMM = "Marnie's Grimmsnarl ex";

/** Energy on each of the bot's Pokémon after Grimmsnarl ex evolves from the Active Morgrem. */
function afterPunkUp(bench: PokemonInPlay[], take?: number): number[] {
  let state: GameState = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Grimmsnarl Froslass', player: 'Raging Bolt Ogerpon' };
  state = withActive(state, 'bot', mon("Marnie's Morgrem"));
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', [named(GRIMM)]);
  state = withActive(state, 'player', mon('Raging Bolt ex'));
  state.players.bot.deck = botDeck('Grimmsnarl Froslass')!.cards.slice(20);
  for (let guard = 0; guard < 20; guard += 1) {
    const done = state.players.bot.active!.card.name === GRIMM;
    if (done && !state.pendingConfirm && !state.pendingSearch && !state.pendingAttach) break;
    const search = state.pendingSearch;
    const darkness = state.players.bot.deck.flatMap((id, index) =>
      CARD_DB[id].name === 'Darkness Energy' ? [index] : [],
    );
    const action =
      search && take
        ? { type: 'ResolveSearch' as const, player: 'bot' as const, picks: darkness.slice(0, take) }
        : chooseAction(state, actingPlayer(state));
    const next = applyAction(state, action);
    expect(next).not.toBe(state);
    state = next;
  }
  const { active, bench: after } = state.players.bot;
  return [active!, ...after].map((pokemon) => pokemon.energyCards.length);
}

describe('Punk Up', () => {
  it('pays for Shadow Bullet and leaves the rest in the deck', () => {
    expect(afterPunkUp([mon('Munkidori')])).toEqual([2, 0]);
  });
  it("loads the next Marnie's Pokémon, also with a Munkidori that wants Energy", () => {
    expect(afterPunkUp([mon('Munkidori'), mon("Marnie's Impidimp")])).toEqual([2, 0, 2]);
  });
  it('places all of them when more were taken than needed', () => {
    expect(afterPunkUp([mon('Munkidori')], 5)).toEqual([5, 0]);
  });
});
