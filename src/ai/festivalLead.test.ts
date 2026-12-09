import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
import { CARD_DB, CARD_LIST } from '../cards/data';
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
import type { CardDef, GameState } from '../engine/types';
import { applyAction } from '../engine/actions';
import { chooseAction } from './bot';
import { setSwitches } from './exp';
import { holds, matches } from './conditions';
import { festivalLead } from './strategy/festivalLead';

const grass = basicEnergyOf('Grass')!.id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};

/** Dipplin with 2 Benched Pokémon (Do the Wave: 40), and the opponent's Active and Bench with the HP given. */
function game(activeHp: number, benchHp: number): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(
    state,
    'player',
    makeMon(cardNamed('Dipplin', 'Do the Wave'), { energyCards: [grass] }),
  );
  state = withBench(state, 'player', [makeMon(plain), makeMon(plain)]);
  state = withActive(state, 'bot', makeMon({ ...plain, hp: activeHp }));
  return withBench(state, 'bot', [makeMon({ ...plain, hp: benchHp })]);
}
const adds = (state: GameState) => holds(state, 'player', festivalLead, { secondAttackAdds: true });

describe('Festival Lead bot', () => {
  it('tells the two Applin printings apart by their attack', () => {
    const applins = CARD_LIST.filter((c) => c.name === 'Applin' && c.attacks?.length);
    const finder = applins.filter((c) => matches(festivalLead, { attack: 'Find a Friend' }, c.id));
    expect(finder.length).toBeGreaterThan(0);
    expect(finder.every((c) => c.attacks!.some((a) => a.name === 'Find a Friend'))).toBe(true);
    expect(finder.length).toBeLessThan(applins.length);
    expect(matches(festivalLead, { attack: 'Find a Friend' }, cardNamed('Grookey').id)).toBe(false);
    expect(CARD_DB[finder[0].id].name).toBe('Applin');
  });

  it('a second attack counts only when it adds a Prize', () => {
    expect(adds(game(80, 990))).toBe(true); // two hits of 40 Knock Out the Active
    expect(adds(game(990, 990))).toBe(false); // neither does
    expect(adds(game(40, 990))).toBe(false); // the Knock Out, then 40 into a sturdy promoted Pokémon
    expect(adds(game(40, 30))).toBe(true); // the Knock Out, then the Benched Pokémon can be taken too
  });

  it('benches Basics from the hand only as far as Do the Wave needs for the Knock Out', () => {
    // 60 HP and 1 Benched Pokémon (20): two Rellor from the hand (held off the Bench otherwise) make 60; the others stay in hand.
    let state = game(60, 990);
    state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
    state = withBench(state, 'player', [makeMon(plain)]);
    state = withHand(state, 'player', Array(4).fill(cardNamed('Rellor').id));
    let attacked = false;
    for (let i = 0; i < 12 && !attacked; i++) {
      const action = chooseAction(state, 'player');
      attacked = action.type === 'Attack';
      state = applyAction(state, action);
    }
    expect(attacked).toBe(true);
    expect(state.players.player.bench.length).toBe(3);
    expect(state.players.player.hand.filter((id) => id === cardNamed('Rellor').id).length).toBe(2);
    expect(
      state.players.bot.active?.card.id === undefined ||
        state.phase !== 'main' ||
        state.players.bot.active.damageCounters > 0,
    ).toBe(true);
  });

  it("empties the hand with Ultra Ball (taking nothing) so Gladion's Final Battle is the last card", () => {
    // 120 HP: Do the Wave's 40 and Gladion's +80. Hand: Gladion's, Ultra Ball and two cards that can't be played.
    let state = game(120, 990);
    state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
    const [gladion, ultra, boss] = ["Gladion's Final Battle", 'Ultra Ball', "Boss's Orders"].map(
      (name) => cardNamed(name).id,
    );
    state = withHand(state, 'player', [gladion, ultra, boss, boss]);
    const before = state.players.player.deck.length;
    let attacked = false;
    for (let i = 0; i < 12 && !attacked; i++) {
      const action = chooseAction(state, 'player');
      attacked = action.type === 'Attack';
      state = applyAction(state, action);
    }
    expect(attacked).toBe(true);
    expect(state.log.some((line) => line.includes("Gladion's Final Battle"))).toBe(true);
    expect(state.players.player.deck.length).toBe(before); // Ultra Ball found nothing
    expect(state.players.player.prizes.length).toBe(5); // the Knock Out
  });

  describe("Gladion's Final Battle and Boom Boom Groove", () => {
    const [gladion, ultra, box, boss, grass2] = [
      "Gladion's Final Battle",
      'Ultra Ball',
      'Secret Box',
      "Boss's Orders",
      'Grass Energy',
    ].map((name) => cardNamed(name).id);
    /** 120 HP, Dipplin Active, a Thwackey on the Bench for Groove, the given hand and deck cards on top. */
    function board(hand: string[], onTop: string[] = []): GameState {
      let state = game(120, 990);
      state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
      state = withBench(state, 'player', [makeMon(cardNamed('Thwackey', 'Beat')), makeMon(plain)]);
      state = withHand(state, 'player', hand);
      state.players.player.deck = [...onTop, ...state.players.player.deck];
      return state;
    }
    /** The bot's moves until it attacks: the kinds of move, with Groove and Gladion's named. */
    function turn(state: GameState): { moves: string[]; end: GameState } {
      const moves: string[] = [];
      for (let i = 0; i < 20; i++) {
        const action = chooseAction(state, 'player');
        if (action.type === 'UseAbility') moves.push('Groove');
        if (action.type === 'UseTrainer') moves.push(CARD_DB[action.cardId].name);
        if (action.type === 'Attack') {
          moves.push('Attack');
          return { moves, end: applyAction(state, action) };
        }
        const next = applyAction(state, action);
        if (next === state) break;
        state = next;
      }
      return { moves, end: state };
    }
    const withSwitch = (on: boolean, run: () => void) => {
      const before = setSwitches(on ? ['festivalGrooveAfterGladion'] : []);
      try {
        run();
      } finally {
        setSwitches(before);
      }
    };

    it("with the switch on, Groove waits for Gladion's; off, it goes first and the hand stays too big", () => {
      const start = board([gladion, ultra, boss, boss]);
      withSwitch(true, () => {
        const { moves, end } = turn(start);
        expect(moves.indexOf("Gladion's Final Battle")).toBeGreaterThanOrEqual(0);
        expect(moves.indexOf('Groove')).toBeGreaterThan(moves.indexOf("Gladion's Final Battle"));
        expect(end.players.player.prizes.length).toBe(5);
      });
      withSwitch(false, () => {
        const { moves } = turn(start);
        expect(moves.indexOf('Groove')).toBeGreaterThanOrEqual(0);
        expect(moves.indexOf('Groove')).toBeLessThan(moves.indexOf("Gladion's Final Battle"));
      });
    });

    it('Groove finds the Ultra Ball or Secret Box that trims the hand', () =>
      eachRow(
        [
          { hand: [gladion, boss, boss], found: ultra, outlet: 'Ultra Ball' },
          { hand: [gladion, boss, boss, boss], found: box, outlet: 'Secret Box' },
        ],
        ({ hand, found, outlet }) => {
          withSwitch(true, () => {
            const { moves, end } = turn(board(hand, [found, grass2]));
            expect(moves.slice(0, 3)).toEqual(['Groove', outlet, "Gladion's Final Battle"]);
            expect(end.players.player.prizes.length).toBe(5);
          });
        },
      ));

    it("Secret Box fetches Gladion's (and Groove finds the Secret Box for it), so the chain starts without it", () =>
      eachRow(
        [
          { hand: [box, boss, boss, boss], top: [gladion, grass2], moves: ['Secret Box'] },
          {
            hand: [boss, boss, boss],
            top: [box, gladion, grass2],
            moves: ['Groove', 'Secret Box'],
          },
        ],
        ({ hand, top, moves }) => {
          withSwitch(true, () => {
            const { moves: made, end } = turn(board(hand, top));
            // (Groove may run after Gladion's, before the attack.)
            expect(made.slice(0, moves.length + 1)).toEqual([...moves, "Gladion's Final Battle"]);
            expect(made.at(-1)).toBe('Attack');
            expect(end.players.player.prizes.length).toBe(5);
          });
        },
      ));

    it("Secret Box fetches the useful cards along with Gladion's, all played out before it", () => {
      // An ex with 150 HP: Do the Wave 40 + Gladion's 80 + Brave Bangle 30 is exactly a Knock Out.
      const [bangle, poffin, grounds] = [
        'Brave Bangle',
        'Buddy-Buddy Poffin',
        'Festival Grounds',
      ].map((name) => cardNamed(name).id);
      const start = board([box, boss, boss, boss], [gladion, bangle, poffin, grounds]);
      const ex = CARD_LIST.find(
        (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && c.tags?.includes('ex'),
      )!;
      start.players.bot.active = makeMon({
        ...ex,
        hp: 150,
        weakness: undefined,
        resistance: undefined,
        abilities: undefined,
      });
      withSwitch(true, () => {
        const { moves, end } = turn(start);
        console.log(
          'MOVES',
          moves,
          end.players.player.hand.map((id) => CARD_DB[id].name),
          end.players.player.bench.length,
          end.stadium,
        );
        expect(moves[0]).toBe('Secret Box');
        expect(moves.indexOf("Gladion's Final Battle")).toBeGreaterThan(
          moves.indexOf('Buddy-Buddy Poffin'),
        );
        expect(moves.at(-1)).toBe('Attack');
        expect(end.players.player.active!.tools.map((id) => CARD_DB[id].name)).toContain(
          'Brave Bangle',
        );
        expect(end.players.player.prizes.length).toBe(4); // an ex: 2 Prizes
      });
    });
  });

  it('reads a Prized Shaymin by elimination: not in hand, play, deck or discard pile, so Rabsca shields instead', () => {
    const shaymin = cardNamed('Shaymin').id;
    const rabsca = festivalLead.board!.find((piece) => piece.card === 'Rabsca')!.when;
    const at = (zone: 'deck' | 'prizes' | 'discard' | 'hand') => {
      const state = game(990, 990);
      state.deckNames = { player: 'Festival Lead', bot: 'Mega Excadrill' };
      for (const key of ['deck', 'prizes', 'discard', 'hand'] as const) {
        state.players.player[key] = state.players.player[key].filter((id) => id !== shaymin);
      }
      state.players.player[zone].push(shaymin);
      return holds(state, 'player', festivalLead, rabsca);
    };
    expect(at('prizes')).toBe(true);
    expect(['deck', 'discard', 'hand'].map((zone) => at(zone as 'deck'))).toEqual([
      false,
      false,
      false,
    ]);
  });
});
