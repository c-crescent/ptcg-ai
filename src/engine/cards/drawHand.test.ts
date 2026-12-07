import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { CARD_LIST } from '../../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, GameState, PlayerId } from '../types';
import { eachRow } from '../../eachRow';

const mon: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
};
const energy = basicEnergyOf('Fire')!.id;

/** The player's turn, holding `name` and `hand` more cards, with a 30-card deck on both sides. */
function setup(name: string, { hand = 3, oppHand = 3, bench = 1, oppBench = 2 } = {}) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(mon));
  state = withBench(
    state,
    'player',
    Array.from({ length: bench }, () => makeMon(mon)),
  );
  state = withActive(state, 'bot', makeMon(mon));
  state = withBench(
    state,
    'bot',
    Array.from({ length: oppBench }, () => makeMon(mon)),
  );
  for (const side of ['player', 'bot'] as const) {
    state.players[side].deck = Array.from({ length: 30 }, () => energy);
    state.players[side].hand = Array.from(
      { length: side === 'player' ? hand : oppHand },
      () => energy,
    );
  }
  state.players.player.hand.unshift(id);
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
const choose = (state: GameState, picks: number[], player: PlayerId = 'player') =>
  applyAction(state, { type: 'ResolveChoice', player, picks });
const why = (state: GameState, id: string) => trainerUnavailableReason(state, 'player', id);
const hand = (state: GameState, player: PlayerId = 'player') => state.players[player].hand.length;
const deck = (state: GameState, player: PlayerId = 'player') => state.players[player].deck.length;

describe('Awakening Drum / Hole-Digging Shovel', () => {
  it('Awakening Drum draws a card for each Ancient Pokémon in play', () => {
    const { state, id } = setup('Awakening Drum');
    const ancient = (name: string) => makeMon({ ...mon, name });
    expect(why(state, id)).toMatch(/Ancient/);
    let ready = withActive(state, 'player', ancient('Great Tusk'));
    ready = withBench(ready, 'player', [
      ancient('Roaring Moon'),
      ancient('Raging Bolt ex'),
      makeMon(mon),
    ]);
    expect(hand(play(ready, id))).toBe(3 + 3);
  });

  it('Hole-Digging Shovel discards the top 2 cards of the deck', () => {
    const { state, id } = setup('Hole-Digging Shovel');
    const done = play(state, id);
    expect(deck(done)).toBe(28);
    expect(done.players.player.discard.filter((c) => c === energy)).toHaveLength(2);
  });
});

describe("Hand Trimmer / Meddling Memo / Xerosic's Machinations", () => {
  it('Hand Trimmer: the opponent discards first, then you', () => {
    const { state, id } = setup('Hand Trimmer', { hand: 7, oppHand: 8 });
    const asked = play(state, id);
    expect(asked.pendingChoice?.player).toBe('bot');
    expect(asked.pendingChoice?.min).toBe(3);
    const next = choose(asked, [0, 1, 2], 'bot');
    expect(hand(next, 'bot')).toBe(5);
    expect(next.pendingChoice?.player).toBe('player');
    expect(next.pendingChoice?.min).toBe(2);
    const done = choose(next, [0, 1]);
    expect(hand(done)).toBe(5);
    expect(done.pendingChoice).toBeFalsy();
  });

  it('Hand Trimmer leaves a player with 5 or fewer alone, and needs the opponent to have more', () => {
    const { state, id } = setup('Hand Trimmer', { hand: 3, oppHand: 8 });
    const asked = play(state, id);
    const done = choose(asked, [0, 1, 2], 'bot');
    expect(done.pendingChoice).toBeFalsy();
    expect(hand(done)).toBe(3);
    expect(why(setup('Hand Trimmer', { oppHand: 5 }).state, id)).toMatch(/5 or fewer/);
  });

  it('Meddling Memo: the opponent puts their hand on the bottom and draws that many', () => {
    const { state, id } = setup('Meddling Memo', { oppHand: 4 });
    const marker = cardNamed('Judge').id;
    state.players.bot.hand = [marker, marker, marker, marker];
    const done = play(state, id);
    expect(hand(done, 'bot')).toBe(4);
    expect(done.players.bot.hand.includes(marker)).toBe(false);
    expect(deck(done, 'bot')).toBe(30);
    expect(done.players.bot.deck.slice(-4)).toEqual([marker, marker, marker, marker]);
    expect(why(setup('Meddling Memo', { oppHand: 0 }).state, id)).toMatch(/no cards/);
  });

  it("Xerosic's Machinations: the opponent discards down to 3", () => {
    const { state, id } = setup("Xerosic's Machinations", { oppHand: 6 });
    const asked = play(state, id);
    expect(asked.pendingChoice?.player).toBe('bot');
    expect(hand(choose(asked, [0, 1, 2], 'bot'), 'bot')).toBe(3);
    expect(why(setup("Xerosic's Machinations", { oppHand: 3 }).state, id)).toMatch(/3 or fewer/);
  });
});

