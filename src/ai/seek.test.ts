import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction } from '../engine/actions';
import type { Action } from '../engine/actions';
import {
  advanceTo,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState } from '../engine/types';
import { chooseAction } from './bot';
import { copyTargetPicks, keptForStack } from './seek';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const psychic = named('Psychic Energy').id;
const kyurem = cardNamed('Kyurem', 'Trifrost').id;
const SEEK = cardNamed('Slowking', 'Seek Inspiration').attacks!.findIndex(
  (a) => a.name === 'Seek Inspiration',
);

/** The bot's Slowking Active with [P][P] (no Super Psy Bolt), against a 100 HP Active. */
function game(hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Slowking' };
  const king = makeMon(cardNamed('Slowking', 'Seek Inspiration'), {
    energyCards: [psychic, psychic],
  });
  state = withActive(state, 'bot', king);
  state = withBench(state, 'bot', []);
  state = withHand(state, 'bot', hand);
  const target = makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp: 100,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);
  state = withActive(state, 'player', target);
  state = withBench(state, 'player', []);
  state.turnFlags.energyAttached = true;
  return state;
}

/** The bot's moves until it attacks (or 10 moves). */
function movesToAttack(state: GameState): { moves: Action[]; state: GameState } {
  const moves: Action[] = [];
  for (let i = 0; i < 10 && !state.turnFlags.attacked && state.turn === 'bot'; i++) {
    const action = chooseAction(state, 'bot');
    moves.push(action);
    if (action.type === 'Attack' || action.type === 'EndTurn') break;
    state = applyAction(state, action);
  }
  return { moves, state };
}

