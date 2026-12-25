import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from '../engine/actions';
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
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, choosePromotion } from './bot';
import { finderPick, surgeTarget } from './finderLoop';
import { planFor } from './plan';

const DECK = 'Mega Sharpedo';
const SHARPEDO = 'Mega Sharpedo ex';
const PECHARUNT = 'Pecharunt ex';
const DARK = 'Darkness Energy';
// (The printing in the deck's list: some names have several.)
const LIST = OPPONENT_DECKS.find((d) => d.name === DECK)!.cards;
const named = (name: string) =>
  LIST.find((id) => CARD_DB[id].name === name) ?? CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, energy = 0, damageCounters = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], {
    energyCards: Array.from({ length: energy }, () => named(DARK)),
    damageCounters,
  });

/** The Mega Sharpedo bot's turn, with the rest of its list in the deck. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  {
    theirs = mon('Dragapult ex'),
    theirBench = [mon('Dreepy'), mon('Dreepy')],
    foe = 'Dragapult',
  } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: DECK };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand.map(named));
  const rest = LIST.slice();
  const used = [
    ...state.players.bot.hand,
    ...[active, ...bench].flatMap((p) => [p.card.id, ...p.energyCards]),
  ];
  for (const id of used) if (rest.includes(id)) rest.splice(rest.indexOf(id), 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', theirBench);
  state.deckLists = { player: OPPONENT_DECKS.find((d) => d.name === foe)!.cards, bot: LIST };
  return state;
}

/** The bot's moves until its turn is over, and the last position in which it could still move. */
function play(state: GameState): { state: GameState; moves: Action[] } {
  const moves: Action[] = [];
  while (moves.length < 60 && state.turn === 'bot' && state.phase === 'main') {
    const move = chooseAction(state, 'bot');
    moves.push(move);
    if (move.type === 'Attack' || move.type === 'EndTurn') break;
    const next = applyAction(state, move);
    expect(next, JSON.stringify(move)).not.toBe(state);
    state = next;
  }
  return { state, moves };
}
const types = (moves: Action[]) => moves.map((move) => move.type);