describe('Carmine / Gwynn / Kofu / Naveen', () => {
  it('Carmine discards the hand and draws 5, even on the first turn', () => {
    const { state, id } = setup('Carmine', { hand: 4 });
    const done = play(state, id);
    expect(hand(done)).toBe(5);
    expect(done.players.player.discard.filter((c) => c === energy)).toHaveLength(4);
    expect(done.handDiscards?.player).toBe(1); // the board redraws the whole hand
    const first = structuredClone(state);
    first.turnNumber = 1;
    first.turn = 'player';
    expect(why(first, id)).toBeNull();
  });

  it('Gwynn discards up to 2 Pokémon without a Rule Box and draws 3 for each', () => {
    const { state, id } = setup('Gwynn', { hand: 0 });
    const ex = cardNamed('Meowth ex').id;
    const plain = cardNamed('Shaymin').id;
    state.players.player.hand.push(plain, ex, plain, plain);
    const asked = play(state, id);
    expect(asked.pendingChoice?.options).toHaveLength(3);
    const done = choose(asked, [0, 2]);
    expect(hand(done)).toBe(2 + 6);
    expect(setup('Gwynn').state && why(setup('Gwynn').state, id)).toMatch(/Rule Box/);
  });

  it('Kofu puts 2 cards on the bottom in the order picked, then draws 4', () => {
    const { state, id } = setup('Kofu', { hand: 0 });
    const a = cardNamed('Judge').id;
    const b = cardNamed("Boss's Orders").id;
    state.players.player.hand.push(a, b, energy);
    const done = choose(play(state, id), [1, 0]);
    expect(done.players.player.deck.slice(-2)).toEqual([b, a]);
    expect(hand(done)).toBe(1 + 4);
    expect(why(setup('Kofu', { hand: 2 }).state, id)).toBeNull();
    expect(why(setup('Kofu', { hand: 1 }).state, id)).toMatch(/fewer than 2/);
  });

  it('Naveen: discard any number first, then draw until 5', () => {
    const { state, id } = setup('Naveen', { hand: 2 });
    const asked = play(state, id);
    expect(asked.pendingChoice?.min).toBe(0);
    expect(hand(choose(asked, [0, 1]))).toBe(5);
    const none = choose(play(setup('Naveen', { hand: 2 }).state, id), []);
    expect(hand(none)).toBe(5);
  });

  it('Naveen with 5 or more must discard enough to draw something', () => {
    const { state, id } = setup('Naveen', { hand: 6 });
    expect(play(state, id).pendingChoice?.min).toBe(2);
    const empty = setup('Naveen', { hand: 0 });
    expect(hand(play(empty.state, id))).toBe(5);
  });
});

describe('Harlequin / Lacey / Lucian / Archer', () => {
  it('Harlequin shuffles both hands in and deals 5/3 by a coin', () => {
    const { state, id } = setup('Harlequin', { hand: 2, oppHand: 4 });
    const done = play(state, id);
    const mine = hand(done);
    expect([5, 3]).toContain(mine);
    expect(hand(done, 'bot')).toBe(mine === 5 ? 3 : 5);
    expect(deck(done) + hand(done)).toBe(30 + 2);
  });

  it('Lacey draws 4, or 8 when the opponent has 3 or fewer Prize cards left', () => {
    const { state, id } = setup('Lacey', { hand: 2 });
    state.players.bot.prizes = ['x', 'x', 'x', 'x'];
    expect(hand(play(state, id))).toBe(4);
    state.players.bot.prizes = ['x', 'x', 'x'];
    expect(hand(play(state, id))).toBe(8);
  });

  it('Lucian puts both hands on the bottom, then each flips for 6 or 3', () => {
    const { state, id } = setup('Lucian', { hand: 2, oppHand: 2 });
    const done = play(state, id);
    expect([3, 6]).toContain(hand(done));
    expect([3, 6]).toContain(hand(done, 'bot'));
    expect(deck(done) + hand(done)).toBe(32);
    const empty = setup('Lucian', { hand: 0, oppHand: 0 });
    expect(why(empty.state, id)).toMatch(/Neither/);
  });

  it("Team Rocket's Archer needs a Team Rocket's Pokémon Knocked Out last turn", () => {
    const { state, id } = setup("Team Rocket's Archer", { hand: 2, oppHand: 4 });
    expect(why(state, id)).toMatch(/Knocked Out/);
    state.knockedOutNames = [
      { player: 'player', name: "Team Rocket's Mewtwo ex", turn: state.turnNumber - 1 },
    ];
    expect(why(state, id)).toBeNull();
    const done = play(state, id);
    expect(hand(done)).toBe(5);
    expect(hand(done, 'bot')).toBe(3);
    state.knockedOutNames = [
      { player: 'player', name: "Team Rocket's Mewtwo ex", turn: state.turnNumber - 3 },
    ];
    expect(why(state, id)).toMatch(/Knocked Out/);
  });
});