describe('Slowking stacks the top card for Seek Inspiration', () => {
  it('puts Kyurem on top with Academy at Night, then copies it', () => {
    const state = game([kyurem]);
    state.stadium = named('Academy at Night').id;
    const { moves, state: last } = movesToAttack(state);
    expect(moves[0].type).toBe('UseStadium');
    expect(last.players.bot.deck[0]).toBe(kyurem);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
  });

  it("holds Lillie's when only Ciphermaniac's can stack, and puts Kyurem on top", () => {
    const lillie = named("Lillie's Determination").id;
    const cipher = named("Ciphermaniac's Codebreaking").id;
    const state = game([lillie, cipher]);
    state.players.bot.deck.push(kyurem);
    const { moves, state: last } = movesToAttack(state);
    expect(moves.some((m) => m.type === 'UseTrainer' && m.cardId === lillie)).toBe(false);
    expect(moves[0]).toMatchObject({ type: 'UseTrainer', cardId: cipher });
    expect(last.players.bot.deck[0]).toBe(kyurem);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
  });

  it('holds Academy at Night until it stacks, plays Ultra Ball when an attach enables Seek, attaches to the Benched Slowking over a doomed Active', () => {
    const academy = named('Academy at Night').id;
    const ultra = named('Ultra Ball').id;
    const lillie = named("Lillie's Determination").id;
    const boomerang = named('Boomerang Energy').id;
    const king = cardNamed('Slowking', 'Seek Inspiration');
    // No Energy and none to attach: Academy at Night stays in the hand.
    const held = game([academy]);
    held.players.bot.active!.energyCards = [];
    expect(chooseAction(held, 'bot')).not.toMatchObject({ type: 'UseTrainer', cardId: academy });
    // One Energy short with one in hand: Ultra Ball is kept for the stack, and finds Kyurem.
    const short = game([ultra, psychic, boomerang, boomerang]);
    short.stadium = academy;
    short.players.bot.active!.energyCards = [psychic];
    short.turnFlags.energyAttached = false;
    short.players.bot.deck.push(kyurem);
    expect(keptForStack(short, 'bot', ultra)).toBe(true);
    const { moves } = movesToAttack(short);
    expect(moves.some((m) => m.type === 'UseTrainer' && CARD_DB[m.cardId].name === 'Ultra Ball')).toBe(true);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
    // Lillie's would shuffle away Boomerang Energy that can't save the Active: onto the Benched Slowking first.
    const shuffle = game([lillie, boomerang]);
    shuffle.players.bot.active!.energyCards = [];
    shuffle.players.bot.active!.damageCounters = 10;
    shuffle.players.player.active!.card = {
      ...shuffle.players.player.active!.card,
      attacks: [{ name: 'Hit', cost: ['Colorless'], damage: 30, text: '' }],
    };
    shuffle.players.player.active!.energyCards = [psychic];
    shuffle.players.bot.bench = [makeMon(king)];
    shuffle.turnFlags.energyAttached = false;
    expect(chooseAction(shuffle, 'bot')).toMatchObject({ type: 'AttachEnergy', cardId: boomerang, target: 0 });
    // With no shuffle too: Slowking on the Bench gets it, rather than the hand keeping it.
    shuffle.players.bot.hand = [boomerang];
    expect(chooseAction(shuffle, 'bot')).toMatchObject({ type: 'AttachEnergy', cardId: boomerang, target: 0 });
    // The main attacker before the secondary one: the Slowking, not the Benched Mega Kangaskhan ex in front of it.
    shuffle.players.bot.bench = [makeMon(named('Mega Kangaskhan ex')), makeMon(king)];
    expect(chooseAction(shuffle, 'bot')).toMatchObject({ type: 'AttachEnergy', cardId: boomerang, target: 1 });
  });

  it("finishes Dragapult ex with Lillie's Clefairy ex: Wondrous Patch, the attachment, a Basic benched for Full Moon Rondo", () => {
    const patch = named('Wondrous Patch').id;
    const slowpoke = named('Slowpoke').id;
    const state = game([patch, psychic, slowpoke]);
    state.deckNames = { bot: 'Slowking', player: 'Dragapult' };
    state.turnFlags.energyAttached = false;
    state.players.bot.discard = [psychic];
    // Kangaskhan Active retreats for free (Skyliner) into Clefairy, which has no Energy yet.
    state.players.bot.active = makeMon(named('Mega Kangaskhan ex'));
    // (Wondrous Patch would put its Energy on the Benched Slowpoke, but for the Knock Out. Run Errand draws Tools.)
    state.players.bot.bench = [
      makeMon(named('Latias ex')),
      makeMon(named('Slowpoke')),
      makeMon(named("Lillie's Clefairy ex")),
    ];
    state.players.bot.deck = Array.from({ length: 10 }, () => named('Powerglass').id);
    state.players.player.active = makeMon(named('Dragapult ex'));
    state.players.player.bench = [1, 2, 3].map(() => makeMon(named('Dreepy')));
    // 6 Benched Pokemon: (20 + 120) x 2 is 280, short of 320. A 7th makes it 320.
    const { moves, state: set } = movesToAttack(state);
    expect(moves.some((m) => m.type === 'UseTrainer' && m.cardId === patch)).toBe(true);
    expect(moves.some((m) => m.type === 'PlayBasicToBench' && m.cardId === slowpoke)).toBe(true);
    expect(set.players.bot.active?.card.name).toBe("Lillie's Clefairy ex");
    expect(moves.at(-1)).toMatchObject({ type: 'Attack' });
    const hit = applyAction(set, moves.at(-1)!);
    expect(hit.players.player.discard.some((id) => CARD_DB[id].name === 'Dragapult ex')).toBe(true);
  });

  it("stacks next turn's Seek with Ciphermaniac's when it can't attack: the missing Energy on top, Kyurem under it", () => {
    const lillie = named("Lillie's Determination").id;
    const cipher = named("Ciphermaniac's Codebreaking").id;
    // Slowking one Energy short, none in hand: Ciphermaniac's (not Lillie's) puts Psychic Energy over Kyurem.
    const state = game([lillie, cipher]);
    state.players.bot.active!.energyCards = [psychic];
    state.players.bot.deck.push(psychic, kyurem);
    const { moves, state: set } = movesToAttack(state);
    expect(moves.some((m) => m.type === 'UseTrainer' && m.cardId === lillie)).toBe(false);
    expect(moves[0]).toMatchObject({ type: 'UseTrainer', cardId: cipher });
    expect(set.players.bot.deck.slice(0, 2).map((id) => CARD_DB[id].name)).toEqual(['Psychic Energy', 'Kyurem']);
    expect(moves.at(-1)).toMatchObject({ type: 'EndTurn' });
    // Next turn, after drawing the Energy: attach it, then Seek Inspiration copies Kyurem.
    let next = applyAction(set, { type: 'EndTurn', player: 'bot' });
    next = applyAction(next, { type: 'EndTurn', player: 'player' });
    expect(next.turn).toBe('bot');
    expect(next.players.bot.deck[0]).toBe(kyurem);
    const { moves: after } = movesToAttack(next);
    expect(after[0]).toMatchObject({ type: 'AttachEnergy', target: 'active' });
    expect(after.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
  });

  it("breaks Trifrost and Thunder Raid ties by the opponent's important pieces, then live Abilities", () => {
    const state = game([]);
    state.deckNames = { bot: 'Slowking', player: 'Dragapult' };
    const drakloak = makeMon(named('Drakloak'));
    const other = makeMon({
      ...named('Drakloak'),
      name: 'Nobody',
      hp: 60,
      evolvesFrom: undefined,
    } as CardDef);
    state.players.player.bench = [other, drakloak];
    const choice = {
      player: 'bot' as const,
      source: 'Trifrost',
      prompt: '',
      options: [0, 1].map((slot) => ({ kind: 'pokemon' as const, owner: 'player' as const, slot })),
      min: 1,
      max: 1,
      handler: 'trifrost',
      data: { damage: 110 },
    };
    expect(copyTargetPicks(state, 'bot', choice)).toEqual([1]);
    // Thunder Raid: Abilities still at work first (the user: Fezandipiti > Latias > Clefairy > Meowth).
    const exes = ['Meowth ex', "Lillie's Clefairy ex", 'Latias ex', 'Fezandipiti ex'];
    state.players.player.bench = exes.map((name) => makeMon(named(name)));
    const raid = {
      ...choice,
      source: 'Thunder Raid',
      handler: 'attackTarget',
      min: 4,
      data: { damage: 210 },
    };
    raid.options = [0, 1, 2, 3].map((slot) => ({
      kind: 'pokemon' as const,
      owner: 'player' as const,
      slot,
    }));
    expect(copyTargetPicks(state, 'bot', raid)).toEqual([3, 2, 1, 0]);
  });
});
