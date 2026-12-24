import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction, canPlayTrainer, type Action } from '../engine/actions';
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
import { holds } from './conditions';
import { bestLine } from './koPlan';
import { wantedSwap } from './moves';
import { nZoroark } from './strategy/nZoroark';
import { eachRow } from '../eachRow';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const DARK = CARD_LIST.find(
  (c) => c.name === 'Darkness Energy' && c.subtypes?.includes('Basic'),
)!.id;
const mon = (name: string, energy = 0) =>
  makeMon(named(name), { energyCards: Array(energy).fill(DARK) });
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
    {
      kind: 'cantAttack',
      source: 'Rampaging Thunder',
      from: state.turnNumber,
      until: state.turnNumber,
    },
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
  it('leaves a charged Zoroark ex on the Bench while it has nothing for Night Joker to copy', () => {
    const state = withBench(withActive(locked(), 'bot', mon('Munkidori')), 'bot', [
      mon("N's Zoroark ex", 2),
      mon('Pecharunt ex'),
    ]);
    expect(wantedSwap(state, 'bot', nZoroark)).toBeNull();
  });

  it("charges a Benched Zoroark ex with N's PP Up and the turn's Energy to get past the lock", () => {
    let state = locked([named("N's PP Up").id, DARK]);
    state = withBench(state, 'bot', [mon("N's Zoroark ex"), mon("N's Zekrom")]);
    state.players.bot.discard = [DARK];
    expect(play(state).moves.at(-1)?.type).toBe('Attack');
  });

  it('attacks from the Bench with Janine, the turn’s Energy and Subjugating Chains, no retreat paid', () => {
    let state = locked([named("Janine's Secret Art").id, DARK]);
    state = withActive(state, 'bot', mon("N's Zekrom"));
    state = withBench(state, 'bot', [mon("N's Zoroark ex"), mon('Pecharunt ex')]);
    state.players.bot.deck = [DARK, ...state.players.bot.deck];
    expect(play(state).moves.at(-1)?.type).toBe('Attack');
  });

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

  it('with the Active locked and no Knock Out, readies the next Zoroark ex and brings it in with Chains', () => {
    // Against a 400 HP Active nothing Knocks Out: the turn's Energy goes to the Benched Zoroark ex (not Pecharunt
    // or Munkidori), and Subjugating Chains swaps it in for free to attack.
    let state = locked([DARK]);
    state = withBench(state, 'bot', [
      mon("N's Zekrom"),
      mon('Pecharunt ex'),
      mon("N's Zoroark ex", 1),
    ]);
    state = withActive(state, 'player', target(400));
    state.players.bot.deck = state.players.bot.deck.slice(0, 4); // (Below Trade's floor: no draws in the way.)
    const { moves, state: after } = play(state);
    expect(moves.find((m) => m.type === 'AttachEnergy')).toMatchObject({ target: 2 });
    expect(moves.some((m) => m.type === 'UseAbility')).toBe(true);
    expect(moves.at(-1)?.type).toBe('Attack');
    expect(after.players.bot.active!.effects ?? []).not.toContainEqual(
      expect.objectContaining({ kind: 'cantAttack' }),
    );
  });

  it("Secret Box goes first during setup, then Poffin and N's Castle", () =>
    eachRow(
      [
        ['going first', 'bot', 'Cyrano'],
        ['going second', 'player', "Lillie's Determination"],
      ] as const,
      (_, firstPlayer, supporter) => {
        let state = structuredClone(advanceTo(mainState('bot'), 3));
        while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
        state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
        state.firstPlayer = firstPlayer;
        state = withActive(state, 'bot', mon("N's Zorua"));
        state = withBench(state, 'bot', []);
        const ids = (names: string[]) => names.map((n) => named(n).id);
        // (A hand it would otherwise keep: Secret Box still goes first.)
        state = withHand(
          state,
          'bot',
          ids(['Secret Box', "Boss's Orders", 'Judge', 'Night Stretcher']),
        );
        state.players.bot.deck = ids([
          'Cyrano',
          "Lillie's Determination",
          'Ultra Ball',
          'Buddy-Buddy Poffin',
          'Poké Pad',
          'Binding Mochi',
          "N's Castle",
          'Gravity Mountain',
          "N's Zoroark ex",
          "N's Zorua",
          'Budew',
        ]);
        const first = chooseAction(state, 'bot');
        expect(first.type === 'UseTrainer' && CARD_DB[first.cardId].name).toBe('Secret Box');
        let next = applyAction(state, first);
        while (next.pendingChoice) next = applyAction(next, chooseAction(next, 'bot'));
        const search = chooseAction(next, 'bot');
        const got =
          search.type === 'ResolveSearch'
            ? search.picks.map((i) => CARD_DB[next.players.bot.deck[i]].name)
            : [];
        expect(got).toEqual(
          expect.arrayContaining(['Buddy-Buddy Poffin', supporter, "N's Castle"]),
        );
      },
    ));

  it('Secret Box in the mid game against Dragapult fetches the one-hit Knock Out pieces', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 7));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
    state = withActive(state, 'bot', mon("N's Zoroark ex", 2));
    state = withBench(state, 'bot', [
      mon("N's Zekrom"),
      mon("N's Zoroark ex"),
      mon("N's Zoroark ex"),
    ]);
    const ids = (names: string[]) => names.map((n) => named(n).id);
    state = withHand(
      state,
      'bot',
      ids(['Secret Box', 'Ultra Ball', 'Night Stretcher', 'Buddy-Buddy Poffin']),
    );
    state.players.bot.deck = ids([
      'Cyrano',
      "Lillie's Determination",
      "Black Belt's Training",
      'Poké Pad',
      'Binding Mochi',
      "N's Castle",
      'Gravity Mountain',
      "N's Zorua",
      'Budew',
    ]);
    state = withActive(state, 'player', makeMon(named('Dragapult ex')));
    let next = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: named('Secret Box').id,
    });
    while (next.pendingChoice) next = applyAction(next, chooseAction(next, 'bot'));
    const search = chooseAction(next, 'bot');
    const got =
      search.type === 'ResolveSearch'
        ? search.picks.map((i) => CARD_DB[next.players.bot.deck[i]].name)
        : [];
    expect(got).toEqual(
      expect.arrayContaining(["Black Belt's Training", 'Gravity Mountain', 'Binding Mochi']),
    );
  });

  it('Night Stretcher waits: not for a Pecharunt ex the board already has', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 3));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
    state = withActive(state, 'bot', mon("N's Zoroark ex", 2));
    state = withBench(state, 'bot', [mon('Pecharunt ex'), mon("N's Zorua"), mon("N's Zorua")]);
    state = withHand(state, 'bot', [named('Night Stretcher').id]);
    state.players.bot.discard = [named('Pecharunt ex').id];
    state.players.bot.deck = state.players.bot.deck.slice(0, 4); // (No Trade draws in the way.)
    const { moves } = play(state);
    expect(
      moves.some((m) => m.type === 'UseTrainer' && CARD_DB[m.cardId].name === 'Night Stretcher'),
    ).toBe(false);
  });

  it("Cyrano takes as many N's Zoroark ex as there are Zorua in play", () =>
    eachRow(
      [
        [1, 1],
        [3, 3],
      ],
      (zorua, taken) => {
        let state = structuredClone(advanceTo(mainState('bot'), 3));
        while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
        state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
        state = withActive(state, 'bot', mon("N's Zorua", 1));
        // (And a Budew: a lone Active would take a Basic first.)
        state = withBench(state, 'bot', [
          ...Array.from({ length: zorua - 1 }, () => mon("N's Zorua")),
          mon('Budew'),
        ]);
        const ids = (names: string[]) => names.map((n) => named(n).id);
        state = withHand(state, 'bot', ids(['Cyrano']));
        state.players.bot.deck = ids([
          "N's Zoroark ex",
          "N's Zoroark ex",
          "N's Zoroark ex",
          'Pecharunt ex',
          'Pecharunt ex',
          'Fezandipiti ex',
          'Budew',
        ]);
        let next = applyAction(state, {
          type: 'UseTrainer',
          player: 'bot',
          cardId: named('Cyrano').id,
        });
        while (next.pendingChoice) next = applyAction(next, chooseAction(next, 'bot'));
        const search = chooseAction(next, 'bot');
        const got =
          search.type === 'ResolveSearch'
            ? search.picks.map((i) => CARD_DB[next.players.bot.deck[i]].name)
            : [];
        expect(got.filter((name) => name === "N's Zoroark ex")).toHaveLength(taken);
      },
    ));

  it('Cyrano waits for Buddy-Buddy Poffin, so it counts the Zorua it brings', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 3));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
    state = withActive(state, 'bot', mon("N's Zorua", 1));
    state = withBench(state, 'bot', []);
    const ids = (names: string[]) => names.map((n) => named(n).id);
    state = withHand(state, 'bot', ids(['Cyrano', 'Buddy-Buddy Poffin']));
    state.players.bot.deck = ids([
      "N's Zorua",
      "N's Zorua",
      "N's Zoroark ex",
      "N's Zoroark ex",
      "N's Zoroark ex",
    ]);
    const { moves } = play(state);
    const names = moves.flatMap((m) => (m.type === 'UseTrainer' ? [CARD_DB[m.cardId].name] : []));
    expect(names.indexOf('Buddy-Buddy Poffin')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Buddy-Buddy Poffin')).toBeLessThan(names.indexOf('Cyrano'));
  });

  it("Meowth ex with 2 Zorua on the Bench fetches Cyrano, else Lillie's", () =>
    eachRow(
      [
        ['Cyrano in the deck', ['Cyrano', "Lillie's Determination", "Boss's Orders"], 'Cyrano'],
        ['no Cyrano left', ["Lillie's Determination", "Boss's Orders"], "Lillie's Determination"],
      ],
      (_, supporters, wanted) => {
        let state = structuredClone(advanceTo(mainState('bot'), 3));
        while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
        state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
        state = withActive(state, 'bot', mon('Budew'));
        state = withBench(state, 'bot', [mon("N's Zorua"), mon("N's Zorua")]);
        const ids = (names: string[]) => names.map((n) => named(n).id);
        state = withHand(state, 'bot', ids(['Meowth ex']));
        state.players.bot.deck = ids([
          ...supporters,
          "N's Zoroark ex",
          "N's Zoroark ex",
          "N's Zekrom",
          'Darkness Energy',
        ]);
        let next = applyAction(state, {
          type: 'PlayBasicToBench',
          player: 'bot',
          cardId: named('Meowth ex').id,
        });
        // (Last-Ditch Catch: the bot uses it once Meowth ex is on the Bench.)
        for (let i = 0; i < 5 && !next.pendingSearch; i += 1)
          next = applyAction(next, chooseAction(next, 'bot'));
        expect(next.pendingSearch?.source).toBe('Last-Ditch Catch');
        const search = chooseAction(next, 'bot');
        const got =
          search.type === 'ResolveSearch'
            ? search.picks.map((i) => CARD_DB[next.players.bot.deck[i]].name)
            : [];
        expect(got).toEqual([wanted]);
      },
    ));

  describe("the opponent's Stadium", () => {
    const withStadium = (name: string, owner: 'player' | 'bot') => {
      const state = locked([named("N's Castle").id]);
      state.stadium = named(name).id;
      state.stadiumOwner = owner;
      return state;
    };
    const castleBanned = (state: GameState) =>
      nZoroark.uses!.some(
        (rule) =>
          rule.card === "N's Castle" &&
          rule.use === 'never' &&
          holds(state, 'bot', nZoroark, rule.when),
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

  describe('Night Joker', () => {
    const ready = (bench: PokemonInPlay[], hand: string[] = []) => {
      let state = structuredClone(advanceTo(mainState('bot'), 5));
      while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
      state.deckNames = { bot: 'N Zoroark' };
      state = withActive(state, 'bot', mon("N's Zoroark ex", 2));
      state = withBench(state, 'bot', bench);
      state = withHand(state, 'bot', hand);
      return withActive(state, 'player', target(300));
    };

    it('never copies Scratch: with only a Zorua on the Bench, no attack', () => {
      const { moves } = play(ready([mon("N's Zorua")]));
      expect(moves.some((m) => m.type === 'Attack')).toBe(false);
    });

    it('benches the Zekrom from the hand first, then copies Rampaging Thunder', () => {
      const junk = named('Gravity Mountain').id;
      const { moves, state: attacked } = play(
        ready([mon("N's Zorua")], [named("N's Zekrom").id, junk, junk, junk]),
      );
      expect(moves.at(-1)?.type).toBe('Attack');
      // The copy is chosen next.
      const state = applyAction(attacked, chooseAction(attacked, 'bot'));
      expect(state.log).toContain("N's Zoroark ex used Rampaging Thunder for 250 damage.");
    });
  });

  it("N's PP Up powers a Zoroark ex, never the Zekrom it copies", () => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark' };
    state = withActive(state, 'bot', mon('Budew'));
    state = withBench(state, 'bot', [mon("N's Zekrom"), mon("N's Zoroark ex", 1)]);
    state = withHand(state, 'bot', [named("N's PP Up").id]);
    state.players.bot.discard = [DARK];
    state = withActive(state, 'player', target(300));
    let after = applyAction(state, {
      type: 'UseTrainer',
      player: 'bot',
      cardId: named("N's PP Up").id,
    });
    while (after.pendingChoice) after = applyAction(after, chooseAction(after, 'bot'));
    expect(after.players.bot.bench[0].energyCards).toEqual([]);
    expect(after.players.bot.bench[1].energyCards).toEqual([DARK, DARK]);
  });
});

