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
import { abilityKind, canFetch, neededCard, worksOnlyActive } from './sequence';
import { megaLucario } from './strategy/megaLucario';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const ENERGY = 'SVE-6';
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(named(name), { energyCards: Array(energy).fill(ENERGY) });
const dummy = (hp: number, prizeValue = 1): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    prizeValue,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

/** The bot's turn at game turn `at` (5 is its third: still early). */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  theirs = dummy(990),
  at = 5,
) {
  let state: GameState = structuredClone(advanceTo(mainState('bot'), at));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', theirs);
  return withBench(state, 'player', [dummy(990)]);
}

/** What the bot does, move by move, until it attacks or passes. */
function turn(state: GameState): string[] {
  const done: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const action: Action = chooseAction(state, 'bot');
    const card = 'cardId' in action ? CARD_DB[action.cardId].name : '';
    done.push(
      action.type === 'UseAbility'
        ? `ability:${state.players.bot[action.target === 'active' ? 'active' : 'bench'] && (action.target === 'active' ? state.players.bot.active! : state.players.bot.bench[action.target]).card.name}`
        : `${action.type}${card ? `:${card}` : ''}`,
    );
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
    const next = applyAction(state, action);
    if (next === state) break;
    state = next;
  }
  return done;
}

describe('reading an Ability', () => {
  it('tells searches from draws, and Active-only ones', () => {
    const effect = (name: string, ability: string) =>
      CARD_LIST.find((c) => c.name === name)!.abilities!.find((a) => a.name === ability)!;
    expect(abilityKind(effect('Lunatone', 'Lunar Cycle'))).toBe('draw');
    expect(abilityKind(effect('Mamoswine ex', 'Mammoth Hauler'))).toBe('search');
    expect(worksOnlyActive(effect('Mega Kangaskhan ex', 'Run Errand'))).toBe(true);
    expect(worksOnlyActive(effect('Lunatone', 'Lunar Cycle'))).toBe(false);
  });
});

describe('sequencing a turn', () => {
  it('thins the deck with a search before drawing from it', () => {
    for (const at of [1, 5, 9]) {
      const state = game(
        mon('Solrock', 1),
        [mon('Lunatone'), mon('Riolu')],
        [ENERGY, ENERGY, id('Poké Pad')],
        dummy(990),
        at,
      );
      const moves = turn(state);
      expect(moves.indexOf('UseTrainer:Poké Pad')).toBeGreaterThanOrEqual(0);
      expect(moves.indexOf('ability:Lunatone')).toBeGreaterThan(
        moves.indexOf('UseTrainer:Poké Pad'),
      );
    }
  });

  it('draws early even with its only Energy, after the search, and before attaching it', () => {
    // Turn 1: it cannot attack, so the Energy is not needed for an attack.
    const state = game(mon('Solrock'), [mon('Lunatone')], [ENERGY, id('Poké Pad')], dummy(990), 1);
    const moves = turn(state);
    expect(moves[0]).toBe('UseTrainer:Poké Pad');
    expect(moves).toContain('ability:Lunatone');
    expect(moves.indexOf('ability:Lunatone')).toBeGreaterThan(moves.indexOf('UseTrainer:Poké Pad'));
    expect(moves.slice(0, moves.indexOf('ability:Lunatone'))).not.toContain(
      'AttachEnergy:Fighting Energy',
    );
  });

  it('still draws when nothing is left to search with', () => {
    const state = game(mon('Solrock'), [mon('Lunatone'), mon('Riolu')], [ENERGY, ENERGY]);
    expect(turn(state)).toContain('ability:Lunatone');
  });

  it('uses an Ability that works only in the Active Spot before retreating', () => {
    const state = game(mon('Mega Kangaskhan ex', 3), [mon('Mega Lucario ex', 2)], []);
    const moves = turn(state);
    const used = moves.indexOf('ability:Mega Kangaskhan ex');
    const retreat = moves.indexOf('Retreat');
    expect(retreat).toBeGreaterThanOrEqual(0);
    expect(used).toBeGreaterThanOrEqual(0);
    expect(used).toBeLessThan(retreat);
  });
});

