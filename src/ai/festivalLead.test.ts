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

  it("empties the hand with Ultra Ball (its find benched) so Gladion's Final Battle is the last card", () => {
    // 120 HP: Do the Wave's 40 and Gladion's +80. Hand: Gladion's, Ultra Ball and two cards that can't be played.
    let state = game(120, 990);
    state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
    const [gladion, ultra, boss] = ["Gladion's Final Battle", 'Ultra Ball', "Boss's Orders"].map(
      (name) => cardNamed(name).id,
    );
    state = withHand(state, 'player', [gladion, ultra, boss, boss]);
    const before = state.players.player;
    let attacked = false;
    for (let i = 0; i < 12 && !attacked; i++) {
      const action = chooseAction(state, 'player');
      attacked = action.type === 'Attack';
      state = applyAction(state, action);
    }
    expect(attacked).toBe(true);
    expect(state.log.some((line) => line.includes("Gladion's Final Battle"))).toBe(true);
    expect(state.players.player.deck.length).toBe(before.deck.length - 1); // Ultra Ball found a Basic
    expect(state.players.player.bench.length).toBe(before.bench.length + 1); // which went into play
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

    it('Groove finds the Secret Box when a full Bench leaves Basics dead in the hand (2026-12-11 log, turn 6)', () => {
      // Dipplin Active, 5 on the Bench, Energy attached: Shaymin, Applin and the Energy can't be played, so they are the
      // Secret Box's 3 discards. Gladion's alone: 2 x (100 + 80) = 360 is a Knock Out on a 360 HP ex.
      const [shaymin, applin] = [cardNamed('Shaymin').id, cardNamed('Applin').id];
      let start = board([gladion, shaymin, applin, grass2], [box, grass2]);
      start = withBench(start, 'player', [
        makeMon(cardNamed('Thwackey', 'Beat')),
        makeMon(cardNamed('Thwackey', 'Beat')),
        makeMon(plain),
        makeMon(plain),
        makeMon(plain),
      ]);
      start.turnFlags.energyAttached = true;
      start.stadium = cardNamed('Festival Grounds').id;
      start.stadiumOwner = 'player';
      const ex = CARD_LIST.find(
        (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && c.tags?.includes('ex'),
      )!;
      start.players.bot.active = makeMon({
        ...ex,
        hp: 360,
        weakness: undefined,
        resistance: undefined,
        abilities: undefined,
      });
      const { moves, end } = turn(start);
      expect(moves.slice(0, 3)).toEqual(['Groove', 'Secret Box', "Gladion's Final Battle"]);
      expect(end.players.player.prizes.length).toBe(4); // an ex: 2 Prizes
    });

    it("Groove looks two finds ahead for Gladion's: the Dipplin and the Ultra Ball, Bug Catching Set taking nothing", () => {
      // Mega Lucario game 11 turn 10: Goldeen Active, an Applin waiting, no Dipplin in hand, a full-HP Mega Lucario ex.
      // Groove finds Dipplin and Ultra Ball; Goldeen retreats (Air Balloon) into the evolved Dipplin, the Goldeen in hand
      // fills the Bench to 5, Bug Catching Set takes nothing, Ultra Ball discards the spare Poffin and Festival Grounds, and
      // Gladion's is the last card: 2 x (100 + 80) = 360. (The turn took two cards with Bug Catching Set and hit for 200.)
      const id = (name: string, attack?: string) => cardNamed(name, attack).id;
      const [goldeen, applin, thwackey] = [
        cardNamed('Goldeen', 'Whirlpool'),
        cardNamed('Applin', 'Tumbling Attack'),
        cardNamed('Thwackey', 'Beat'),
      ];
      let start = board([]);
      start = withActive(start, 'player', makeMon(goldeen, { tools: [id('Air Balloon')] }));
      start = withBench(start, 'player', [
        makeMon(thwackey),
        makeMon(thwackey),
        makeMon(cardNamed('Shaymin')),
        makeMon(applin),
      ]);
      start = withHand(start, 'player', [
        gladion,
        goldeen.id,
        id('Bug Catching Set'),
        id('Festival Grounds'),
        grass2,
        id('Buddy-Buddy Poffin'),
      ]);
      start.players.player.deck = [id('Dipplin', 'Do the Wave'), ultra, ...start.players.player.deck];
      start.stadium = id('Festival Grounds');
      start.stadiumOwner = 'player';
      start.players.bot.active = makeMon(cardNamed('Mega Lucario ex'));
      const { moves, end } = turn(start);
      expect(moves.slice(0, 2)).toEqual(['Groove', 'Groove']);
      expect(moves).toEqual(
        expect.arrayContaining(['Bug Catching Set', 'Ultra Ball', "Gladion's Final Battle"]),
      );
      expect(end.players.player.prizes.length).toBeLessThanOrEqual(4);
    });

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

    // (The user, 2026-12-10: holding Gladion's no longer stops Lillie's, set up or not.)
    it("Lillie's with Gladion's in hand: played while setting up, and once 2 Thwackey and 2 Festival Leads are out", () => {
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
      expect(first([thwackey(), thwackey(), goldeen])).toBe("Lillie's Determination");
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
      // Two Applin and a Dipplin in hand, a Grookey with its Thwackey in hand: nothing to find, so it waits.
      expect(padTurn(['Grookey', 'Applin'], ['Poké Pad', 'Dipplin', 'Dipplin', 'Thwackey'])).toBe(false);
      // With a single Applin line it finds the second Applin.
      expect(padTurn(['Grookey'], ['Poké Pad', 'Dipplin', 'Thwackey'])).toBe(true);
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

    it('the first Groove finds the Shaymin against a deck that hits the Bench every turn, and only there', () => {
      const benched = (opponent: string) => {
        let st = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Goldeen', 'Whirlpool')));
        // Poké Pad takes the Thwackey first: the Goldeen switches its Groove on, a card more.
        st = withBench(st, 'player', [makeMon(cardNamed('Grookey'))]);
        st.deckNames = { player: 'Festival Lead', bot: opponent };
        st.deckLists = {
          ...st.deckLists!,
          bot: OPPONENT_DECKS.find((d) => d.name === opponent)!.cards,
        };
        st = withHand(st, 'player', named('Poké Pad'));
        st.players.player.deck = [cardNamed('Thwackey', 'Beat').id, ...named('Shaymin'), ...st.players.player.deck];
        return play(st, 8).players.player.bench.map((p) => p.card.name);
      };
      expect(benched('Slowking')).toContain('Shaymin');
      expect(benched('Starmie Froslass')).toContain('Shaymin');
      expect(benched('Mega Lucario')).not.toContain('Shaymin');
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
      // (Two in hand: a single one is held, `heldOffBench`.)
      let st = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Goldeen')));
      st = withBench(st, 'player', [makeMon(cardNamed('Applin'))]);
      st = withHand(st, 'player', named('Grass Energy', 'Grass Energy'));
      const done = play(st).players.player;
      expect([done.active!.energyCards.length, done.bench[0].energyCards.length]).toEqual([0, 1]);

      let groove = withActive(own(game(990, 990)), 'player', makeMon(cardNamed('Goldeen')));
      groove = withBench(groove, 'player', [makeMon(cardNamed('Grookey'), { turnPlayed: 0 })]);
      groove = withHand(
        groove,
        'player',
        named('Ultra Ball', "Boss's Orders", "Boss's Orders", "Gladion's Final Battle"),
      );
      groove.players.player.deck.push(cardNamed('Thwackey').id);
      const after = play(groove, 8).players.player;
      expect(after.bench[0].card.name).toBe('Thwackey');
      // Both Boss's Orders pay for the Ultra Ball: Gladion's Final Battle is the key card, never the discard. (A Seaking
      // in hand would be evolved onto the Goldeen now that the board wants Seaking.)
      expect(after.discard.filter((id) => CARD_DB[id].name === "Boss's Orders").length).toBe(2);
    });

    it("second Mega Lucario log: Energy and Bangle wait on the bench, Groove after Lillie's", () => {
      const lucario = makeMon(cardNamed('Mega Lucario ex'));
      // Dipplin has its Energy and no Knock Out is near: a spare Energy goes to the Benched Applin, the Bangle to the Benched Dipplin.
      // (Spare: a second in hand. The hand's only Energy is held since 2026-12-10, `heldOffBench`.)
      let state = withActive(own(game(990, 990)), 'bot', lucario);
      state = withBench(state, 'player', [
        makeMon(cardNamed('Applin')),
        makeMon(cardNamed('Dipplin')),
      ]);
      state = withHand(state, 'player', named('Grass Energy', 'Grass Energy', 'Brave Bangle'));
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

    it('Air Balloon goes on a Rellor start while a Lead or an Applin waits on the Bench (2026-12-11 log, turn 2)', () => {
      const balloon = cardNamed('Air Balloon').id;
      const holder = (benchNames: string[]) => {
        let state = own(game(990, 990));
        state = withActive(state, 'player', makeMon(cardNamed('Rellor')));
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
      expect(holder(['Grookey', 'Applin'])).toEqual(['Rellor']);
      expect(holder(['Grookey', 'Goldeen'])).toEqual(['Rellor']);
      expect(holder(['Grookey'])).toEqual(['Grookey']);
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

  describe('Mega Lucario game fixes (2026-12-10)', () => {
    const named = (name: string, attack?: string) => cardNamed(name, attack);
    const [gladion, ultra, boss, bangle, pad] = [
      "Gladion's Final Battle",
      'Ultra Ball',
      "Boss's Orders",
      'Brave Bangle',
      'Poké Pad',
    ].map((name) => cardNamed(name).id);
    /** The bot's turn until it attacks or ends: the end state and the moves it made. */
    function play(state: GameState): { end: GameState; moves: string[] } {
      const moves: string[] = [];
      for (let i = 0; i < 25; i++) {
        if (state.turn !== 'player' || state.winner) break;
        const action = chooseAction(state, 'player');
        moves.push(action.type === 'UseTrainer' ? CARD_DB[action.cardId].name : action.type);
        const next = applyAction(state, action);
        if (next === state || action.type === 'Attack' || action.type === 'EndTurn') {
          state = next;
          break;
        }
        state = next;
      }
      return { end: state, moves };
    }
    const lucario = (state: GameState) => {
      state.deckNames = { player: 'Festival Lead', bot: 'Mega Lucario' };
      return state;
    };

    it("Gladion's hand is played out with an evolution, Poke Pad's Basic, or Ultra Ball discarding a playable card", () =>
      eachRow(
        [
          // Seaking onto the Benched Goldeen: Gladion's is left alone (60 + 80 = 140).
          {
            hp: 140,
            bench: [named('Goldeen', 'Whirlpool')],
            hand: [gladion, named('Seaking', 'Rapid Draw').id],
            top: [],
          },
          // Poke Pad finds the Applin to bench: 60 + 80 = 140.
          {
            hp: 140,
            bench: [],
            hand: [gladion, pad],
            top: [named('Applin', 'Tumbling Attack').id],
          },
          // Ultra Ball discards Boss's Orders and the Brave Bangle (played out, it would leave Ultra Ball short).
          { hp: 120, bench: [], hand: [gladion, ultra, boss, bangle], top: [] },
        ],
        ({ hp, bench, hand, top }) => {
          let state = lucario(game(hp, 990));
          state = withBench(state, 'player', [
            ...state.players.player.bench,
            ...bench.map((card) => makeMon(card)),
          ]);
          state = withHand(state, 'player', hand);
          state.players.player.deck = [...top, ...state.players.player.deck];
          const { end, moves } = play(state);
          expect(moves).toContain("Gladion's Final Battle");
          expect(end.players.player.prizes.length).toBe(5);
        },
      ));

    it('Goldeen Active evolves into Seaking when that survives the hit (Festival Lead kept)', () => {
      let state = lucario(structuredClone(advanceTo(mainState('bot'), 4)));
      const fighting = basicEnergyOf('Fighting')!.id;
      state = withActive(state, 'player', makeMon(named('Goldeen', 'Whirlpool')));
      state = withBench(state, 'player', [makeMon(plain)]);
      state = withActive(state, 'bot', makeMon(named('Solrock'), { energyCards: [fighting] }));
      state = withBench(state, 'bot', [makeMon(named('Lunatone'))]);
      state = withHand(state, 'player', [named('Seaking', 'Rapid Draw').id]);
      const { end } = play(state);
      expect(end.players.player.active!.card.name).toBe('Seaking');
    });

    it('Groove takes the first Dipplin before Festival Grounds, and Grookey is benched late in the game', () => {
      let state = lucario(structuredClone(advanceTo(mainState('bot'), 4)));
      state = withActive(state, 'player', makeMon(named('Goldeen', 'Whirlpool')));
      state = withBench(state, 'player', [
        makeMon(named('Thwackey', 'Beat')),
        makeMon(named('Applin', 'Tumbling Attack')),
      ]);
      // (The opponent is 3 Prizes from winning: late, when Grookey used to be held as a liability.)
      state.players.bot.prizes = state.players.bot.prizes.slice(0, 3);
      state = withHand(state, 'player', [named('Grookey').id]);
      state.players.player.deck = [
        cardNamed('Festival Grounds').id,
        named('Dipplin', 'Do the Wave').id,
        ...state.players.player.deck,
      ];
      const { end } = play(state);
      const names = [end.players.player.active!, ...end.players.player.bench].map(
        (p) => p.card.name,
      );
      expect(names).toContain('Dipplin');
      expect(names).toContain('Grookey');
    });

    // Dead turns (the user, 2026-12-10: "keeping energy alive and a continuous stream of attackers").
    const base = () => {
      const state = lucario(structuredClone(advanceTo(mainState('bot'), 4)));
      state.players.bot.active = makeMon(named('Solrock'));
      state.players.bot.bench = [makeMon(named('Lunatone'))];
      return state;
    };
    const ids = (cards: string[]) => cards.map((card) => cardNamed(card).id);

    it('the only Energy is held rather than put on a Benched Applin that it alone readies (a spare one still goes there)', () => {
      let state = base();
      state = withActive(state, 'player', makeMon(named('Dipplin', 'Do the Wave'), { energyCards: [grass] }));
      state = withBench(state, 'player', [makeMon(named('Applin', 'Tumbling Attack'))]);
      expect(play(withHand(state, 'player', [grass])).moves).not.toContain('AttachEnergy');
      expect(play(withHand(state, 'player', [grass, grass])).moves).toContain('AttachEnergy');
      // An Active that stays and can't pay its retreat needs next turn's Energy for that: the only one goes on now.
      const stays = withActive(state, 'player', makeMon(named('Shaymin')));
      expect(play(withHand(stays, 'player', [grass])).moves).toContain('AttachEnergy');
      const free = withActive(state, 'player', makeMon(named('Shaymin'), { tools: [named('Air Balloon').id] }));
      expect(play(withHand(free, 'player', [grass])).moves).not.toContain('AttachEnergy');
    });

    it('Poké Pad finds the Basic for an evolution in hand, or for a line not in play (games 60 turn 1, 57 turn 4, 37 turn 2)', () =>
      eachRow(
        [
          // A Thwackey in hand and no Grookey: the Grookey.
          { bench: [], hand: ['Thwackey'], found: ['Grookey'] },
          // A lone Goldeen Benched, two Poké Pads: a Grookey for the Thwackey in hand, then an Applin.
          { bench: [], hand: ['Thwackey', 'Poké Pad'], found: ['Grookey', 'Applin'] },
          // A Dipplin and a Thwackey in hand: the Applin first (game 37 turn 2).
          { bench: [], hand: ['Thwackey', 'Dipplin'], found: ['Applin'] },
        ],
        ({ bench, hand, found }) => {
          let state = base();
          state = withActive(state, 'player', makeMon(named('Shaymin')));
          state = withBench(state, 'player', [
            makeMon(named('Goldeen', 'Whirlpool')),
            ...bench.map((card) => makeMon(named(card, card === 'Applin' ? 'Tumbling Attack' : undefined))),
          ]);
          state.players.player.deck = [...ids(['Grookey', 'Applin']), ...state.players.player.deck];
          const end = play(withHand(state, 'player', [pad, ...ids(hand)])).end.players.player;
          const benched = end.bench.map((p) => p.card.name).slice(1 + bench.length);
          expect(benched).toEqual(found);
        },
      ));

    it('a lone Active that can’t evolve yet: Poké Pad takes a Basic for the Bench before the attack (game 55 turn 2)', () => {
      let state = base();
      state.turnNumber = 2;
      state = withActive(state, 'player', makeMon(named('Applin', 'Find a Friend'), { turnPlayed: 0 }));
      state = withBench(state, 'player', []);
      state.players.player.deck = [...ids(['Dipplin', 'Grookey']), ...state.players.player.deck];
      const { end, moves } = play(withHand(state, 'player', [pad, grass]));
      expect(moves).toContain('Poké Pad');
      expect(end.players.player.bench.length).toBe(1);
    });

    it("Groove takes the Boss's Orders that wins beside a Gladion's in hand (game 217 turn 12)", () => {
      // One Prize left, a Lunatone (110) Benched: Boss's Orders and Do the Wave twice (4 Benched: 80 + 80) win. Gladion's
      // (80 + 80 on a 990 HP Active) doesn't.
      let state = base();
      state.players.bot.active = makeMon({ ...plain, hp: 990 });
      state.players.player.prizes = state.players.player.prizes.slice(0, 1);
      state = withActive(state, 'player', makeMon(named('Dipplin', 'Do the Wave'), { energyCards: [grass] }));
      state = withBench(state, 'player', [makeMon(named('Thwackey', 'Beat')), ...[1, 2, 3].map(() => makeMon(plain))]);
      state = withHand(state, 'player', [gladion, cardNamed('Festival Grounds').id]);
      state.players.player.deck = [boss, ...state.players.player.deck];
      const { end, moves } = play(state);
      expect(moves).toContain("Boss's Orders");
      expect(end.winner).toBe('player');
    });

    it('Night Stretcher takes back the Dipplin a settled Applin evolves into for the Knock Out (game 221 turn 12)', () =>
      eachRow(
        [
          // A full Bench: the Dipplin needs no spot (Do the Wave: 5 Benched, 100).
          { benched: 5, hp: 100 },
          // Room on the Bench and no Goldeen in play (the plan's first recovery): the Knock Out line takes the Dipplin.
          { benched: 4, hp: 80 },
        ],
        ({ benched, hp }) => {
          let state = base();
          state.players.bot.active = makeMon({ ...plain, hp });
          state = withActive(state, 'player', makeMon(named('Applin', 'Tumbling Attack'), { energyCards: [grass] }));
          state = withBench(state, 'player', Array.from({ length: benched }, () => makeMon(plain)));
          state = withHand(state, 'player', ids(['Night Stretcher']));
          state.players.player.discard = ids(['Goldeen', 'Dipplin']).map((id) =>
            id === cardNamed('Dipplin').id ? named('Dipplin', 'Do the Wave').id : id,
          );
          const { end } = play(state);
          expect(end.players.player.active!.card.name).toBe('Dipplin');
          expect(end.players.player.prizes.length).toBe(5);
        },
      ));

    it('Ultra Ball keeps a second Energy when the deck has 3 or fewer left (game 29 turn 2)', () => {
      let state = base();
      state = withActive(state, 'player', makeMon(named('Grookey')));
      state = withHand(state, 'player', [ultra, grass, grass, ...ids(['Bug Catching Set', 'Night Stretcher'])]);
      state.players.player.deck = [
        ...state.players.player.deck.filter((id) => CARD_DB[id].supertype !== 'Energy'),
        grass,
      ];
      const after = applyAction(state, { type: 'UseTrainer', player: 'player', cardId: ultra });
      const discard = chooseAction(after, 'player');
      const picked = discard.type === 'ResolveChoice' ? discard.picks : [];
      const options = after.pendingChoice!.options;
      expect(picked.map((i) => CARD_DB[(options[i] as { cardId: string }).cardId].supertype)).not.toContain('Energy');
    });

    it('retreats into a Dipplin that Groove or the hand readies, Applin is promoted over Thwackey, Grookey Active stays Basic', () => {
      // Game 31 turn 6: Shaymin Active, Air Balloon in hand, an Energy-less Dipplin and two Thwackeys on the Bench, no Energy
      // in hand: the Balloon goes on Shaymin, it retreats, Groove finds the Grass Energy, and Dipplin attacks.
      let state = base();
      state = withActive(state, 'player', makeMon(named('Shaymin')));
      state = withBench(state, 'player', [
        makeMon(named('Dipplin', 'Do the Wave')),
        makeMon(named('Thwackey', 'Beat')),
        makeMon(named('Thwackey', 'Beat')),
      ]);
      state = withHand(state, 'player', ids(['Air Balloon']));
      const { moves, end } = play(state);
      expect(moves).toContain('Retreat');
      expect(moves[moves.length - 1]).toBe('Attack');
      expect(end.players.player.active!.card.name).toBe('Dipplin');

      // Game 30 turn 7: a Thwackey Active with an Air Balloon, no attacker ready: it retreats into the Benched Goldeen, so
      // both Thwackeys Groove before Lillie's shuffles the hand away.
      let groove = base();
      groove = withActive(groove, 'player', makeMon(named('Thwackey', 'Beat'), { tools: ids(['Air Balloon']) }));
      groove = withBench(groove, 'player', [makeMon(named('Goldeen', 'Whirlpool')), makeMon(named('Thwackey', 'Beat'))]);
      const grooved = play(withHand(groove, 'player', ids(["Lillie's Determination"]))).moves;
      expect(grooved.slice(0, 2)).toEqual(['Retreat', 'UseAbility']);
      expect(grooved.indexOf('UseAbility')).toBeLessThan(grooved.indexOf("Lillie's Determination"));

      // After a Knock Out, an Applin (a Dipplin still in the deck) comes up before a Thwackey, even one with an Air Balloon:
      // evolved, it switches Groove on.
      let ko = base();
      // (Game 38 turn 8: the Thwackey's Air Balloon made it the free retreat, and it came up.)
      ko = withBench(ko, 'player', [
        makeMon(named('Thwackey', 'Beat'), { tools: ids(['Air Balloon']) }),
        makeMon(named('Shaymin')),
        makeMon(named('Applin', 'Tumbling Attack')),
      ]);
      ko.players.player.deck = [named('Dipplin', 'Do the Wave').id, ...ko.players.player.deck];
      const fighting = basicEnergyOf('Fighting')!.id;
      ko.players.bot.active = makeMon(named('Mega Lucario ex'), { energyCards: [fighting, fighting] });
      ko.players.player.active = null;
      ko.phase = 'promotion';
      ko.pendingPromotions = ['player'];
      const promoted = choosePromotion(ko, 'player');
      expect(promoted?.type === 'Promote' && ko.players.player.bench[promoted.benchIndex].card.name).toBe('Applin');

      // Game 84 turn 3: a Grookey Active isn't evolved into a Thwackey stuck there (Retreat Cost 2, no Groove).
      let grookey = base();
      grookey = withActive(grookey, 'player', makeMon(named('Grookey')));
      grookey = withBench(grookey, 'player', [makeMon(named('Grookey'))]);
      grookey = withHand(grookey, 'player', ids(['Thwackey', 'Thwackey']));
      const evolved = play(grookey).end.players.player;
      expect(evolved.active!.card.name).toBe('Grookey');
      expect(evolved.bench[0].card.name).toBe('Thwackey');
    });

    it('Groove takes what lets something attack this turn over more setup (game 21 turn 4: Seaking, not a second Thwackey)', () => {
      let state = base();
      state = withActive(state, 'player', makeMon(named('Goldeen', 'Whirlpool')));
      state = withBench(state, 'player', [
        makeMon(named('Shaymin')),
        makeMon(named('Applin', 'Tumbling Attack')),
        makeMon(named('Grookey')),
        makeMon(named('Grookey')),
      ]);
      state = withHand(state, 'player', [named('Thwackey', 'Beat').id, gladion, grass]);
      // (A full-HP Mega Lucario ex: no Knock Out, so only the attack itself tells the Groove picks apart.)
      state.players.player.deck = [
        named('Dipplin', 'Do the Wave').id,
        named('Seaking', 'Rapid Draw').id,
        named('Thwackey', 'Beat').id,
        ...ids(['Air Balloon', 'Festival Grounds']),
        ...state.players.player.deck.filter((id) => CARD_DB[id].supertype !== 'Pokemon'),
      ];
      state.players.bot.active = makeMon(named('Mega Lucario ex'));
      expect(play(state).moves).toContain('Attack');
    });
  });
});