/** Misplay review of 48 games (2026-12-24, docs/ai/n-zoroark.md). */
describe('misplay review: what an effect goes on, and who comes up', () => {
  const PP_UP = named("N's PP Up").id;
  /** Resolves the bot's choices until none is left. */
  const settle = (state: GameState) => {
    let s = state;
    for (let i = 0; i < 20 && (s.pendingChoice || s.pendingSearch); i += 1)
      s = applyAction(s, chooseAction(s, 'bot'));
    return s;
  };
  const energy = (state: GameState) => state.players.bot.bench.map((p) => p.energyCards.length);

  it("N's PP Up: with the Knock Out set, a Zoroark ex short of Energy, not Zekrom or a full one", () => {
    const after = (bench: PokemonInPlay[]) => {
      let state = withBench(locked([PP_UP]), 'bot', bench);
      state = withActive(state, 'bot', mon("N's Zoroark ex", 2));
      state.players.bot.discard = [DARK];
      state = withActive(state, 'player', target(200));
      expect(bestLine(state, 'bot')).not.toBeNull();
      return energy(
        settle(applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: PP_UP })),
      );
    };
    const zekrom = mon("N's Zekrom");
    expect(after([zekrom, mon("N's Zoroark ex")])).toEqual([0, 1]);
    expect(after([zekrom, mon("N's Zoroark ex", 2), mon("N's Zoroark ex")])).toEqual([0, 2, 1]);
    expect(after([zekrom, mon("N's Zoroark ex"), mon("N's Zoroark ex", 1)])).toEqual([0, 0, 2]);
    expect(after([zekrom, mon("N's Zoroark ex", 2), mon("N's Zorua")])).toEqual([0, 2, 1]);
  });

  it('an Energy turns Adrena-Brain on for a Prize, before a Benched Zoroark ex', () => {
    const attach = (theirs: PokemonInPlay) => {
      let state = withActive(locked([DARK]), 'bot', {
        ...mon("N's Zoroark ex"),
        damageCounters: 4,
      });
      state = withBench(state, 'bot', [mon("N's Zoroark ex"), mon('Munkidori')]);
      state.players.bot.deck = Array(20).fill(DARK);
      state = withActive(state, 'player', target(300));
      state = withBench(state, 'player', [theirs]);
      for (let i = 0; i < 10; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'AttachEnergy')
          return action.target === 'active'
            ? 'active'
            : state.players.bot.bench[action.target].card.name;
        if (action.type === 'EndTurn') return null;
        state = applyAction(state, action);
      }
      return null;
    };
    expect(attach(mon('Budew'))).toBe('Munkidori');
    expect(attach(target(40))).not.toBe('Munkidori');
  });

  it("the only N's Zekrom isn't sent up to fall while a Munkidori can", () => {
    const promoted = (bench: PokemonInPlay[]) => {
      const state = withBench(locked(), 'bot', bench);
      state.deckNames = { bot: 'N Zoroark', player: 'Mega Lucario' };
      state.players.bot.deck = [...state.players.bot.deck, named("N's Zekrom").id];
      state.players.bot.active = null;
      state.phase = 'promotion';
      state.pendingPromotions = ['bot'];
      state.turn = 'player';
      const action = chooseAction(state, 'bot');
      return action.type === 'Promote' && state.players.bot.bench[action.benchIndex].card.name;
    };
    expect(promoted([mon("N's Zekrom"), mon('Munkidori'), mon("N's Zoroark ex")])).toBe(
      'Munkidori',
    );
    expect(promoted([mon("N's Zekrom"), mon('Pecharunt ex'), mon("N's Zoroark ex")])).toBe(
      "N's Zekrom",
    );
  });

  it('Subjugating Chains brings in the one whose Knock Out costs least, not the first', () => {
    // (With N's Castle the empty one could retreat for the ready one: the same Knock Out, a detour.)
    const state = { ...locked([DARK]), stadium: named("N's Castle").id };
    state.players.bot.bench = [
      mon("N's Zoroark ex"),
      mon("N's Zoroark ex", 2),
      mon("N's Zekrom"),
      mon('Pecharunt ex'),
    ];
    const chains = applyAction(state, {
      type: 'UseAbility',
      player: 'bot',
      target: 3,
      abilityIndex: 0,
    });
    expect(chains.pendingChoice?.handler).toBe('subjugatingChains');
    const next = applyAction(chains, chooseAction(chains, 'bot'));
    expect(next.players.bot.active?.energyCards).toHaveLength(2);
  });

  it("Janine's Secret Art gives its second Energy too when one makes the Knock Out", () => {
    let state = locked([named("Janine's Secret Art").id]);
    state = withBench(state, 'bot', [
      mon("N's Zoroark ex", 1),
      mon("N's Zoroark ex"),
      mon("N's Zekrom"),
      mon('Pecharunt ex'),
    ]);
    state.players.bot.deck = [DARK, DARK, DARK, ...state.players.bot.deck];
    const after = settle(
      applyAction(state, {
        type: 'UseTrainer',
        player: 'bot',
        cardId: named("Janine's Secret Art").id,
      }),
    );
    expect(energy(after)).toEqual([2, 1, 0, 0]);
  });
});