describe('Iris / Morty / Ariana / Lt. Surge', () => {
  it("Iris's Fighting Spirit discards a card, then draws until 6", () => {
    const { state, id } = setup("Iris's Fighting Spirit", { hand: 3 });
    const done = choose(play(state, id), [0]);
    expect(hand(done)).toBe(6);
    expect(why(setup("Iris's Fighting Spirit", { hand: 7 }).state, id)).toMatch(/enough/);
    expect(why(setup("Iris's Fighting Spirit", { hand: 0 }).state, id)).toMatch(/no other card/);
  });

  it("Morty's Conviction discards a card and draws for each opposing Benched Pokémon", () => {
    const { state, id } = setup("Morty's Conviction", { hand: 2, oppBench: 3 });
    const done = choose(play(state, id), [0]);
    expect(hand(done)).toBe(1 + 3);
    expect(why(setup("Morty's Conviction", { oppBench: 0 }).state, id)).toMatch(/Benched/);
  });

  it("Team Rocket's Ariana draws until 5, or 8 with only Team Rocket's Pokémon", () => {
    const { state, id } = setup("Team Rocket's Ariana", { hand: 2 });
    expect(hand(play(state, id))).toBe(5);
    const rocket = (n: string) => makeMon({ ...mon, name: n });
    let all = withActive(state, 'player', rocket("Team Rocket's Mewtwo ex"));
    all = withBench(all, 'player', [rocket("Team Rocket's Zubat")]);
    expect(hand(play(all, id))).toBe(8);
    expect(why(setup("Team Rocket's Ariana", { hand: 5 }).state, id)).toMatch(/enough/);
  });

  it("Lt. Surge's Bargain: the opponent says yes and each takes a Prize card, or no and you draw 4", () => {
    const { state, id } = setup("Lt. Surge's Bargain", { hand: 1 });
    state.players.player.prizes = ['a', 'b', 'c'].map(() => energy);
    state.players.bot.prizes = ['a', 'b', 'c'].map(() => energy);
    const asked = play(state, id);
    expect(asked.pendingChoice?.player).toBe('bot');
    const yes = choose(asked, [0], 'bot');
    expect(yes.players.player.prizes).toHaveLength(2);
    expect(yes.players.bot.prizes).toHaveLength(2);
    expect(hand(yes)).toBe(1 + 1);
    const no = choose(asked, [1], 'bot');
    expect(hand(no)).toBe(1 + 4);
    expect(no.players.player.prizes).toHaveLength(3);
  });

  it('the bot, asked, says yes only when it is not ahead', () => {
    const { state, id } = setup("Lt. Surge's Bargain", { hand: 1 });
    state.players.player.prizes = [energy, energy, energy];
    state.players.bot.prizes = [energy, energy, energy];
    const asked = play(state, id);
    expect(chooseAction(asked, 'bot')).toMatchObject({ picks: [0] });
    asked.players.bot.prizes = [energy];
    expect(chooseAction(asked, 'bot')).toMatchObject({ picks: [1] });
  });
});

describe('the bot with the draw and hand cards', () => {
  it('every choice has a legal bot answer', () =>
    eachRow(
      [
        ['Hand Trimmer', { oppHand: 8, hand: 1 }],
        ['Gwynn', { hand: 1 }],
        ['Kofu', { hand: 3 }],
        ['Naveen', { hand: 6 }],
        ["Xerosic's Machinations", { oppHand: 6 }],
        ["Iris's Fighting Spirit", { hand: 3 }],
      ],
      (name, options) => {
        const { state, id } = setup(name, options);
        state.players.player.hand.push(cardNamed('Shaymin').id);
        let current = play(state, id);
        for (let guard = 0; current.pendingChoice && guard < 5; guard++) {
          const who = current.pendingChoice.player;
          const next = applyAction(current, chooseAction(current, who));
          expect(next).not.toBe(current);
          current = next;
        }
        expect(current.pendingChoice).toBeFalsy();
      },
    ));
});
