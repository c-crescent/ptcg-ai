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
import { applyAction, createInitialState } from '../engine/actions';
import { OPPONENT_DECKS } from '../opponents';
import { chooseAction, chooseSetupAction, choosePromotion } from './bot';
import { holds, matches } from './conditions';
import { festivalLead } from './strategy/festivalLead';
import { bestKoLine, koLines } from './strategy/festivalLines';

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
          let end = applyAction(state, action);
          // (Festival Lead's second attack, when Festival Grounds is out.)
          while (end.pendingConfirm?.player === 'player') {
            end = applyAction(end, chooseAction(end, 'player'));
          }
          return { moves, end };
        }
        const next = applyAction(state, action);
        if (next === state) break;
        state = next;
      }
      return { moves, end: state };
    }
    it("Groove waits for Gladion's, so the hand ends empty enough for it", () => {
      const { moves, end } = turn(board([gladion, ultra, boss, boss]));
      expect(moves.indexOf("Gladion's Final Battle")).toBeGreaterThanOrEqual(0);
      expect(moves.indexOf('Groove')).toBeGreaterThan(moves.indexOf("Gladion's Final Battle"));
      expect(end.players.player.prizes.length).toBe(5);
    });

    it('Groove finds the Ultra Ball or Secret Box that trims the hand', () =>
      eachRow(
        [
          { hand: [gladion, boss, boss], found: ultra, outlet: 'Ultra Ball' },
          { hand: [gladion, boss, boss, boss], found: box, outlet: 'Secret Box' },
        ],
        ({ hand, found, outlet }) => {
          const { moves, end } = turn(board(hand, [found, grass2]));
          expect(moves.slice(0, 3)).toEqual(['Groove', outlet, "Gladion's Final Battle"]);
          expect(end.players.player.prizes.length).toBe(5);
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
          const { moves: made, end } = turn(board(hand, top));
          // (Groove may run after Gladion's, before the attack.)
          expect(made.slice(0, moves.length + 1)).toEqual([...moves, "Gladion's Final Battle"]);
          expect(made.at(-1)).toBe('Attack');
          expect(end.players.player.prizes.length).toBe(5);
        },
      ));

    it("Secret Box fetches the useful cards along with Gladion's, all played out before it", () => {
      // An ex with 150 HP: Do the Wave 40 + Gladion's 80 + Brave Bangle 30 is exactly a Knock Out. (Once Poffin has filled the Bench
      // and Festival Grounds is out, two hits get there without Gladion's, which then stays in hand.)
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
      const { moves, end } = turn(start);
      expect(moves[0]).toBe('Secret Box');
      expect(moves).toEqual(expect.arrayContaining(['Festival Grounds', 'Buddy-Buddy Poffin']));
      expect(moves.at(-1)).toBe('Attack');
      expect(end.players.player.active!.tools.map((id) => CARD_DB[id].name)).toContain(
        'Brave Bangle',
      );
      expect(end.players.player.prizes.length).toBe(4); // an ex: 2 Prizes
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
  describe('round of fixes from the first Mega Lucario pass', () => {
    const named = (...names: string[]) => names.map((name) => cardNamed(name).id);
    const own = (state: GameState) => {
      state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
      return state;
    };
    /** The bot's moves for the turn, until its attack is done (a second attack is answered too). */
    function play(state: GameState, moves = 20): GameState {
      for (let i = 0; i < moves && state.phase !== 'game-over'; i++) {
        const next = applyAction(state, chooseAction(state, 'player'));
        if (next === state || next.turn !== 'player') return next;
        state = next;
      }
      return state;
    }

    it("Gladion's Final Battle with Festival Grounds on both attacks Knocks Out a Pokémon one hit can't", () => {
      // Do the Wave 40 + Gladion's 80 = 120 a hit: 240 HP falls only to the second attack.
      let state = own(game(240, 990));
      state = withHand(state, 'player', named("Gladion's Final Battle", 'Festival Grounds'));
      state = play(state);
      expect(state.stadium && CARD_DB[state.stadium].name).toBe('Festival Grounds');
      expect(state.players.player.prizes.length).toBe(5);
    });

    it('Night Stretcher takes back the Thwackey for a Grookey in play, not another Grookey', () => {
      let state = own(game(990, 990));
      state = withActive(state, 'player', makeMon(cardNamed('Goldeen')));
      state = withBench(state, 'player', [
        makeMon(cardNamed('Grookey')),
        makeMon(cardNamed('Grookey')),
      ]);
      state = withHand(state, 'player', named('Night Stretcher'));
      state.players.player.discard = named('Grookey', 'Thwackey', 'Grookey');
      state = play(state);
      expect(state.players.player.bench.map((p) => p.card.name)).toEqual(['Thwackey', 'Grookey']);
    });

    it('Growing Grass Energy stays off Goldeen, plain Grass goes on it', () => {
      const energyOn = (energy: string) => {
        let state = own(game(990, 990));
        state = withActive(state, 'player', makeMon(cardNamed('Goldeen')));
        state = withBench(state, 'player', []);
        state = withHand(state, 'player', [cardNamed(energy).id]);
        return play(state).players.player.active!.energyCards.length;
      };
      expect(energyOn('Growing Grass Energy')).toBe(0);
      expect(energyOn('Grass Energy')).toBe(1);
    });

    it('starts Rellor over Applin only with an Air Balloon or Grass Energy to retreat it', () => {
      const started = (extra: string[]) => {
        const deck = OPPONENT_DECKS.find((d) => d.name === 'Festival Lead')!.cards;
        let state = createInitialState(11, {
          playerDeck: deck,
          deckNames: { player: 'Festival Lead', bot: 'Mega Lucario' },
        });
        state = applyAction(state, {
          type: 'ChooseFirst',
          player: state.setup!.coinWinner,
          first: 'player',
        });
        state = structuredClone(state);
        state.setup!.stage.player = 'place';
        state.players.player.active = null;
        state = withHand(state, 'player', [
          cardNamed('Rellor').id,
          cardNamed('Applin').id,
          ...extra.map((n) => cardNamed(n).id),
        ]);
        const action = chooseSetupAction(state, 'player');
        return action?.type === 'SetActive' ? CARD_DB[action.cardId].name : null;
      };
      expect(started(['Air Balloon'])).toBe('Rellor');
      expect(started(['Grass Energy'])).toBe('Rellor');
      expect(started(["Boss's Orders"])).toBe('Applin');
    });

    it('a poor start plays Secret Box first, before the Bench and the free cards', () => {
      let st = own(game(990, 990));
      st = withActive(st, 'player', makeMon(cardNamed('Applin'), { energyCards: [grass] }));
      st = withBench(st, 'player', [makeMon(cardNamed('Grookey')), makeMon(cardNamed('Grookey'))]);
      st = withHand(
        st,
        'player',
        named('Night Stretcher', 'Applin', 'Brave Bangle', 'Growing Grass Energy', 'Secret Box'),
      );
      const action = chooseAction(st, 'player');
      expect(action.type === 'UseTrainer' && CARD_DB[action.cardId].name).toBe('Secret Box');
    });

    it("Lillie's with Gladion's in hand: played while setting up, never once 2 Thwackey and 2 Festival Leads are out", () => {
      const thwackey = () => makeMon(cardNamed('Thwackey'));
      const first = (bench: ReturnType<typeof makeMon>[]) => {
        let st = withActive(
          own(game(990, 990)),
          'player',
          makeMon(cardNamed('Dipplin'), { energyCards: [grass] }),
        );
        st = withBench(st, 'player', bench);
        st = withHand(st, 'player', named("Lillie's Determination", "Gladion's Final Battle"));
        const action = chooseAction(st, 'player');
        return action.type === 'UseTrainer' ? CARD_DB[action.cardId].name : action.type;
      };
      const goldeen = makeMon(cardNamed('Goldeen'));
      expect(first([thwackey(), goldeen])).toBe("Lillie's Determination");
      expect(first([thwackey(), thwackey(), goldeen])).not.toBe("Lillie's Determination");
    });

    it('after a Knock Out an Applin with a Dipplin in hand goes up, and Groove finds the Energy before Grounds', () => {
      // (Game 3020 turn 2: Goldeen went up, Dipplin stayed on the Bench, Groove took Grounds, nothing attacked.)
      let st = own(game(990, 990));
      st = withBench(st, 'player', [makeMon(cardNamed('Goldeen')), makeMon(cardNamed('Applin'))]);
      st.players.player.active = null;
      st = withHand(st, 'player', named('Dipplin'));
      st.phase = 'promotion';
      st.pendingPromotions = ['player'];
      expect(choosePromotion(st, 'player')).toMatchObject({ benchIndex: 1 });

      let groove = withActive(
        own(game(990, 990)),
        'player',
        makeMon(cardNamed('Dipplin', 'Do the Wave')),
      );
      groove = withBench(groove, 'player', [makeMon(cardNamed('Thwackey'), { turnPlayed: 0 })]);
      groove = withHand(groove, 'player', []);
      groove.players.player.deck = [
        ...named('Festival Grounds', 'Grass Energy'),
        ...groove.players.player.deck,
      ];
      const after = play(groove, 4).players.player;
      expect(after.active!.energyCards.length).toBe(1);
    });

    it('holds Poké Pad (game 3020 turn 1: spent on a Shaymin) unless it finds the Thwackey or Dipplin that is needed', () => {
      const padTurn = (bench: string[], hand: string[]) => {
        let st = withActive(
          own(game(990, 990)),
          'player',
          makeMon(cardNamed('Applin'), { energyCards: [grass] }),
        );
        st = withBench(
          st,
          'player',
          bench.map((n) => makeMon(cardNamed(n), { turnPlayed: 0 })),
        );
        st = withHand(st, 'player', named(...hand));
        const done = play(st, 6);
        return done.log.some((l) => l.includes('Poké Pad'));
      };
      // An Applin Active and a Dipplin in hand, a Grookey with its Thwackey in hand: nothing to find, so it waits.
      expect(padTurn(['Grookey'], ['Poké Pad', 'Dipplin', 'Thwackey'])).toBe(false);
      // A Grookey waiting for a Thwackey (and a Dipplin in hand for the Applin): Poké Pad finds the Thwackey.
      expect(padTurn(['Grookey'], ['Poké Pad', 'Dipplin'])).toBe(true);
    });

    it("Poké Pad takes an Applin over Shaymin where Shaymin's Ability doesn't matter (Mega Lucario), Shaymin against a sniper", () => {
      const found = (opponent: string) => {
        let st = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Rellor')));
        // Both Dipplin lines already have their Applin: a third has no board place, so only the rule ranks it.
        st = withBench(st, 'player', [makeMon(cardNamed('Applin')), makeMon(cardNamed('Applin'))]);
        st.deckNames = { player: 'Festival Lead', bot: opponent };
        st.deckLists = {
          ...st.deckLists!,
          bot: OPPONENT_DECKS.find((d) => d.name === opponent)!.cards,
        };
        st = withHand(st, 'player', named('Poké Pad'));
        st.players.player.deck = [
          ...named('Shaymin', 'Applin'),
          ...st.players.player.deck.filter((id) => CARD_DB[id].name !== 'Dipplin'),
        ];
        const after = play(st, 6);
        const done = after.players.player;
        return [done.active, ...done.bench].map((p) => p?.card.name);
      };
      expect(found('Mega Lucario').filter((n) => n === 'Applin')).toHaveLength(3);
      expect(found('Mega Lucario')).not.toContain('Shaymin');
      expect(found('Slowking')).toContain('Shaymin');
    });

    it("plays Festival Grounds before Lillie's, Poffin before Bug Catching Set, and saves Lana's Aid for 3 cards", () => {
      const first = (hand: string[], discard: string[] = []) => {
        let st = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Rellor')));
        st = withBench(st, 'player', [makeMon(cardNamed('Applin'))]);
        st = withHand(st, 'player', named(...hand));
        st.players.player.discard = named(...discard);
        const action = chooseAction(st, 'player');
        return action.type === 'UseTrainer' ? CARD_DB[action.cardId].name : action.type;
      };
      expect(first(["Lillie's Determination", 'Festival Grounds'])).toBe('Festival Grounds');
      expect(first(['Bug Catching Set', 'Buddy-Buddy Poffin'])).toBe('Buddy-Buddy Poffin');
      expect(first(["Lana's Aid"], ['Grass Energy', 'Grookey'])).not.toBe("Lana's Aid");
      expect(first(["Lana's Aid"], ['Grass Energy', 'Grookey', 'Applin'])).toBe("Lana's Aid");
    });

    it('Energy goes to a Benched Applin, not an Active Goldeen; Ultra Ball finds the Thwackey that Grooves', () => {
      let st = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Goldeen')));
      st = withBench(st, 'player', [makeMon(cardNamed('Applin'))]);
      st = withHand(st, 'player', named('Grass Energy'));
      const done = play(st).players.player;
      expect([done.active!.energyCards.length, done.bench[0].energyCards.length]).toEqual([0, 1]);

      let groove = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Goldeen')));
      groove = withBench(groove, 'player', [makeMon(cardNamed('Grookey'), { turnPlayed: 0 })]);
      groove = withHand(
        groove,
        'player',
        named('Ultra Ball', 'Seaking', "Boss's Orders", "Gladion's Final Battle"),
      );
      groove.players.player.deck.push(cardNamed('Thwackey').id);
      const after = play(groove, 8).players.player;
      expect(after.bench[0].card.name).toBe('Thwackey');
      // Seaking and Boss's Orders pay for the Ultra Ball: Gladion's Final Battle is the key card, never the discard.
      expect(after.discard.map((id) => CARD_DB[id].name)).toEqual(
        expect.arrayContaining(['Seaking', "Boss's Orders"]),
      );
    });

    it("second Mega Lucario log: Energy and Bangle wait on the bench, Groove after Lillie's", () => {
      const lucario = makeMon(cardNamed('Mega Lucario ex'));
      // Dipplin has its Energy and no Knock Out is near: a spare Energy goes to the Benched Applin, the Bangle to the Benched Dipplin.
      let state = withActive(own(game(990, 990)), 'bot', lucario);
      state = withBench(state, 'player', [
        makeMon(cardNamed('Applin')),
        makeMon(cardNamed('Dipplin')),
      ]);
      state = withHand(state, 'player', named('Grass Energy', 'Brave Bangle'));
      const done = play(state).players.player;
      expect(done.active!.energyCards.length).toBe(1);
      expect(done.bench[0].energyCards.length).toBe(1);
      expect(done.bench[1].tools.map((id) => CARD_DB[id].name)).toEqual(['Brave Bangle']);
      expect(done.active!.tools).toEqual([]);

      // With the Knock Out covered (40 damage into 30 HP) and Gladion's in the deck, Lillie's isn't played: the hand is
      // thinned for Gladion's next turn instead of shuffled away.
      let covered = own(game(30, 990));
      covered = withHand(covered, 'player', named("Lillie's Determination", 'Seaking'));
      covered.players.player.deck.push(...named("Gladion's Final Battle"));
      const played: string[] = [];
      for (let i = 0; i < 10 && covered.turn === 'player'; i++) {
        const action = chooseAction(covered, 'player');
        if (action.type === 'UseTrainer') played.push(CARD_DB[action.cardId].name);
        covered = applyAction(covered, action);
      }
      expect(played).not.toContain("Lillie's Determination");
    });

    it("turn 8 chain: Secret Box finds the Ultra Ball, which discards the rest, and Gladion's is the last card", () => {
      // Do the Wave 40 + Gladion's 80 = 120 a hit, twice, into a Mega Lucario ex with 240 HP left.
      let state = own(game(990, 990));
      state = withActive(
        state,
        'bot',
        makeMon(cardNamed('Mega Lucario ex'), { damageCounters: 10 }),
      );
      state.stadium = cardNamed('Festival Grounds').id;
      state.stadiumOwner = 'player';
      state = withHand(
        state,
        'player',
        named(
          'Secret Box',
          "Gladion's Final Battle",
          "Lillie's Determination",
          "Lillie's Determination",
          'Festival Grounds',
          "Lana's Aid",
        ),
      );
      const deck = state.players.player.deck;
      deck.push(...named('Ultra Ball', 'Brave Bangle', "Boss's Orders", 'Festival Grounds'));
      const played: string[] = [];
      for (let i = 0; i < 30 && state.turn === 'player'; i++) {
        const action = chooseAction(state, 'player');
        if (action.type === 'UseTrainer') played.push(CARD_DB[action.cardId].name);
        state = applyAction(state, action);
      }
      expect(played).toEqual(['Secret Box', 'Ultra Ball', "Gladion's Final Battle"]);
    });

    it('Growing Grass goes on a Benched Applin', () => {
      let state = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Rellor')));
      state = withBench(state, 'player', [makeMon(cardNamed('Applin'))]);
      state = withHand(state, 'player', [cardNamed('Growing Grass Energy').id]);
      expect(play(state).players.player.bench[0].energyCards).toHaveLength(1);
    });

    it('Air Balloon goes to a Grookey line when there is no Goldeen, and to Goldeen when there is', () => {
      const balloon = cardNamed('Air Balloon').id;
      const attachedTo = (benchNames: string[]) => {
        let state = own(game(990, 990));
        state = withActive(state, 'player', makeMon(cardNamed('Dipplin', 'Do the Wave')));
        state = withBench(
          state,
          'player',
          benchNames.map((n) => makeMon(cardNamed(n))),
        );
        state = withHand(state, 'player', [balloon]);
        state = play(state);
        return [state.players.player.active!, ...state.players.player.bench]
          .filter((p) => p.tools.includes(balloon))
          .map((p) => p.card.name);
      };
      expect(attachedTo(['Grookey'])).toEqual(['Grookey']);
      expect(attachedTo(['Grookey', 'Goldeen'])).toEqual(['Goldeen']);
    });

    it("Ultra Ball finds a Festival Lead Pokémon when none is in play, instead of waiting for Gladion's", () => {
      let state = own(game(990, 990));
      state = withActive(state, 'player', makeMon(cardNamed('Thwackey', 'Beat')));
      state = withBench(state, 'player', [makeMon(cardNamed('Thwackey', 'Beat'))]);
      state = withHand(
        state,
        'player',
        named('Ultra Ball', "Boss's Orders", "Boss's Orders", 'Rellor', 'Festival Grounds'),
      );
      state.players.player.deck = [...named('Goldeen'), ...state.players.player.deck];
      state = play(state);
      const all = [state.players.player.active!, ...state.players.player.bench];
      expect(all.some((p) => p.card.name === 'Goldeen')).toBe(true);
    });

    it('benches Rellor when Shaymin is Prized, Shaymin otherwise, against a deck neither matters to', () => {
      const [rellor, shaymin] = named('Rellor', 'Shaymin');
      const benched = (prized: boolean) => {
        let state = withBench(own(game(990, 990)), 'player', []);
        for (const key of ['deck', 'prizes', 'discard', 'hand'] as const) {
          state.players.player[key] = state.players.player[key].filter((id) => id !== shaymin);
        }
        if (prized) state.players.player.prizes.push(shaymin);
        state = withHand(state, 'player', [rellor, ...(prized ? [] : [shaymin])]);
        state = play(state);
        return state.players.player.bench.map((p) => p.card.name);
      };
      expect(benched(true)).toEqual(['Rellor']);
      expect(benched(false)).toEqual(['Shaymin']);
    });
  });

  it('koLines matches the Knock Out table (docs/ai/festival-lead-ko-table.md)', () => {
    const has = (
      hp: number,
      ex: boolean,
      attacker: string,
      bench: number,
      bangle: boolean,
      supporter: string | null,
    ) =>
      koLines(hp, ex).some(
        (l) =>
          l.attacker === attacker &&
          l.bench === bench &&
          l.bangle === bangle &&
          l.supporter === supporter &&
          l.grounds,
      );
    const G = "Gladion's Final Battle";
    // 340 ex: Dipplin 3 Bench with Gladion's + Bangle, 5 Bench with Gladion's, Seaking with both.
    expect(has(340, true, 'Dipplin', 3, true, G)).toBe(true);
    expect(has(340, true, 'Dipplin', 5, false, G)).toBe(true);
    expect(has(340, true, 'Seaking', 0, true, G)).toBe(true);
    // Never: 5 Bench Kieran + Bangle (320), 4 Bench Gladion's (320), Seaking Gladion's (280), and nothing without Grounds.
    expect(has(340, true, 'Dipplin', 5, true, 'Kieran')).toBe(false);
    expect(has(340, true, 'Dipplin', 4, false, G)).toBe(false);
    expect(has(340, true, 'Seaking', 0, false, G)).toBe(false);
    expect(koLines(340, true).some((l) => !l.grounds)).toBe(false);
    // 320 ex (Dragapult): Kieran + Bangle at 5 Bench and Gladion's at 4 Bench now get there.
    expect(has(320, true, 'Dipplin', 5, true, 'Kieran')).toBe(true);
    expect(has(320, true, 'Dipplin', 4, false, G)).toBe(true);
    // A non-ex: Bangle and Kieran are never listed; Dipplin 3 Bench kills 120.
    expect(koLines(120, false).some((l) => l.bangle || l.supporter === 'Kieran')).toBe(false);
    expect(has(120, false, 'Dipplin', 3, false, null)).toBe(true);
    // Cheapest first: 120 non-ex needs no more pieces than Dipplin 3 Bench + Grounds.
    expect(koLines(120, false)[0].grounds).toBe(true);
  });

  it('bestKoLine picks the cheapest line the cards left can complete and lists what it lacks', () => {
    const [dipplin, gladion, bangle, grounds] = [
      'Dipplin',
      "Gladion's Final Battle",
      'Brave Bangle',
      'Festival Grounds',
    ].map((name) => cardNamed(name).id);
    const ex = CARD_LIST.find(
      (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && c.tags?.includes('ex'),
    )!;
    let state = withActive(mainState(), 'bot', makeMon({ ...ex, hp: 340, weakness: undefined }));
    state = withActive(state, 'player', makeMon(CARD_DB[dipplin]));
    state = withBench(state, 'player', [makeMon(plain), makeMon(plain), makeMon(plain)]);
    state = withHand(state, 'player', [gladion, bangle]);
    state.players.player.deck = [
      grounds,
      ...state.players.player.deck.filter((id) => id !== grounds),
    ];
    const planned = bestKoLine(state, 'player')!;
    // 340 ex, Dipplin Active with 3 Bench: Gladion's + Bangle, Grounds the one find. Bench is full enough, the pieces are in hand.
    expect(planned.line).toMatchObject({
      attacker: 'Dipplin',
      bench: 3,
      bangle: true,
      supporter: "Gladion's Final Battle",
      grounds: true,
    });
    expect(planned.finds).toBe(1);
    expect(planned.missing.map((m) => [m.piece, m.from])).toEqual(
      expect.arrayContaining([
        ['grounds', 'deck'],
        ['bangle', 'hand'],
        ['supporter', 'hand'],
      ]),
    );
    // Groove completes it: only Grounds is missing, so Groove looks for Grounds (and the held pieces are not searched).
    expect(holds(state, 'player', festivalLead, { koLineNeeds: 'Festival Grounds' })).toBe(true);
    expect(holds(state, 'player', festivalLead, { koLineNeeds: 'Brave Bangle' })).toBe(false);
    // A Bench of 1: Poffin in hand fills the 2 missing slots from the deck's small Basics, for no find.
    const poffin = cardNamed('Buddy-Buddy Poffin').id;
    const applin = cardNamed('Applin').id;
    const short = structuredClone(state);
    short.players.player.bench = short.players.player.bench.slice(0, 1);
    short.players.player.hand = [gladion, bangle, poffin];
    short.players.player.deck = [grounds, applin, applin, ...short.players.player.deck];
    const filled = bestKoLine(short, 'player')!;
    expect(filled.line).toMatchObject({ attacker: 'Dipplin', bench: 3 });
    expect(filled.finds).toBe(1);
    expect(filled.missing).toContainEqual({
      card: 'Buddy-Buddy Poffin',
      piece: 'bench',
      from: 'hand',
      count: 2,
    });
    // No Poffin and no Basic to bench: the 2 slots can't be filled, and Seaking has no Goldeen to evolve from.
    short.players.player.hand = [gladion, bangle];
    expect(bestKoLine(short, 'player')).toBeNull();
    // No Gladion's anywhere (Prized or discarded): the 3 Bench line is out; Bench-5 Kieran lines do not reach 340 either.
    state.players.player.hand = state.players.player.hand.filter((id) => id !== gladion);
    state.players.player.deck = state.players.player.deck.filter((id) => id !== gladion);
    expect(bestKoLine(state, 'player')).toBeNull();
  });
});