describe('the user: two Zoroark ex are crucial, so Meowth ex falls before one of the first two Zorua', () => {
  /** Meowth ex Active with the Energy to retreat, against a Honchkrow that Knocks Out anything next turn. */
  const setup = (bench: PokemonInPlay[], theirPrizes = 5, hand: string[] = []) => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: "Rocket's Honchkrow" };
    state = withActive(state, 'bot', mon('Meowth ex', 1));
    state = withBench(state, 'bot', bench);
    state = withHand(state, 'bot', hand.map((n) => named(n).id));
    state.players.player.prizes = state.players.player.prizes.slice(0, theirPrizes);
    return withActive(state, 'player', mon("Team Rocket's Honchkrow"));
  };
  const zorua = () => mon("N's Zorua");
  const hides = (state: GameState) => chooseAction(state, 'bot').type === 'Retreat';

  it('hides behind a third line only, or to save the last Prizes', () => {
    expect(hides(setup([zorua(), zorua()]))).toBe(false);
    expect(hides(setup([zorua(), mon("N's Zoroark ex")]))).toBe(false);
    expect(hides(setup([zorua(), zorua(), zorua()]))).toBe(true);
    expect(hides(setup([zorua(), zorua()], 2))).toBe(true);
  });

  it('promotes Meowth ex, unless the Zorua evolves next turn or Meowth ex would lose the game', () => {
    const promoted = (theirPrizes: number, hand: string[]) => {
      const state = setup([zorua(), zorua(), mon('Meowth ex')], theirPrizes, hand);
      state.players.bot.active = null;
      state.phase = 'promotion';
      state.pendingPromotions = ['bot'];
      state.turn = 'player';
      const action = chooseAction(state, 'bot');
      return action.type === 'Promote' && state.players.bot.bench[action.benchIndex].card.name;
    };
    expect(promoted(5, [])).toBe('Meowth ex');
    expect(promoted(5, ["N's Zoroark ex"])).toBe("N's Zorua");
    expect(promoted(2, [])).toBe("N's Zorua");
  });

  it("holds N's PP Up with only N's Zekrom to take the Energy", () => {
    const plays = (bench: PokemonInPlay[]) => {
      const state = setup(bench, 5, ["N's PP Up"]);
      state.players.bot.discard = [DARK];
      const action = chooseAction(state, 'bot');
      return action.type === 'UseTrainer';
    };
    expect(plays([mon("N's Zekrom")])).toBe(false);
    expect(plays([mon("N's Zekrom"), mon("N's Zoroark ex", 2)])).toBe(false);
    expect(plays([mon("N's Zekrom"), zorua()])).toBe(true);
  });
});

