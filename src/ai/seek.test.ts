import { ethansTyphlosion } from './strategy/ethansTyphlosion';
import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { applyAction, createInitialState } from '../engine/actions';
import { OPPONENT_DECKS } from '../opponents';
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
import { chooseAction, chooseSetupAction } from './bot';
import { copyTargetPicks, glassFirst, idleSurfer, keptForStack, switchUnstick } from './seek';
import { recoverCard } from './box';
import { energyByRule } from './moves';
import { planFor } from './plan';
import { seekLine } from './seekLine';
import { threatTo, threatNextTurn } from './threat';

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

describe('Slowking gets a second Energy onto one Slowpoke before a first onto another', () => {
  it('the bare Slowpoke listed first waits', () => {
    const telepathic = named('Telepathic Psychic Energy').id;
    const target = (hand: string, charged: string[]) => {
      const poke = CARD_DB['SCR-57'];
      const state = withBench(withActive(game([hand]), 'bot', makeMon(named('Latias ex'))), 'bot', [
        makeMon(poke),
        makeMon(poke, { energyCards: charged }),
      ]);
      state.turnFlags.energyAttached = false;
      state.players.bot.deck.push(cardNamed('Slowking', 'Seek Inspiration').id);
      const action = energyByRule(state, 'bot', planFor(state, 'bot')!);
      return action?.type === 'AttachEnergy' ? action.target : null;
    };
    expect(target(psychic, [telepathic])).toBe(1);
    // With 2 already on it, the bare one gets the next, a Boomerang Energy too.
    expect(target(named('Boomerang Energy').id, [telepathic, psychic])).toBe(0);
  });

  it("a finished attacker still comes before the Quilava next to it (Ethan's Typhlosion game 12, turn 5)", () => {
    const fire = named('Fire Energy').id;
    const state = withBench(withActive(game([fire]), 'bot', makeMon(named('Latias ex'))), 'bot', [
      makeMon(named("Ethan's Typhlosion")),
      makeMon(named("Ethan's Quilava")),
    ]);
    state.turnFlags.energyAttached = false;
    state.players.bot.deck.push(named("Ethan's Typhlosion").id);
    expect(energyByRule(state, 'bot', ethansTyphlosion)).toMatchObject({ type: 'AttachEnergy', target: 0 });
  });
});