describe('the one card the turn needs', () => {
  it('is the gust that takes 2 Prizes, until it is in hand', () => {
    const boss = id("Boss's Orders");
    const make = (hand: string[]) => {
      const state = game(mon('Mega Lucario ex', 2), [], hand, dummy(990));
      state.players.player.bench = [dummy(100, 2)];
      state.players.bot.deck = [boss, ...state.players.bot.deck];
      return state;
    };
    expect(neededCard(make([]), 'bot', megaLucario)?.kind).toBe('gust');
    expect(neededCard(make([boss]), 'bot', megaLucario)?.kind).not.toBe('gust');
  });
});

describe('what a search can find', () => {
  it('reads the search from the card', () => {
    const boss = id("Boss's Orders");
    expect(canFetch(id("Team Rocket's Petrel"), boss)).toBe(true); // any Trainer
    expect(canFetch(id('Dawn'), boss)).toBe(false); // Pokémon only
    expect(canFetch(id('Poké Pad'), id('Riolu'))).toBe(true);
    expect(canFetch(id('Poké Pad'), id('Mega Lucario ex'))).toBe(false); // a Rule Box Pokémon
    expect(canFetch(id('Buddy-Buddy Poffin'), id("N's Zorua"))).toBe(true);
    expect(canFetch(id('Buddy-Buddy Poffin'), id("N's Zekrom"))).toBe(false); // 70 HP or less
    expect(canFetch(id('Hilda'), id('Mega Lucario ex'))).toBe(true); // an Evolution Pokémon
  });
});

describe('a search that can find the needed card comes first', () => {
  const boss = id("Boss's Orders");
  const make = (hand: string[]) => {
    const state = game(mon('Riolu'), [mon('Solrock')], hand);
    state.players.player.bench = [dummy(100, 2)];
    state.players.bot.deck = [boss, ...state.players.bot.deck];
    return state;
  };

  it('plays a search for the Energy before a Supporter that throws the hand away', () => {
    const lillie = id("Lillie's Determination");
    const state = make([lillie, id('Hilda')]);
    expect(neededCard(state, 'bot', megaLucario)?.kind).toBe('energy');
    const moves = turn(state);
    expect(moves).toContain('UseTrainer:Hilda');
    expect(moves).not.toContain("UseTrainer:Lillie's Determination");
    // A search that can't find Energy doesn't hold Lillie back.
    expect(turn(make([lillie, id("Team Rocket's Petrel")]))).toContain(
      "UseTrainer:Lillie's Determination",
    );
  });

  it('does not wait on a search Supporter that will not be the one played', () => {
    // Lillie's Determination outranks Dawn while setting up, so the draw need not wait for Dawn.
    const state = game(
      mon('Solrock'),
      [mon('Lunatone'), mon('Riolu')],
      [ENERGY, ENERGY, id('Dawn'), id("Lillie's Determination")],
    );
    const moves = turn(state);
    expect(moves.indexOf('ability:Lunatone')).toBeGreaterThanOrEqual(0);
    expect(moves.indexOf('ability:Lunatone')).toBeLessThan(
      moves.indexOf("UseTrainer:Lillie's Determination"),
    );
  });
});

describe('other cards the turn can be waiting on', () => {
  const kind = (state: GameState, deck: string[]) => {
    state.players.bot.deck = [...deck, ...state.players.bot.deck];
    return neededCard(state, 'bot', megaLucario)?.kind;
  };
  const lucario = id('Mega Lucario ex');

  it('the evolution of an attacker in play', () => {
    expect(kind(game(mon('Riolu'), [], [ENERGY]), [lucario])).toBe('evolution');
    expect(kind(game(mon('Riolu'), [], [ENERGY, lucario]), [lucario])).not.toBe('evolution');
  });

  it('a boost when the attack falls a little short', () => {
    const ppp = id('Premium Power Pro');
    expect(kind(game(mon('Mega Lucario ex', 2), [], [], dummy(300)), [ppp])).toBe('boost');
    expect(kind(game(mon('Mega Lucario ex', 2), [], [], dummy(600)), [ppp])).not.toBe('boost');
  });

  it('a way to move up an attacker when retreating cannot', () => {
    const state = game(mon('Makuhita'), [mon('Mega Lucario ex', 2)], [ENERGY]);
    expect(kind(state, [id('Switch')])).toBe('switch');
  });
});