describe("the user: a spare Stadium is played before Lillie's Determination shuffles it back", () => {
  const plays = (hand: string[], inPlay: string | null, zoroark = false, foe = "Rocket's Honchkrow") => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: foe };
    state = withActive(state, 'bot', mon("N's Zekrom"));
    state = withBench(state, 'bot', [mon("N's Zorua"), ...(zoroark ? [mon("N's Zoroark ex")] : [])]);
    state = withHand(state, 'bot', [...hand, "Lillie's Determination"].map((n) => named(n).id));
    state = withActive(state, 'player', target(300));
    if (inPlay) {
      state.stadium = named(inPlay).id;
      state.stadiumOwner = 'bot';
    }
    const names: string[] = [];
    for (let i = 0; i < 6 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      if (action.type === 'UseTrainer') names.push(CARD_DB[action.cardId].name);
      if (names.includes("Lillie's Determination")) break;
      state = applyAction(state, action);
    }
    return names;
  };

  it('one of them, and not over an N\'s Castle a Zoroark ex uses', () => {
    const both = ['Gravity Mountain', "Team Rocket's Watchtower"];
    expect(plays(both, null)).toEqual(['Gravity Mountain', "Lillie's Determination"]);
    expect(plays(both, "N's Castle")).toEqual(['Gravity Mountain', "Lillie's Determination"]);
    expect(plays(both, "N's Castle", true)).toEqual(["Lillie's Determination"]);
  });
});