describe('Slowking stacks the top card for Seek Inspiration', () => {
  it('puts Kyurem on top with Academy at Night, then copies it', () => {
    // (A Benched Slowpoke: a lone Active would bench the Kyurem.)
    const state = withBench(game([kyurem]), 'bot', [makeMon(cardNamed('Slowpoke'))]);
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

  it('vs Dragapult: Powerglass before a stacked Seek, no Super Psy Bolt Energy Trifrost would strip, Switch into Kangaskhan, no Energy on Kangaskhan, evolutions in the threat', () => {
    const glass = named('Powerglass').id;
    const academy = named('Academy at Night').id;
    // Kyurem stacked with Academy at Night: Powerglass goes on first, so a Basic Psychic comes back after Trifrost.
    const stacked = game([kyurem, glass]);
    stacked.stadium = academy;
    expect(glassFirst(stacked, 'bot')).toMatchObject({ type: 'AttachTool', cardId: glass, target: 'active' });
    const { moves } = movesToAttack(stacked);
    const glassAt = moves.findIndex((m) => m.type === 'AttachTool' && m.cardId === glass);
    expect(glassAt).toBeGreaterThanOrEqual(0);
    expect(glassAt).toBeLessThan(moves.length - 1);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
    // A third Psychic would give Super Psy Bolt (1 Knock Out), but the stacked Trifrost takes 3 (and would discard
    // it): the Energy isn't put on the Active (game 14).
    const bolt = game([kyurem, psychic]);
    bolt.stadium = academy;
    bolt.turnFlags.energyAttached = false;
    bolt.players.bot.bench = [makeMon(named('Slowpoke'))];
    bolt.players.player.bench = [makeMon(named('Dreepy')), makeMon(named('Dreepy'))];
    const { moves: boltMoves } = movesToAttack(bolt);
    expect(boltMoves.some((m) => m.type === 'AttachEnergy' && m.target === 'active')).toBe(false);
    expect(boltMoves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
    // A Slowking with 1 Energy and no Seek can't pay its retreat of 3: a Switch goes to Kangaskhan to draw.
    const stuck = game([]);
    stuck.players.bot.active!.energyCards = [psychic];
    stuck.players.bot.bench = [makeMon(named('Slowpoke')), makeMon(named('Mega Kangaskhan ex'))];
    expect(switchUnstick(stuck, 'bot')).toBe(1);
    // Kangaskhan Active with nothing to power on the Bench: the Energy stays in the hand (the owner).
    const drawer = game([psychic]);
    drawer.turnFlags.energyAttached = false;
    drawer.players.bot.active = makeMon(named('Mega Kangaskhan ex'));
    drawer.players.bot.bench = [makeMon(named('Latias ex'))];
    const { moves: drawerMoves } = movesToAttack(drawer);
    expect(drawerMoves.some((m) => m.type === 'AttachEnergy' && m.target === 'active')).toBe(false);
    // A Benched Drakloak with its Energy threatens as the Dragapult ex it may become (Phantom Dive for 200).
    const threat = game([]);
    threat.deckNames = { bot: 'Slowking', player: 'Dragapult' };
    threat.deckLists = { bot: [], player: [named('Dragapult ex').id] };
    threat.players.player.bench = [
      makeMon(named('Drakloak'), { energyCards: [named('Fire Energy').id, psychic] }),
    ];
    const king = threat.players.bot.active!;
    expect(threatNextTurn(threat, 'bot', king)).toBeGreaterThan(threatTo(threat, 'bot', king));
    expect(threatNextTurn(threat, 'bot', king)).toBeGreaterThanOrEqual(200);
  });

  it('vs Dragapult: Boomerang for a stacked Seek, the Seek Energy kept through discards, a lone Active benched, the turn\'s Lillie\'s kept', () => {
    const academy = named('Academy at Night').id;
    const telepathic = named('Telepathic Psychic Energy').id;
    const boomerang = named('Boomerang Energy').id;
    const noSlowpoke = (state: GameState) => {
      state.players.bot.deck = state.players.bot.deck.filter((id) => CARD_DB[id].name !== 'Slowpoke');
    };
    // The Slowking can Seek into Kyurem already: the turn's Energy is Boomerang (it comes back after Trifrost), not
    // the Telepathic that Trifrost would strip (game 6); with no Boomerang, the Telepathic stays in hand.
    const ready = game([kyurem, telepathic, boomerang]);
    ready.stadium = academy;
    ready.turnFlags.energyAttached = false;
    ready.players.bot.bench = [makeMon(named('Mega Kangaskhan ex'))];
    ready.players.player.bench = [makeMon(named('Dreepy')), makeMon(named('Dreepy'))];
    noSlowpoke(ready);
    const { moves: readyMoves } = movesToAttack(ready);
    expect(readyMoves).toContainEqual(expect.objectContaining({ type: 'AttachEnergy', cardId: boomerang, target: 'active' }));
    expect(readyMoves).not.toContainEqual(expect.objectContaining({ cardId: telepathic, target: 'active' }));
    expect(readyMoves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
    const noBoomerang = game([kyurem, telepathic]);
    noBoomerang.stadium = academy;
    noBoomerang.turnFlags.energyAttached = false;
    noBoomerang.players.bot.bench = [makeMon(named('Mega Kangaskhan ex'))];
    noSlowpoke(noBoomerang);
    const { moves: benchMoves } = movesToAttack(noBoomerang);
    expect(benchMoves).not.toContainEqual(expect.objectContaining({ cardId: telepathic, target: 'active' }));
    // One Energy short of the Seek: the Energy in hand is kept through Ultra Ball's discards (game 6 threw it away).
    const short = game([kyurem, telepathic]);
    short.stadium = academy;
    short.turnFlags.energyAttached = false;
    short.players.bot.active!.energyCards = [boomerang];
    expect(keptForStack(short, 'bot', telepathic)).toBe(true);
    // A lone Kyurem that Dragapult ex Knocks Out next turn: Fezandipiti ex is benched rather than lose the game.
    const lone = game([named('Fezandipiti ex').id]);
    lone.players.bot.active = makeMon(named('Kyurem'));
    lone.players.player.active = makeMon(named('Dragapult ex'), {
      energyCards: [named('Fire Energy').id, psychic],
    });
    const { moves: loneMoves } = movesToAttack(lone);
    expect(loneMoves[0]).toMatchObject({ type: 'PlayBasicToBench' });
    // Ultra Ball with Powerglass, two Ciphermaniac's and the turn's only Lillie's: Lillie's stays (games 53, 59).
    const ball = named('Ultra Ball').id;
    const cipher = named("Ciphermaniac's Codebreaking").id;
    const lillie = named("Lillie's Determination").id;
    const early = game([ball, cipher, cipher, lillie, named('Powerglass').id]);
    early.turnFlags.supporterPlayed = false;
    early.players.bot.active!.energyCards = [];
    const played = applyAction(early, { type: 'UseTrainer', player: 'bot', cardId: ball });
    const discard = chooseAction(played, 'bot');
    expect(discard.type).toBe('ResolveChoice');
    const picked = (discard as { picks: number[] }).picks.map((i) => {
      const option = played.pendingChoice!.options[i];
      return option.kind === 'hand' ? CARD_DB[option.cardId].name : '';
    });
    expect(picked).not.toContain("Lillie's Determination");
    // Ultra Ball before the turn's attachment with two Psychic Energy, Powerglass and Academy at Night: one Psychic
    // stays for the attachment (game 250 threw both away on turn 1).
    const energy = game([ball, psychic, psychic, named('Powerglass').id, academy]);
    energy.turnFlags.energyAttached = false;
    energy.players.bot.active!.energyCards = [];
    const balled = applyAction(energy, { type: 'UseTrainer', player: 'bot', cardId: ball });
    const thrown = (chooseAction(balled, 'bot') as { picks: number[] }).picks.map((i) => {
      const option = balled.pendingChoice!.options[i];
      return option.kind === 'hand' ? CARD_DB[option.cardId].name : '';
    });
    expect(thrown.filter((name) => name === 'Psychic Energy')).toHaveLength(1);
  });

  it("vs Dragapult: no copy target as the opening Active beside another Basic; Ciphermaniac's stacks a Slowking from the deck over Kyurem, not over a Lillie's in hand", () => {
    const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
    const opening = (names: string[]) => {
      let state = createInitialState(7, {
        playerDeck: deckOf('Dragapult'),
        botDeck: deckOf('Slowking'),
        deckNames: { player: 'Dragapult', bot: 'Slowking' },
      });
      state = withHand(state, 'bot', names.map((name) => named(name).id));
      const action = chooseSetupAction({ ...state, firstPlayer: 'bot' }, 'bot');
      return action?.type === 'SetActive' ? CARD_DB[action.cardId].name : null;
    };
    expect(opening(['Kyurem', 'Slowpoke', 'Latias ex'])).toBe('Latias ex');
    expect(opening(['Zeraora', 'Kyurem', 'Slowpoke'])).toBe('Slowpoke');
    expect(opening(['Kyurem', 'Meowth ex'])).toBe('Meowth ex');
    // An Active Slowpoke with one Energy, another in hand, no Slowking in hand (game 0): Slowking on top, drawn next
    // turn, Kyurem under it.
    const cipher = named("Ciphermaniac's Codebreaking").id;
    const king = cardNamed('Slowking', 'Seek Inspiration').id;
    const pokeGame = (hand: string[]) => {
      const state = game(hand);
      state.players.bot.active = makeMon(named('Slowpoke'), { energyCards: [psychic] });
      state.players.bot.active.turnPlayed = 0;
      // (A Benched Slowpoke: a lone Active would dig for a Basic.)
      state.players.bot.bench = [makeMon(named('Slowpoke'))];
      state.players.bot.deck = [...state.players.bot.deck.filter((id) => !CARD_DB[id].name.startsWith('Slow')), king, kyurem];
      return state;
    };
    const { moves, state: set } = movesToAttack(pokeGame([cipher, psychic]));
    expect(moves.some((m) => m.type === 'UseTrainer' && m.cardId === cipher)).toBe(true);
    expect(set.players.bot.deck.slice(0, 2).map((id) => CARD_DB[id].name)).toEqual(['Slowking', 'Kyurem']);
    const lillie = named("Lillie's Determination").id;
    const { moves: held } = movesToAttack(pokeGame([cipher, psychic, lillie]));
    expect(held.some((m) => m.type === 'UseTrainer' && m.cardId === cipher)).toBe(false);
  });
  it("vs Dragapult: idle Ciphermaniac's and Surfer, the doomed Active's Energy onto a Benched Slowpoke, a Seek read from the deck alone, a stack drawn next turn stacked again", () => {
    const cipher = named("Ciphermaniac's Codebreaking").id;
    const king = cardNamed('Slowking', 'Seek Inspiration').id;
    const names = (state: GameState, n: number) => state.players.bot.deck.slice(0, n).map((id) => CARD_DB[id].name);
    // Latias ex Active with nothing to attack with, a Benched Slowpoke, no Energy or Slowking in hand: Ciphermaniac's
    // puts Psychic Energy on top, then Slowking (game 28 held it two turns).
    const idle = game([cipher, named('Night Stretcher').id, kyurem, named('Academy at Night').id]);
    idle.players.bot.active = makeMon(named('Latias ex'));
    idle.players.bot.bench = [makeMon(named('Slowpoke'))];
    idle.players.bot.deck.push(psychic, king);
    const { moves: idleMoves, state: idled } = movesToAttack(idle);
    expect(idleMoves).toContainEqual(expect.objectContaining({ type: 'UseTrainer', cardId: cipher }));
    expect(names(idled, 2)).toEqual(['Psychic Energy', 'Slowking']);
    // With 2 cards left in hand, Lillie's (8 cards) goes on top first.
    const small = game([cipher, kyurem, named('Academy at Night').id]);
    small.players.bot.active = makeMon(named('Latias ex'));
    small.players.bot.bench = [makeMon(named('Slowpoke'))];
    small.players.bot.deck.push(named("Lillie's Determination").id, psychic, king);
    expect(names(movesToAttack(small).state, 1)).toEqual(["Lillie's Determination"]);
    // A stuck Meowth ex with 2 cards in hand: Surfer brings Benched Kangaskhan in, which then uses Run Errand.
    const surfer = named('Surfer').id;
    const stuck = game([surfer, kyurem]);
    stuck.players.bot.active = makeMon(named('Meowth ex'));
    stuck.players.bot.bench = [makeMon(named('Slowpoke')), makeMon(named('Mega Kangaskhan ex'))];
    const { moves: surfed, state: afterSurf } = movesToAttack(stuck);
    expect(surfed[0]).toMatchObject({ type: 'UseTrainer', cardId: surfer });
    expect(afterSurf.players.bot.active!.card.name).toBe('Mega Kangaskhan ex');
    expect(afterSurf.turnFlags.abilitiesUsed).toContain('name:Run Errand');
    // An Active Slowking that Dragapult ex Knocks Out next turn, the Energy no attack: onto the Benched Slowpoke.
    const boomerang = named('Boomerang Energy').id;
    const doomed = game([boomerang]);
    doomed.turnFlags.energyAttached = false;
    doomed.players.bot.active!.energyCards = [];
    doomed.players.bot.bench = [makeMon(named('Slowpoke'))];
    doomed.players.player.active = makeMon(named('Dragapult ex'), { energyCards: [named('Fire Energy').id, psychic] });
    expect(movesToAttack(doomed).moves).toContainEqual(expect.objectContaining({ type: 'AttachEnergy', cardId: boomerang, target: 0 }));
    // Every copy target in the Prizes, none in the deck: Super Psy Bolt, not a blind Seek (game 21).
    const late = game([]);
    late.players.bot.active!.energyCards = [psychic, psychic, psychic];
    late.players.bot.deck = late.players.bot.deck.filter((id) => CARD_DB[id].supertype !== 'Pokemon');
    late.players.bot.prizes = [kyurem, kyurem, ...late.players.bot.prizes.slice(2)];
    const bolt = cardNamed('Slowking', 'Seek Inspiration').attacks!.findIndex((a) => a.name === 'Super Psy Bolt');
    expect(movesToAttack(late).moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: bolt });
    // Kyurem known on top, but Slowking one Energy short with none in hand: it would only be drawn, so Ciphermaniac's
    // stacks again, the Energy over a copy target (game 201).
    const known = game([cipher]);
    known.players.bot.active!.energyCards = [psychic];
    known.players.bot.deck = [kyurem, ...known.players.bot.deck, psychic, kyurem];
    known.players.bot.stacked = { deck: [...known.players.bot.deck], count: 1 };
    const { moves: again, state: restacked } = movesToAttack(known);
    expect(again).toContainEqual(expect.objectContaining({ type: 'UseTrainer', cardId: cipher }));
    expect(names(restacked, 2)).toEqual(['Psychic Energy', 'Kyurem']);
  });

  it("vs Dragapult going second: Telepathic onto a Latias ex that has an Energy, Ultra Ball for Kangaskhan past the kept cards, Ciphermaniac's takes 2 cards with nothing wanted left", () => {
    const telepathic = named('Telepathic Psychic Energy').id;
    const king = cardNamed('Slowking', 'Seek Inspiration').id;
    const slowpoke = named('Slowpoke').id;
    // No Slowpoke in play, Latias ex already holding a Patched Psychic: Telepathic still goes on it for 2 Slowpokes
    // (game 287 held two all turn).
    const patched = game([telepathic]);
    patched.turnFlags.energyAttached = false;
    patched.players.bot.active = makeMon(named('Mega Kangaskhan ex'));
    patched.players.bot.bench = [makeMon(named('Latias ex'), { energyCards: [psychic] })];
    patched.players.bot.deck.push(slowpoke, slowpoke, king);
    expect(movesToAttack(patched).moves).toContainEqual(
      expect.objectContaining({ type: 'AttachEnergy', cardId: telepathic, target: 0 }),
    );
    // A Meowth ex Active (free retreat with Latias ex), only kept cards to discard: Ultra Ball takes Kangaskhan, which
    // comes in for Run Errand (game 85).
    const ball = named('Ultra Ball').id;
    const errand = game([ball, telepathic, named('Boomerang Energy').id]);
    errand.players.bot.active = makeMon(named('Meowth ex'));
    errand.players.bot.bench = [makeMon(named('Latias ex')), makeMon(named('Slowpoke'))];
    errand.players.bot.deck.push(named('Mega Kangaskhan ex').id, king);
    const { moves: errandMoves, state: errandAfter } = movesToAttack(errand);
    expect(errandMoves[0]).toMatchObject({ type: 'UseTrainer', cardId: ball });
    expect(errandAfter.turnFlags.abilitiesUsed).toContain('name:Run Errand');
    // An idle Ciphermaniac's with no wanted card or copy target left in the deck still takes 2 (seed 1064 took 1, an
    // illegal answer).
    const cipher = named("Ciphermaniac's Codebreaking").id;
    const dry = game([cipher, kyurem]);
    dry.players.bot.active = makeMon(named('Latias ex'));
    dry.players.bot.bench = [makeMon(named('Slowpoke'))];
    dry.players.bot.deck = Array.from({ length: 6 }, () => named('Poké Pad').id);
    dry.players.bot.prizes = [king, ...dry.players.bot.prizes.slice(1)];
    const search = movesToAttack(dry).moves.find((m) => m.type === 'ResolveSearch');
    expect(search).toMatchObject({ picks: [expect.any(Number), expect.any(Number)] });
  });

  it('plays the turn that needs two routes together, and Surfer over a worthless attack', () => {
    const [patch, ball, academy, surfer] = [
      'Wondrous Patch',
      'Ultra Ball',
      'Academy at Night',
      'Surfer',
    ].map((name) => named(name).id);
    // Ultra Ball discards a Psychic (and a Switch) for Kyurem, and Wondrous Patch puts it on the Benched Slowking.
    const both = game([patch, ball, academy, psychic, psychic, named('Switch').id]);
    both.turnFlags.energyAttached = false;
    const side = both.players.bot;
    side.bench = [makeMon(cardNamed('Slowking', 'Seek Inspiration'))];
    side.active = makeMon(named('Latias ex'));
    side.discard = [];
    side.deck.push(kyurem);
    expect(seekLine(both, 'bot')?.prizes).toBe(1);
    const { moves, state: after } = movesToAttack(both);
    expect(moves.at(-1)).toMatchObject({ type: 'Attack', attackIndex: SEEK });
    expect(after.players.bot.active?.card.name).toBe('Slowking');
    // The turn's attack already made: no line.
    expect(seekLine({ ...both, turnFlags: { ...both.turnFlags, attacked: true } }, 'bot')).toBeNull();
    // Slowpoke Active with an Energy and an empty discard pile: Surfer brings up the Pokemon that draws.
    const poke = game([surfer]);
    poke.players.bot.active = makeMon(named('Slowpoke'), { energyCards: [psychic] });
    poke.players.bot.bench = [makeMon(named('Latias ex')), makeMon(named('Mega Kangaskhan ex'))];
    expect(idleSurfer(poke, 'bot')).toBe(1);
  });

  it('Night Stretcher takes the one Energy Slowking is missing, else the copy target', () => {
    const king = cardNamed('Slowking', 'Seek Inspiration');
    const taken = (own: string[], hand: string[], { bench = false, doomed = false, attached = false } = {}) => {
      let state = game([named('Night Stretcher').id, ...hand]);
      const slowking = makeMon(king, { energyCards: own });
      state = withActive(state, 'bot', bench ? makeMon(named('Latias ex')) : slowking);
      state = withBench(state, 'bot', [bench ? slowking : makeMon(cardNamed('Slowpoke'))]);
      if (doomed) {
        const energyCards = [named('Fighting Energy').id, named('Fighting Energy').id];
        state = withActive(state, 'player', makeMon(named('Mega Lucario ex'), { energyCards }));
      }
      state.turnFlags.energyAttached = attached;
      state.players.bot.discard = [kyurem, psychic, psychic];
      const card = recoverCard(state, 'bot', planFor(state, 'bot')!);
      return card && CARD_DB[card].name;
    };
    const telepathic = named('Telepathic Psychic Energy').id;
    const patch = named('Wondrous Patch').id;
    // Missing: for this turn, for the next one after this turn's Telepathic, and on the Bench.
    expect(taken([psychic], [])).toBe('Psychic Energy');
    expect(taken([], [telepathic])).toBe('Psychic Energy');
    expect(taken([psychic], [], { attached: true, bench: true })).toBe('Psychic Energy');
    // Not missing: ready, in the hand, brought by Wondrous Patch, two short, or an Active that falls before it attacks.
    expect(taken([psychic, psychic], [])).toBe('Kyurem');
    expect(taken([psychic], [telepathic])).toBe('Kyurem');
    expect(taken([psychic], [patch], { bench: true })).toBe('Kyurem');
    expect(taken([], [])).toBe('Kyurem');
    expect(taken([], [telepathic], { doomed: true })).toBe('Kyurem');
  });

  it('Surfer brings up a charged Slowking with Academy at Night only when they win on the board otherwise', () => {
    const king = cardNamed('Slowking', 'Seek Inspiration');
    const fighting = named('Fighting Energy').id;
    const brought = (prizes: number, attacks: boolean) => {
      let state = game([named('Surfer').id]);
      state = withActive(state, 'bot', makeMon(named('Meowth ex')));
      state = withBench(state, 'bot', [
        makeMon(cardNamed('Slowpoke')),
        makeMon(king, { energyCards: [psychic, psychic] }),
      ]);
      const lucario = makeMon(named('Mega Lucario ex'), { energyCards: [fighting, fighting] });
      if (attacks) state = withActive(state, 'player', lucario);
      state.stadium = named('Academy at Night').id;
      state.players.bot.deck = Array(12).fill(psychic);
      state.players.player.prizes = Array(prizes).fill(psychic);
      const slot = idleSurfer(state, 'bot');
      return slot === null ? null : state.players.bot.bench[slot].card.name;
    };
    // On their last Prize whoever comes up loses the game: the Slowking, on the chance of the draw.
    expect(brought(1, true)).toBe('Slowking');
    // The Slowpoke gives up 1 of their 2 last Prizes, or nothing on their board can attack: it comes up instead.
    expect(brought(2, true)).toBe('Slowpoke');
    expect(brought(1, false)).toBe('Slowpoke');
  });

  it('never copies Destined Fight into a Pokemon with Mist Energy', () => {
    const fight = cardNamed('Annihilape', 'Destined Fight').id;
    const state = withBench(game([fight]), 'bot', [makeMon(cardNamed('Slowpoke'))]);
    state.stadium = named('Academy at Night').id;
    const seeks = (energyCards: string[]) => {
      const target = makeMon(named('Mega Lopunny ex'), { energyCards });
      return seekLine(withActive(state, 'player', target), 'bot')?.prizes ?? 0;
    };
    expect(seeks([])).toBe(3);
    expect(seeks([named('Mist Energy').id])).toBe(0);
  });
});
