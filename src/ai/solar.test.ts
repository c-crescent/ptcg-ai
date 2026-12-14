import { expect } from 'vitest';
import { describe, it } from '../testGroup';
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
import { OPPONENT_DECKS } from '../opponents';
import { solarTargets } from './solar';

const GRASS = basicEnergyOf('Grass')!.id;
const FIGHTING = basicEnergyOf('Fighting')!.id;
const FIRE = basicEnergyOf('Fire')!.id;
const grass = (n: number) => Array(n).fill(GRASS);
const venusaur = (n: number, damageCounters = 0) =>
  makeMon(cardNamed('Mega Venusaur ex'), { energyCards: grass(n), damageCounters });
const ogerpon = (n = 0) => makeMon(cardNamed('Teal Mask Ogerpon ex'), { energyCards: grass(n) });

/** The bot's turn 2 against a Mega Lucario ex with 2 Energy (Mega Brave ready). */
function board(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  lucarioDamage = 0,
  hand: string[] = [],
): GameState {
  let state = advanceTo(mainState('player'), 2);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withBench(state, 'player', []);
  const lucario = makeMon(cardNamed('Mega Lucario ex'), {
    energyCards: [FIGHTING, FIGHTING],
    damageCounters: lucarioDamage,
  });
  return withActive(state, 'player', lucario);
}

const wanted = (state: GameState) => Object.fromEntries(solarTargets(state, 'bot').want);
const SCOOP = cardNamed('Scoop Up Cyclone').id;
/** The board, with the opponent's list open: a deck whose attacker Knocks Out Venusaur in one hit. */
const against = (deck: string, state: GameState): GameState => ({
  ...state,
  deckLists: { player: OPPONENT_DECKS.find((d) => d.name === deck)!.cards, bot: [] },
});

describe('Solar Transfer targets', () => {
  it('banks everything on an Active Venusaur with no Knock Out to make', () => {
    expect(wanted(board(venusaur(0), [ogerpon(5)]))).toEqual({ active: 5, 0: 0 });
  });

  it('gives an Active Ogerpon just the Energy its Knock Out needs, the rest to Venusaur', () => {
    // 280 left: 30 + 30 × (7 + 2) = 300.
    expect(wanted(board(ogerpon(0), [venusaur(9)], 6))).toEqual({ active: 7, 0: 2 });
  });

  it('spreads the bank onto Benched Ogerpon when Venusaur could be Knocked Out', () => {
    // 180 HP left against Mega Brave's 270: Venusaur keeps Jungle Dump's 4.
    expect(wanted(board(venusaur(6, 20), [ogerpon(), ogerpon()]))).toEqual({
      active: 4,
      0: 1,
      1: 1,
    });
  });

  it("keeps the Knock Out on an Active that can't retreat", () => {
    // 240 left: Venusaur's Jungle Dump would take it, but Ogerpon can't retreat, so Ogerpon attacks (30 + 30 × 7).
    const stuck = ogerpon(0);
    stuck.effects = [{ kind: 'cantRetreat', source: 'Test', from: 0, until: 99 }];
    const state = board(stuck, [venusaur(9)], 10);
    expect(wanted(state)).toEqual({ active: 5, 0: 4 });
    expect(solarTargets(state, 'bot').retreatTo).toBeNull();
    const asleep = ogerpon(0);
    asleep.status = ['Asleep'];
    expect(wanted(board(asleep, [venusaur(9)], 10))).toEqual({ active: 0, 0: 9 });
  });

  it('moves the Energy off an Active Venusaur that Scoop Up Cyclone takes back', () => {
    // 80 HP left against Mega Brave: Venusaur goes back to the hand, and Tapu Bulu (Wood Hammer's 220) takes it all.
    for (const lucarioDamage of [12, 0]) {
      const state = board(
        venusaur(4, 30),
        [makeMon(cardNamed('Tapu Bulu'), { energyCards: grass(2) })],
        lucarioDamage,
        [SCOOP],
      );
      expect(wanted(state)).toEqual({ active: 0, 0: 6 });
      expect(solarTargets(state, 'bot')).toMatchObject({ scoop: 'active', retreatTo: null });
    }
  });

  it('keeps the Energy spread when Venusaur could be Knocked Out in one hit', () => {
    // No Knock Out: Venusaur attacks with Jungle Dump's 4, the rest goes evenly to the Ogerpon (1 + 2, 0 + 3).
    expect(
      wanted(against("Ethan's Typhlosion", board(venusaur(9), [ogerpon(1), ogerpon(0)]))),
    ).toEqual({ active: 4, 0: 3, 1: 3 });
    // An Active Ogerpon Knocks Out with 7; Tapu Bulu holds the rest, not the Benched Venusaur.
    const bulu = makeMon(cardNamed('Tapu Bulu'), { energyCards: grass(1) });
    expect(
      wanted(against("Rocket's Honchkrow", board(ogerpon(0), [venusaur(9), bulu], 6))),
    ).toEqual({ active: 7, 0: 0, 1: 3 });
    // No Knock Out (Ogerpon's best is 30 + 30 × 9): the Active Ogerpon attacks rather than Venusaur coming up.
    const exposed = against("Rocket's Honchkrow", board(ogerpon(0), [venusaur(7)]));
    expect(wanted(exposed)).toEqual({ active: 3, 0: 4 });
    expect(solarTargets(exposed, 'bot').retreatTo).toBeNull();
  });

  it('reads Mega Froslass ex and Mega Rayquaza ex as one hit once they reach Venusaur', () => {
    const spread = { active: 4, 0: 3, 1: 3 };
    const banked = { active: 10, 0: 0, 1: 0 };
    const venusaurFirst = (deck: string, theirs: PokemonInPlay, hand: number) => {
      // (Tapu Bulu: the old spread for a Venusaur in danger holds Ogerpon only, this one every attacker.)
      const bulu = makeMon(cardNamed('Tapu Bulu'));
      const state = against(deck, board(venusaur(9), [ogerpon(1), bulu], 0, grass(hand)));
      state.players.player.bench = [theirs];
      return wanted(state);
    };
    // Resentful Refrain does 50 for each card in the bot's hand: 8 cards take Venusaur's 380, 7 don't.
    const snorunt = makeMon(cardNamed('Snorunt'));
    expect(venusaurFirst('Mega Lopunny', snorunt, 8)).toEqual(spread);
    expect(venusaurFirst('Mega Lopunny', snorunt, 7)).toEqual(banked);
    // Storm Emerald does 50 for each [R] and [L] Energy: 5 in play and 3 more next turn take it, 3 don't.
    const rayquaza = (n: number) =>
      makeMon(cardNamed('Mega Rayquaza ex'), { energyCards: Array(n).fill(FIRE) });
    expect(venusaurFirst('Mega Rayquaza', rayquaza(5), 0)).toEqual(spread);
    expect(venusaurFirst('Mega Rayquaza', rayquaza(3), 0)).toEqual(banked);
  });
});