describe('one-hit Knock Outs on Dragapult ex (320): Thunder 250 + 40 + 30', () => {
  const setup = (hand: string[], bench: ReturnType<typeof mon>[], mochi = false) => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark', player: 'Dragapult' };
    const z = mon("N's Zoroark ex", 2);
    if (mochi) z.tools = [named('Binding Mochi').id];
    state = withActive(state, 'bot', mochi ? mon("N's Zorua") : z);
    state = withBench(state, 'bot', [mon("N's Zekrom"), ...bench, ...(mochi ? [z] : [])]);
    state = withHand(
      state,
      'bot',
      hand.map((n) => (n === 'Darkness Energy' ? DARK : named(n).id)),
    );
    state = withActive(state, 'player', makeMon(named('Dragapult ex')));
    return state;
  };
  const hurt = (m: ReturnType<typeof mon>) => ((m.damageCounters = 3), m);
  it('finds the Knock Out in each set-up', () =>
    eachRow(
      [
        ['Black Belt + Gravity', ["Black Belt's Training", 'Gravity Mountain'], [], false],
        ['Black Belt + Adrena', ["Black Belt's Training"], ['munk'], false],
        // The Energy from hand onto a Benched Munkidori turns Adrena-Brain on (game 3 of t2, turn 8)
        ['Black Belt + Energy for Adrena', ["Black Belt's Training", 'Darkness Energy'], ['munk0'], false],
        ['Mochi(Chains) + Gravity', ['Gravity Mountain'], ['pech'], true],
        ['Mochi(Chains) + Adrena', [], ['pech', 'munk'], true],
        ['Black Belt + Mochi(Chains)', ["Black Belt's Training"], ['pech'], true],
      ],
      (_, hand, bench, mochi) => {
        const b = (bench as string[]).map((x) =>
          x.startsWith('munk') ? hurt(mon('Munkidori', x === 'munk' ? 1 : 0)) : mon('Pecharunt ex'),
        );
        const line = bestLine(setup(hand as string[], b, mochi as boolean), 'bot');
        expect(line?.prizes).toBe(2);
      },
    ));

  it('fetches Pecharunt ex with Ultra Ball for Chains, and Knocks Out', () => {
    let state = setup(['Ultra Ball', 'Fezandipiti ex', 'Budew'], [hurt(mon('Munkidori', 1))], true);
    state.players.bot.deck = [named('Pecharunt ex').id, ...state.players.bot.deck];
    expect(bestLine(state, 'bot')?.prizes).toBe(2);
    for (let i = 0; i < 30 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      state = applyAction(state, action);
      if (action.type === 'Attack') break;
    }
    while (state.pendingChoice?.player === 'bot') state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.prizes.length).toBe(4);
  });
});