describe('Mega Sharpedo', () => {
  it('steps back into Tatsugiri for a Supporter, then Chains brings Sharpedo up Poisoned to attack', () => {
    const { state, moves } = play(
      game(mon(SHARPEDO, 2, 2), [mon('Tatsugiri'), mon(PECHARUNT)], [DARK]),
    );
    expect(moves[0]).toMatchObject({ type: 'Retreat', benchIndex: 0 });
    expect(moves[1]).toMatchObject({ type: 'UseAbility', target: 'active' });
    expect(state.players.bot.active?.card.name).toBe(SHARPEDO);
    expect(state.players.bot.active?.status).toContain('Poisoned');
    expect(moves.at(-1)).toMatchObject({ type: 'Attack' });
  });

  it('stays in front when nothing brings it back up', () => {
    const { moves } = play(game(mon(SHARPEDO, 2, 2), [mon('Tatsugiri')], [DARK]));
    expect(types(moves)).not.toContain('Retreat');
    expect(moves.at(-1)).toMatchObject({ type: 'Attack' });
  });

  it('never pays to retreat a Carvanha into the loop', () => {
    const { moves } = play(game(mon('Carvanha', 1), [mon('Tatsugiri'), mon(PECHARUNT)], []));
    expect(moves[0].type).not.toBe('Retreat');
  });

  it('charges the Benched Sharpedo with Sinister Surge and takes the Knock Out', () => {
    const start = game(
      mon('Tatsugiri'),
      [mon('Fezandipiti ex', 1), mon(SHARPEDO, 1), mon('Toxtricity', 1), mon(PECHARUNT)],
      [],
      { theirs: mon('Fezandipiti ex') },
    );
    expect(surgeTarget(start, 'bot')).toBe(1);
    const { state, moves } = play(start);
    expect(state.players.bot.active?.card.name).toBe(SHARPEDO);
    expect(state.players.bot.active?.damageCounters).toBe(2);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: 1 });
  });

  it('leaves a damage counter on Sharpedo when Munkidori moves them', () => {
    // 340 HP: Hungry Jaws' 270, Binding Mochi's 40 and 30 from Adrena-Brain.
    const start = game(
      mon(SHARPEDO, 2, 4),
      [mon('Tatsugiri'), mon(PECHARUNT), mon('Munkidori', 1)],
      ['Binding Mochi'],
      { theirs: mon('Mega Lucario ex'), foe: 'Mega Lucario' },
    );
    const { state, moves } = play(start);
    expect(state.players.player.active?.damageCounters).toBe(3);
    expect(state.players.bot.active?.damageCounters).toBe(1);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: 1 });
  });

  it("takes Boss's Orders from Attract Customers when it makes a bigger Knock Out", () => {
    let state = game(mon('Tatsugiri'), [mon(SHARPEDO, 2, 2), mon(PECHARUNT)], [], {
      theirs: mon('Dreepy'),
      theirBench: [mon('Fezandipiti ex')],
    });
    const top = ["Lillie's Determination", "Boss's Orders", 'Judge', DARK, DARK, DARK].map(named);
    state.players.bot.deck = [...top, ...state.players.bot.deck];
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.pendingSearch?.source).toBe('Attract Customers');
    expect(finderPick(state, 'bot')).toEqual([1]);
  });

  it('promotes Tatsugiri while a Sharpedo and Pecharunt ex are ready for the loop', () => {
    const state = game(mon('Carvanha'), [mon(SHARPEDO, 2), mon(PECHARUNT), mon('Tatsugiri')], []);
    state.players.bot.active = null;
    state.phase = 'promotion';
    state.pendingPromotions = ['bot'];
    expect(choosePromotion(state, 'bot')).toMatchObject({ type: 'Promote', benchIndex: 2 });
  });

  it('attacks Crustle with Toxtricity, which its Ability does not stop', () => {
    const { state, moves } = play(
      game(mon('Tatsugiri'), [mon('Toxtricity', 3), mon(SHARPEDO, 2, 2), mon(PECHARUNT)], [], {
        theirs: mon('Crustle'),
        foe: 'Crustle',
      }),
    );
    expect(state.players.bot.active?.card.name).toBe('Toxtricity');
    expect(moves.at(-1)).toMatchObject({ type: 'Attack' });
  });

  it('a Pecharunt ex in front brings Sharpedo up with its own Ability, paying no Energy', () => {
    const { state, moves } = play(game(mon(PECHARUNT), [mon(SHARPEDO, 1)], [DARK]));
    expect(types(moves)).not.toContain('Retreat');
    expect(state.players.bot.active?.card.name).toBe(SHARPEDO);
    expect(state.players.bot.active?.energyCards.length).toBe(2);
  });

  it('pays the retreat of an Active that is no attacker when that is the only way up', () => {
    const { state, moves } = play(game(mon('Fezandipiti ex'), [mon(SHARPEDO, 1)], [DARK]));
    expect(types(moves)).toContain('Retreat');
    expect(state.players.bot.active?.card.name).toBe(SHARPEDO);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack' });
  });

  it('primes an undamaged Sharpedo that is about to come up', () => {
    const { state } = play(
      game(mon('Tatsugiri'), [mon(SHARPEDO, 2), mon('Toxtricity'), mon(PECHARUNT)], []),
    );
    expect(state.players.bot.active?.card.name).toBe(SHARPEDO);
    expect(state.players.bot.active?.damageCounters).toBe(2);
  });

  it('puts no counters on a Carvanha that Phantom Dive would then Knock Out', () => {
    const board = [mon('Toxtricity'), mon('Carvanha')];
    const against = (theirs: string) =>
      surgeTarget(game(mon('Tatsugiri'), board, [], { theirs: mon(theirs) }), 'bot');
    expect(against('Drakloak')).toBeNull();
    expect(against('Dreepy')).toBe(1);
  });

  it('never moves the last damage counter off Sharpedo, or off a Carvanha about to become one', () => {
    for (const hurt of [mon(SHARPEDO, 2, 1), mon(SHARPEDO, 2, 2)]) {
      const start = game(hurt, [mon('Munkidori', 1), mon('Tatsugiri')], [], {
        theirs: mon('Mega Lucario ex'),
        foe: 'Mega Lucario',
      });
      const { state } = play(start);
      expect(state.players.bot.active?.damageCounters).toBeGreaterThan(0);
    }
    const early = game(mon('Tatsugiri'), [mon('Carvanha', 1, 1), mon('Munkidori', 1)], []);
    expect(play(early).state.players.bot.bench[0].damageCounters).toBe(1);
  });

  it('plays Unfair Stamp into a big hand, not into one of 3', () => {
    const plays = (theirHand: number) => {
      const start = game(
        mon(SHARPEDO, 2, 2),
        [mon('Tatsugiri')],
        [
          'Unfair Stamp',
          'Fezandipiti ex',
          SHARPEDO,
          SHARPEDO,
          "Boss's Orders",
          'Toxtricity',
          'Toxtricity',
        ],
      );
      start.players.player.hand = Array.from({ length: theirHand }, () => named('Dreepy'));
      start.knockedOutTurn = { ...start.knockedOutTurn, bot: start.turnNumber - 1 };
      return play(start).moves.flatMap((move) =>
        move.type === 'UseTrainer' ? [CARD_DB[move.cardId].name] : [],
      );
    };
    expect(plays(8)).toContain('Unfair Stamp');
    expect(plays(3)).not.toContain('Unfair Stamp');
  });

  it('replaces Festival Grounds with Watchtower, and charges Toxtricity first, against Festival Lead', () => {
    const start = game(mon(SHARPEDO, 2, 2), [mon('Toxtricity'), mon('Tatsugiri')], ["Team Rocket's Watchtower"], {
      theirs: mon('Dipplin'),
      theirBench: [mon('Thwackey')],
      foe: 'Festival Lead',
    });
    start.stadium = named('Festival Grounds');
    start.stadiumOwner = 'player';
    const { state } = play(start);
    expect(CARD_DB[state.stadium!].name).toBe("Team Rocket's Watchtower");
    const mains = (foe: string) =>
      planFor(game(mon(SHARPEDO), [], [], { foe, theirs: mon('Teal Mask Ogerpon ex') }), 'bot')!
        .attackers!.main[0];
    expect(mains('Festival Lead')).toBe('Toxtricity');
    expect(mains('Hydrapple Meganium')).toBe(SHARPEDO);
  });

  it('takes the Knock Out without the 2 cards that would feed Resentful Refrain', () => {
    const attack = (cards: number) => {
      const start = game(
        mon(SHARPEDO, 2, 1),
        [mon('Fezandipiti ex')],
        Array.from({ length: cards }, () => SHARPEDO),
        {
          theirs: mon('Snorunt'),
          theirBench: [
            makeMon(CARD_DB[named('Mega Froslass ex')], { energyCards: [named('Water Energy')] }),
          ],
          foe: 'Starmie Froslass',
        },
      );
      return play(start).moves.at(-1);
    };
    // (320 HP left: 7 cards Knock it Out. Hungry Jaws is the second attack.)
    expect(attack(6)).toMatchObject({ type: 'Attack', attackIndex: 1 });
    expect(attack(2)).toMatchObject({ type: 'Attack', attackIndex: 0 });
  });

  it("takes the charged one of two Drakloak with Boss's Orders", () => {
    const { moves, state } = play(
      game(mon(SHARPEDO, 2, 2), [mon('Tatsugiri'), mon(PECHARUNT)], ["Boss's Orders"], {
        theirs: mon('Dragapult ex'),
        theirBench: [mon('Drakloak'), mon('Drakloak', 2)],
      }),
    );
    expect(types(moves)).toContain('UseTrainer');
    expect(state.players.player.active?.energyCards).toHaveLength(2);
  });

  it('steps out and back for the Poison only when Sharpedo stands the reply', () => {
    const start = (theirs: PokemonInPlay, damage: number) => {
      const state = game(mon(SHARPEDO, 2, damage), [mon('Tatsugiri'), mon(PECHARUNT)], [], {
        theirs,
        theirBench: [mon('Dreepy')],
      });
      state.turnFlags.supporterPlayed = true;
      return state;
    };
    const fresh = play(start(mon('Dragapult ex'), 0));
    expect(fresh.moves[0]).toMatchObject({ type: 'Retreat', benchIndex: 0 });
    expect(fresh.state.players.bot.active?.status).toContain('Poisoned');
    // (With damage on it already, and no Binding Mochi, the Poison adds nothing.)
    expect(types(play(start(mon('Dragapult ex'), 2)).moves)).not.toContain('Retreat');
  });

  it('uses Attract Customers with a Supporter in hand only when a Knock Out waits for another', () => {
    const wait = game(mon('Tatsugiri'), [mon(PECHARUNT)], ["Lillie's Determination", DARK]);
    const move = (state: GameState) => chooseAction(state, 'bot');
    expect(move(wait)).not.toMatchObject({ type: 'UseAbility', target: 'active' });
    const now = game(
      mon('Tatsugiri'),
      [mon(SHARPEDO, 2, 2), mon(PECHARUNT)],
      ["Lillie's Determination", DARK],
      { theirBench: [mon('Fezandipiti ex')] },
    );
    expect(move(now)).toMatchObject({ type: 'UseAbility', target: 'active' });
  });

  it('steps out for the Poison only after Poké Pad when Hungry Jaws lacks an Energy', () => {
    const { moves } = play(
      game(mon(SHARPEDO, 1), [mon('Toxel'), mon(PECHARUNT)], ['Poké Pad'], { theirs: mon('Solrock') }),
    );
    const order = types(moves);
    expect(order).toContain('Retreat');
    expect(order.indexOf('UseTrainer')).toBeLessThan(order.indexOf('Retreat'));
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: 1 });
  });
});
