import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { cardToBurn, isDeadCard } from './fodder';
import { megaLucario } from './strategy/megaLucario';

const named = (name: string) =>
  CARD_LIST.find((c) => c.name === name && !!c.abilities?.length === (name === 'Shaymin')) ??
  CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const ENERGY = 'SVE-6';
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(named(name), { energyCards: Array(energy).fill(ENERGY) });
const dummy = (hp: number): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    prizeValue: 1,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

function game(active: PokemonInPlay, bench: PokemonInPlay[], hand: string[]): GameState {
  let state: GameState = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', dummy(990));
  return withBench(state, 'player', [dummy(990)]);
}

/** A board with nothing left to set up: every piece of the plan in play, an attacker ready. */
const setUp = (hand: string[], extraBench: PokemonInPlay[] = []) =>
  game(
    mon('Mega Lucario ex', 2),
    [mon('Solrock', 1), mon('Lunatone'), mon('Riolu', 1), mon('Makuhita'), ...extraBench].slice(
      0,
      5,
    ),
    hand,
  );

const POFFIN = id('Buddy-Buddy Poffin');
const LILLIE = id("Lillie's Determination");

const turn = (start: GameState) => {
  let state = start;
  const done: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const action: Action = chooseAction(state, 'bot');
    done.push(
      `${action.type}${'cardId' in action ? `:${CARD_DB[action.cardId].name}` : ''}${'picks' in action && action.picks ? `:${action.picks.length}` : ''}`,
    );
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
    const next = applyAction(state, action);
    if (next === state) break;
    state = next;
  }
  return { done, state };
};

describe('dead cards', () => {
  it('a search Item is dead once the board is set up, and not while it is being built', () => {
    expect(isDeadCard(setUp([POFFIN]), 'bot', megaLucario, CARD_DB[POFFIN])).toBe(true);
    const building = game(mon('Solrock'), [], [POFFIN]);
    expect(isDeadCard(building, 'bot', megaLucario, CARD_DB[POFFIN])).toBe(false);
  });

  it('Shaymin is dead against a deck that cannot hit the Bench', () => {
    const shaymin = CARD_LIST.find((c) => c.name === 'Shaymin' && c.abilities?.length)!;
    const state = setUp([shaymin.id]);
    expect(isDeadCard(state, 'bot', megaLucario, shaymin)).toBe(true);
    state.players.player.active = makeMon(
      CARD_LIST.find(
        (c) => c.name === 'Cacturne' && c.attacks?.some((a) => a.name === 'Linear Attack'),
      )!,
    );
    expect(isDeadCard(state, 'bot', megaLucario, shaymin)).toBe(false);
  });
});

describe('burning', () => {
  it('plays a dead Poffin for nothing before a Supporter that shuffles the hand', () => {
    const before = setUp([POFFIN, LILLIE]);
    expect(turn(before).done.slice(0, 2)).toEqual([
      'UseTrainer:Buddy-Buddy Poffin',
      'ResolveSearch:0',
    ]);
    let state = applyAction(before, chooseAction(before, 'bot'));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.bench.length).toBe(before.players.bot.bench.length);
    expect(state.players.bot.discard).toContain(POFFIN);
  });

  it('does not burn when no shuffle is likely', () => {
    expect(cardToBurn(setUp([POFFIN]), 'bot', megaLucario)).toBeNull();
    expect(cardToBurn(setUp([POFFIN, LILLIE]), 'bot', megaLucario)).toBe(POFFIN);
  });

  it('cannot burn it with a full Bench: the room has to be kept open', () => {
    const full = setUp([POFFIN, LILLIE], [mon('Riolu')]);
    expect(full.players.bot.bench.length).toBe(5);
    expect(cardToBurn(full, 'bot', megaLucario)).toBeNull();
  });

  it('keeps a Poffin the board still wants', () => {
    const building = game(mon('Solrock'), [], [POFFIN, LILLIE]);
    expect(cardToBurn(building, 'bot', megaLucario)).toBeNull();
  });
});

describe('fodder for discards', () => {
  it('gives up a dead Shaymin before a live card to pay for Ultra Ball', () => {
    const shaymin = CARD_LIST.find((c) => c.name === 'Shaymin' && c.abilities?.length)!.id;
    const ultra = id('Ultra Ball');
    const boss = id("Boss's Orders");
    // A Riolu waiting for its Mega Lucario ex (in the deck) is what Ultra Ball is for.
    const start = game(
      mon('Riolu', 1),
      [mon('Solrock', 1)],
      [ultra, shaymin, boss, ENERGY, id('Judge')],
    );
    start.players.bot.deck.unshift(id('Mega Lucario ex'));
    const asked = applyAction(start, { type: 'UseTrainer', player: 'bot', cardId: ultra });
    const choice = asked.pendingChoice!;
    const picked = chooseAction(asked, 'bot');
    expect(picked.type).toBe('ResolveChoice');
    const cards = (picked as { picks: number[] }).picks.map((i) => {
      const option = choice.options[i];
      return option.kind === 'hand' ? option.cardId : '';
    });
    expect(cards).toContain(shaymin);
    expect(cards).not.toContain(boss);
  });
});