describe("Janine's Secret Art", () => {
  const janine = named("Janine's Secret Art").id;
  const board = (hand: string[], energy: number, theirHp = 170) => {
    let state = structuredClone(advanceTo(mainState('bot'), 5));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark' };
    state = withActive(state, 'bot', mon("N's Zoroark ex", energy));
    state = withBench(state, 'bot', [mon("N's Zekrom"), mon('Pecharunt ex')]);
    state = withHand(state, 'bot', hand);
    state.players.bot.deck = [DARK, DARK, DARK, ...state.players.bot.deck];
    state = withActive(state, 'player', target(theirHp));
    return withBench(state, 'player', [target(100)]);
  };

  it("plays Janine's Secret Art for the Energy that lets Night Joker copy Rampaging Thunder and Knock Out", () => {
    const state = board([janine], 1);
    const line = bestLine(state, 'bot');
    expect(line?.prizes).toBe(2);
    expect(line?.steps[0]).toMatchObject({ type: 'UseTrainer', cardId: janine });
    expect(holds(state, 'bot', nZoroark, { lineUses: "Janine's Secret Art" })).toBe(true);
    const { moves } = play(state);
    expect(moves.at(-1)?.type).toBe('Attack');
    expect(moves.some((m) => m.type === 'UseTrainer' && m.cardId === janine)).toBe(true);
  });

  it('keeps Janine in hand when the deck has no Darkness Energy left, though it may be played', () => {
    const state = board([janine], 1);
    state.players.bot.deck = state.players.bot.deck.filter((id) => id !== DARK);
    expect(canPlayTrainer(state, 'bot', janine)).toBe(true);
    expect(play(state).moves.some((m) => m.type === 'UseTrainer' && m.cardId === janine)).toBe(false);
  });

  it('keeps Janine in hand when no line needs it and Energy is in hand', () => {
    const state = board([janine, DARK], 1, 700);
    expect(holds(state, 'bot', nZoroark, { lineUses: "Janine's Secret Art" })).toBe(false);
    const rule = nZoroark.uses!.find((r) => r.card === "Janine's Secret Art")!;
    expect(holds(state, 'bot', nZoroark, rule.when!)).toBe(false);
  });

  it('waits for a Zoroark ex before the Zekrom, against Dragapult too', () => {
    const rule = nZoroark.benchOnly!.find((r) => r.card === "N's Zekrom")!.when!;
    const against = (card: string) => {
      const state = withActive(board([], 2), 'bot', mon("N's Zorua", 0));
      state.deckLists = { player: [named(card).id], bot: [] };
      return state;
    };
    expect(holds(against('Dragapult ex'), 'bot', nZoroark, rule)).toBe(false);
    expect(holds(against('Mega Excadrill ex'), 'bot', nZoroark, rule)).toBe(false);
    const out = against('Dragapult ex');
    out.players.bot.bench = [mon("N's Zoroark ex", 0)];
    expect(holds(out, 'bot', nZoroark, rule)).toBe(true);
  });
});

