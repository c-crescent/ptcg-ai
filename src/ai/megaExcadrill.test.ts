import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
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
import { energyGoal, planFor } from './plan';
import { megaExcadrill } from './strategy/megaExcadrill';
import { usableAttacks } from './situation';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const ENERGY = named('Metal Energy');
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(ENERGY) });
const dummy = (hp = 990, extra: Partial<CardDef> = {}): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
    ...extra,
  } as CardDef);

const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
/** The bot's turn (its `turn`th), playing Mega Excadrill, with the deck as it is in a game less what is held. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  { turn = 2, theirs = dummy(), against = 'Hydrapple' } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 2 * turn - 1));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Excadrill' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  const held = [...hand, active.card.id, ...bench.map((p) => p.card.id)];
  const rest = deckOf('Mega Excadrill').slice();
  for (const id of held) rest.splice(rest.indexOf(id) >= 0 ? rest.indexOf(id) : rest.length, 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', [dummy()]);
  state.deckLists = { player: deckOf(against), bot: deckOf('Mega Excadrill') };
  return state;
}

const PETREL = named("Team Rocket's Petrel");
const TROLLEY = named('Precious Trolley');
const POKEGEAR = named('Pokégear 3.0');
const BROCK = named("Brock's Scouting");
const POFFIN = named('Buddy-Buddy Poffin');

const taken = (state: GameState, names: string[]) => {
  let now = state;
  for (let i = 0; i < 6 && (now.pendingSearch || now.pendingChoice || now.pendingAttach); i += 1) {
    now = applyAction(now, chooseAction(now, 'bot'));
  }
  const gone = (zone: 'hand' | 'bench') =>
    names.filter((name) =>
      zone === 'hand'
        ? now.players.bot.hand.some((id) => CARD_DB[id].name === name)
        : now.players.bot.bench.some((p) => p.card.name === name),
    );
  return { hand: gone('hand'), bench: gone('bench'), state: now };
};

describe('the Mega Excadrill plan', () => {
  it('is written for cards the deck has', () => {
    expect(planFor(game(mon('Drilbur'), [], []), 'bot')).toBe(megaExcadrill);
  });

  it('plays Petrel to find Precious Trolley, and takes it', () => {
    let state = game(mon('Drilbur'), [mon('Beldum')], [PETREL, BROCK]);
    const action = chooseAction(state, 'bot');
    expect(action).toMatchObject({ type: 'UseTrainer', cardId: PETREL });
    state = applyAction(state, action);
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.hand.map((id) => CARD_DB[id].name)).toContain('Precious Trolley');
  });

  it('uses Pokégear to find the Petrel that finds the Trolley', () => {
    let state = game(mon('Drilbur'), [mon('Beldum')], [POKEGEAR]);
    // (A Petrel among the 7 cards it looks at.)
    const deck = state.players.bot.deck;
    deck.unshift(...deck.splice(deck.indexOf(PETREL), 1));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.pendingSearch).toBeTruthy();
    const found = taken(state, ["Team Rocket's Petrel", 'Judge', "Brock's Scouting"]);
    expect(found.hand).toContain("Team Rocket's Petrel");
  });

  it('puts Genesect ex, Beldum and Drilbur on the Bench with the Trolley', () => {
    const state = game(mon('Drilbur'), [mon('Beldum')], [TROLLEY]);
    const after = taken(applyAction(state, chooseAction(state, 'bot')), [
      'Genesect ex',
      'Beldum',
      'Drilbur',
      'Fezandipiti ex',
      'Mega Skarmory ex',
    ]);
    expect(after.bench).toEqual(expect.arrayContaining(['Genesect ex', 'Beldum']));
    expect(after.bench).not.toContain('Fezandipiti ex'); // after a Knock Out, not now
    expect(after.bench).not.toContain('Mega Skarmory ex'); // late, not now
    // No more Beldum than the board has places for (3), counting the one already in play.
    expect(
      after.state.players.bot.bench.filter((p) => p.card.name === 'Beldum').length,
    ).toBeLessThanOrEqual(3);
  });

  it("takes Genesect ex and one more with Brock's Scouting, not the Excadrill it would wait for", () => {
    const state = game(mon('Drilbur'), [mon('Beldum')], [BROCK]);
    const after = taken(applyAction(state, chooseAction(state, 'bot')), [
      'Genesect ex',
      'Mega Excadrill ex',
      'Beldum',
      'Drilbur',
    ]);
    expect(after.hand).toContain('Genesect ex');
    expect(after.hand).not.toContain('Mega Excadrill ex');
  });

  it('falls back to Poffin when the Trolley is gone, and Genesect finds Metang and Excadrill', () => {
    const noTrolley = game(mon('Drilbur'), [mon('Beldum')], [PETREL, POFFIN]);
    noTrolley.players.bot.deck = noTrolley.players.bot.deck.filter((id) => id !== TROLLEY);
    // Trolley is not to be had: Poffin is played (an Item, before the Supporter) rather than Petrel first.
    expect(chooseAction(noTrolley, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: POFFIN });
    const signal = game(mon('Drilbur'), [mon('Genesect ex'), mon('Beldum')], []);
    const state = applyAction(signal, {
      type: 'UseAbility',
      player: 'bot',
      target: 0,
      abilityIndex: 0,
    });
    const found = taken(state, ['Mega Excadrill ex', 'Metang', 'Metagross']);
    expect(found.hand.sort()).toEqual(['Mega Excadrill ex', 'Metang']);
  });

  it('evolves Beldum into Metang, then sends Metal Maker Energy to Excadrill', () => {
    const state = game(mon('Mega Excadrill ex', 1), [mon('Metang'), mon('Beldum')], [], {
      turn: 3,
    });
    const use = chooseAction(state, 'bot');
    expect(use).toMatchObject({ type: 'UseAbility', target: 0 });
    const after = taken(applyAction(state, use), []);
    // Whatever Metal Energy the top 4 held went to the Excadrill (the main attacker), not left on the Active by default.
    expect(after.state.players.bot.active!.card.name).toBe('Mega Excadrill ex');
    const hand = game(mon('Drilbur'), [mon('Beldum')], [named('Metang')], { turn: 2 });
    expect(chooseAction(hand, 'bot')).toMatchObject({ type: 'Evolve', target: 0 });
  });

  it('asks for 5 Energy on Excadrill against a deck with a big Pokémon, not against a small one', () => {
    const goal = (against: string) => {
      const state = game(mon('Mega Excadrill ex', 3), [], [], { against, turn: 3 });
      return energyGoal(state, megaExcadrill, state.players.bot.active!)!.short;
    };
    expect(goal('Mega Lucario')).toBe(2); // Mega Lucario ex: 340 HP
    {
      const small = game(mon('Mega Excadrill ex', 3), [], [], { turn: 3 });
      small.deckLists!.player = deckOf('Mega Excadrill').filter(
        (id) => (CARD_DB[id].hp ?? 0) <= 200,
      );
      expect(energyGoal(small, megaExcadrill, small.players.bot.active!)!.short).toBe(0);
    }
  });

  it("uses Genesect's Protect Charge only against a deck that can attack twice", () => {
    const protect = (against: string) => {
      const state = game(mon('Genesect ex', 3), [], [], { against, turn: 3 });
      return usableAttacks(state, 'bot').some((entry) => entry.attack.name === 'Protect Charge');
    };
    expect(protect('Hydrapple')).toBe(true);
    expect(protect('Mega Lucario')).toBe(false);
  });
});
