import { describe, expect, it } from 'vitest';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction, type Action } from '../engine/actions';
import { advanceTo, mainState, makeMon, withActive, withBench, withHand } from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction } from './bot';
import { holds } from './conditions';
import { bestLine } from './koPlan';
import { nZoroark } from './strategy/nZoroark';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const DARK = CARD_LIST.find((c) => c.name === 'Darkness Energy' && c.subtypes?.includes('Basic'))!.id;
const mon = (name: string, energy = 0) => makeMon(named(name), { energyCards: Array(energy).fill(DARK) });
const target = (hp: number): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    type: 'Colorless',
    prizeValue: 2,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    tags: undefined,
    attacks: [],
  } as CardDef);

/** The bot's turn, N Zoroark: a Zoroark ex locked by last turn's Rampaging Thunder, Zekrom and Pecharunt ex behind. */
function locked(hand: string[] = []): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'N Zoroark' };
  const zoroark = mon("N's Zoroark ex", 2);
  zoroark.effects = [
    { kind: 'cantAttack', source: 'Rampaging Thunder', from: state.turnNumber, until: state.turnNumber },
  ];
  state = withActive(state, 'bot', zoroark);
  state = withBench(state, 'bot', [mon("N's Zekrom"), mon('Pecharunt ex')]);
  state = withHand(state, 'bot', hand);
  state = withActive(state, 'player', target(240));
  return withBench(state, 'player', [target(100)]);
}

/** Follows the bot until it attacks (or 20 moves), returning the actions taken. */
function play(state: GameState): { moves: Action[]; state: GameState } {
  const moves: Action[] = [];
  for (let i = 0; i < 20 && state.turn === 'bot'; i += 1) {
    const action = chooseAction(state, 'bot');
    moves.push(action);
    const next = applyAction(state, action);
    expect(next).not.toBe(state);
    state = next;
    if (action.type === 'Attack') break;
  }
  return { moves, state };
}

describe("N's Zoroark plan", () => {
  it("resets Rampaging Thunder's lock: N's Castle, retreat, then Subjugating Chains brings the Zoroark back", () => {
    const castle = named("N's Castle").id;
    const line = bestLine(locked([castle]), 'bot');
    expect(line?.prizes).toBe(2);
    expect(line?.steps.map((s) => s.type)).toEqual(['UseTrainer', 'Retreat', 'UseAbility']);
    const { moves, state } = play(locked([castle]));
    expect(moves.at(-1)?.type).toBe('Attack');
    expect(CARD_DB[state.players.bot.active!.card.id].name).toBe("N's Zoroark ex");
    expect(state.log).toContain("N's Zoroark ex is now Poisoned.");
  });

  it("without N's Castle, doesn't pay the Zoroark's Energy away to retreat", () => {
    // Retreating would discard the 2 Energy Night Joker needs: no Knock Out this turn.
    expect(bestLine(locked(), 'bot')).toBeNull();
  });

  describe("the opponent's Stadium", () => {
    const withStadium = (name: string, owner: 'player' | 'bot') => {
      const state = locked([named("N's Castle").id]);
      state.stadium = named(name).id;
      state.stadiumOwner = owner;
      return state;
    };
    const castleBanned = (state: GameState) =>
      nZoroark.uses!.some(
        (rule) => rule.card === "N's Castle" && rule.use === 'never' && holds(state, 'bot', nZoroark, rule.when),
      );

    it('is kept when it does nothing to this deck, even for the Thunder reset', () => {
      const state = withStadium('Gravity Mountain', 'player');
      expect(castleBanned(state)).toBe(true);
      expect(bestLine(state, 'bot')).toBeNull();
    });

    it('is replaced when it is harmful', () => {
      const state = withStadium('Legendary Pyroduct', 'player');
      expect(castleBanned(state)).toBe(false);
      expect(bestLine(state, 'bot')?.steps[0]).toMatchObject({ type: 'UseTrainer' });
    });

    it('of our own is no reason to hold back', () => {
      expect(castleBanned(withStadium('Gravity Mountain', 'bot'))).toBe(false);
    });
  });

  it("powers Munkidori to win the Budew duel: Itchy Pollen's damage moves onto their Budew", () => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark' };
    state = withActive(state, 'bot', makeMon(named('Budew'), { damageCounters: 2 }));
    state = withBench(state, 'bot', [mon('Munkidori'), mon("N's Zorua")]);
    state = withHand(state, 'bot', [DARK]);
    state = withActive(state, 'player', makeMon(named('Budew')));
    state = withBench(state, 'player', [target(100)]);
    const { state: after } = play(state);
    expect(after.players.bot.bench[0].energyCards).toEqual([DARK]);
    // Adrena-Brain's 20 and Itchy Pollen's 10 Knock Out their Budew (30 HP): ours wins the duel.
    expect(after.players.player.discard.map((id) => CARD_DB[id].name)).toContain('Budew');
    expect(after.players.bot.active!.damageCounters).toBe(0);
  });

  describe('Ultra Ball on turn 2', () => {
    /** Our turn 2 (game turn 3, going first), a Zorua waiting, Zoroark ex, Meowth ex and Lillie's in the deck. */
    const turnTwo = (hand: string[]) => {
      let state = structuredClone(advanceTo(mainState('bot'), 3));
      while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
      state.deckNames = { bot: 'N Zoroark' };
      state = withActive(state, 'bot', mon("N's Zorua"));
      state = withBench(state, 'bot', [mon("N's Zorua")]);
      state = withHand(state, 'bot', hand);
      state.players.bot.deck = [
        named("N's Zoroark ex").id,
        named('Meowth ex').id,
        named("Lillie's Determination").id,
        DARK,
        DARK,
      ];
      return withActive(state, 'player', target(300));
    };
    /** What the bot's Ultra Ball takes, following it to the search. */
    const fetched = (state: GameState): string => {
      for (let i = 0; i < 10; i += 1) {
        if (state.pendingSearch?.source === 'Ultra Ball') {
          const action = chooseAction(state, 'bot');
          if (action.type !== 'ResolveSearch') throw new Error(action.type);
          return CARD_DB[state.players.bot.deck[action.picks[0]]].name;
        }
        const next = applyAction(state, chooseAction(state, 'bot'));
        expect(next).not.toBe(state);
        state = next;
      }
      throw new Error('no Ultra Ball search');
    };
    const ball = named('Ultra Ball').id;
    const junk = named('Gravity Mountain').id;

    it('finds Meowth ex when only 1 card would be left', () => {
      expect(fetched(turnTwo([ball, junk, junk, named("N's PP Up").id]))).toBe('Meowth ex');
    });

    it('finds the Zoroark ex with a bigger hand', () => {
      const more = [named("N's PP Up").id, named("Boss's Orders").id, named('Binding Mochi').id];
      expect(fetched(turnTwo([ball, junk, junk, ...more]))).toBe("N's Zoroark ex");
    });
  });
});