describe('Ultra Ball for Meowth ex', () => {
  const hand = (cards: string[]) => {
    let state = structuredClone(advanceTo(mainState('bot'), 3));
    while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
    state.deckNames = { bot: 'N Zoroark' };
    state = withActive(state, 'bot', mon('Budew'));
    state = withBench(state, 'bot', []);
    state = withHand(
      state,
      'bot',
      cards.map((c) => (c === 'Energy' ? DARK : named(c).id)),
    );
    state.players.bot.deck = [
      named("N's Zorua").id,
      named('Meowth ex').id,
      named("Lillie's Determination").id,
      ...state.players.bot.deck,
    ];
    return state;
  };
  const benched = (state: GameState) => {
    for (let i = 0; i < 12 && state.turn === 'bot'; i += 1) {
      const action = chooseAction(state, 'bot');
      state = applyAction(state, action);
      if (action.type === 'EndTurn' || action.type === 'Attack') break;
    }
    return state.players.bot.bench.map((p) => p.card.name);
  };

  it("fetches Meowth ex with no Zorua and no Lillie's Determination in hand", () => {
    expect(benched(hand(['Ultra Ball', 'Cyrano', "N's PP Up", 'Energy', 'Judge']))).toContain(
      'Meowth ex',
    );
  });

  it("does not fetch Meowth ex when Lillie's Determination is already in hand", () => {
    const bench = benched(
      hand(['Ultra Ball', "Lillie's Determination", "N's PP Up", 'Energy', 'Judge']),
    );
    expect(bench).not.toContain('Meowth ex');
  });
});
