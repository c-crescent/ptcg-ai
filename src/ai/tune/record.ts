import { applyAction, canPlayTrainer, createInitialState } from '../../engine/actions';
import type { Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { handLockReason } from '../../engine/lasting';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, chooseSetupAction } from '../bot';
import { AT_LOAD, beginReads, endReads, muteSwitches, readingMove } from '../exp';
import { requireCustomPlans } from '../strategy/decks';
import { keepWhy, takeWhy } from '../why';
import { env } from './env';

/**
 * One self-play game, recorded for analysis: the result and a few counts. Half the games have the subject going first,
 * and the seat (player/bot) alternates independently. Played by scripts/tune-par.mjs (through scripts/par-worker.mjs,
 * on a build of this file).
 */
const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;

export interface Record_ {
  i: number;
  seed: number;
  first: boolean;
  won: boolean | null;
  turns: number;
  pf: number; // Prizes the subject took
  pa: number; // Prizes the opponent took
  atk: Record<string, number>; // the subject's attacks by name
  oatk: Record<string, number>; // the opponent's attacks by name
  dive1: number; // the subject's own turn of the first Phantom Dive (0: none)
  lost: Record<string, number>; // the subject's Pokemon Knocked Out, by name
  took: Record<string, number>; // the opponent's Pokemon Knocked Out, by name
  ended: string; // 'prizes' | 'benchout' | 'deckout' | ''
  sup: Record<string, number>; // the subject's Trainers played
  /** The subject's attacks: the Defending Pokemon's name, and whether it was Knocked Out ('name:KO') or not. */
  hit?: Record<string, number>;
  /**
   * What followed a hit that left a Dragapult ex on 250+ damage: our next attack on it ('KO' / 'survived'), or
   * 'other' when the next attack was on a different Pokemon (the 250 was wasted or the next hit never came).
   */
  follow?: Record<string, number>;
  /** The subject's own turn (1 = its first) on which it first used each attack. */
  atk1?: Record<string, number>;
  /** Our turns 2-3 that ended without Night Joker: what was in the way ('T2:noZoroark', 'T3:zekromHand', ...). */
  gap?: Record<string, number>;
  /**
   * Secret Box: the turn it was played ('turn'), what it fetched ('got:<card>') and discarded ('cost:<card>'). Also what
   * Meowth ex's Last-Ditch Catch fetched, by turn ('meowth:T2:<card>').
   */
  box?: Record<string, number>;
  how: Record<string, number>; // the subject's Pokemon Knocked Out: 'name@active' (Active when the opponent's turn began) or 'name@bench'
  mega1: number; // the turn number the opponent first had a Mega Lucario ex in play (0: never)
  drag1: number; // the subject's own turn of its first Dragapult ex in play (0: never)
  abil: Record<string, number>; // the subject's Abilities used
  ret: Record<string, number>; // the subject's retreats: 'from>to', and 'energy' for Energy discarded by them
  hammer?: Record<string, number>;
  board?: Record<string, Record<string, number>>;
  hand?: Record<string, Record<string, number>>; // the subject's hand by name at the start of its own turns 1-3 // the subject's Pokemon in play by name at the end of its own turns 1-3 // where the subject's Crushing Hammers are at the end: deck, hand, prizes, discard
}

const inPlayNow = (state: GameState, p: PlayerId) =>
  [state.players[p].active, ...state.players[p].bench].filter(
    (x): x is NonNullable<typeof x> => !!x,
  );

/**
 * A game's moves (every action applied after the game was created, setup included) and the experiment switches
 * the bots read, each with the move it was first read on (`AT_LOAD`: before the game). `setup`: the move each
 * side's setup ended on.
 */
export interface Trace {
  moves: Action[];
  reads: Record<string, number>;
  setup: [number, number];
  /** Why the bot made each move (see why.ts), by move index; moves with no note are left out. */
  why?: Record<number, string>;
}

/** The first move a run with these switches added can play differently on (Infinity: none, the same game). */
export function divergesAt(trace: Trace, added: string[]): number {
  let first = Infinity;
  for (const name of added) {
    const at = trace.reads[name];
    if (at !== undefined) first = Math.min(first, at === AT_LOAD ? 0 : at);
  }
  return first;
}

/**
 * The same game, with its trace. With `replay` (another run's trace of this game and a move before which it can't
 * play differently), the moves before `liveFrom` are taken from that trace without asking the bots, and the bots
 * play from there: the same game as played whole, for less. The reads it returns are the other run's before
 * `liveFrom` (the game is the same up to there) and the ones seen from there on.
 */
export function playTraced(
  subject: string,
  opponent: string,
  index: number,
  baseSeed: number,
  replay?: { trace: Trace; liveFrom: number },
): { rec: Record_; trace: Trace } {
  requireCustomPlans(subject, opponent);
  const first = index % 2 === 0;
  const seat: PlayerId = (index >> 1) % 2 === 0 ? 'player' : 'bot';
  const other: PlayerId = seat === 'player' ? 'bot' : 'player';
  const seed = baseSeed + index;
  const decks = { [seat]: deckOf(subject), [other]: deckOf(opponent) } as Record<
    PlayerId,
    string[]
  >;
  let state: GameState = createInitialState(seed, {
    playerDeck: decks.player,
    botDeck: decks.bot,
    deckNames: { [seat]: subject, [other]: opponent } as Partial<Record<PlayerId, string>>,
  });
  const moves: Action[] = [];
  const liveFrom = replay?.liveFrom ?? 0;
  const recorded = replay?.trace.moves ?? [];
  const why: Record<number, string> = {};
  for (const [at, text] of Object.entries(replay?.trace.why ?? {}))
    if (Number(at) < liveFrom) why[Number(at)] = text;
  /** The bot's move, with its note kept under the move index it will have. */
  const decide = (who: PlayerId, choose: () => Action | null): Action | null => {
    takeWhy();
    muteSwitches(who !== seat && env.PAR_SIDE === 'subject');
    const action = choose();
    muteSwitches(false);
    const text = takeWhy();
    if (text && action) why[moves.length] = text;
    return action;
  };
  keepWhy(env.WHY !== '0');
  beginReads();
  const apply = (action: Action) => {
    const next = applyAction(state, action);
    if (next !== state) moves.push(action);
    return next;
  };
  state = apply({
    type: 'ChooseFirst',
    player: state.setup!.coinWinner,
    first: first ? seat : other,
  });
  // (As runBotSetup, each side in turn. A replayed side stops where it stopped in the other run.)
  const setup: [number, number] = [0, 0];
  (['player', 'bot'] as const).forEach((side, k) => {
    const ends = replay?.trace.setup[k] ?? 0;
    for (let guard = 0; guard < 60; guard += 1) {
      const n = moves.length;
      readingMove(n);
      const action =
        n < liveFrom
          ? n < ends
            ? recorded[n]
            : null
          : decide(side, () => chooseSetupAction(state, side));
      if (!action) break;
      const next = apply(action);
      if (next === state) {
        if (n < liveFrom) throw new Error(`replayed setup move rejected, seed ${seed}, move ${n}`);
        break;
      }
      state = next;
    }
    setup[k] = moves.length;
  });
  const rec: Record_ = {
    i: index,
    seed,
    first,
    won: null,
    turns: 0,
    pf: 0,
    pa: 0,
    atk: {},
    oatk: {},
    dive1: 0,
    lost: {},
    took: {},
    ended: '',
    sup: {},
    how: {},
    mega1: 0,
    drag1: 0,
    abil: {},
    ret: {},
  };
  let benchAtStart = new Set<string>();
  const inc = (m: Record<string, number>, k: string) => (m[k] = (m[k] ?? 0) + 1);
  let myTurns = 0;
  let lastKey = '';
  let boxing = false;
  let defending: { id: string; name: string; hp: number } | null = null;
  let wounded: string | null = null; // a Dragapult ex left on 250+ damage by our last hit
  for (let steps = 0; state.phase !== 'game-over' && steps < 4000; steps += 1) {
    const key = `${state.turn}:${state.turnNumber}`;
    if (key !== lastKey && state.turn === seat && state.phase === 'main') {
      lastKey = key;
      myTurns += 1;
      if (myTurns <= 3) {
        const counts: Record<string, number> = {};
        for (const id of state.players[seat].hand) inc(counts, CARD_DB[id].name);
        (rec.hand ??= {})[myTurns] = counts;
      }
    }
    if (key !== lastKey && state.turn === other && state.phase === 'main') {
      lastKey = key;
      if (defending) {
        const now = inPlayNow(state, other).find((p) => p.instanceId === defending!.id);
        inc(
          (rec.hit ??= {}),
          `${defending.name}:${now ? `+${(now.damageCounters - defending.hp) * 10}` : 'KO'}`,
        );
        if (wounded)
          inc((rec.follow ??= {}), wounded === defending.id ? (now ? 'survived' : 'KO') : 'other');
        wounded =
          now && now.card.name === 'Dragapult ex' && now.damageCounters >= 25
            ? now.instanceId
            : null;
        defending = null;
      }
      benchAtStart = new Set(state.players[seat].bench.map((p) => p.instanceId));
      if (myTurns >= 1 && myTurns <= 3) {
        const counts: Record<string, number> = {};
        for (const p of [state.players[seat].active, ...state.players[seat].bench])
          if (p) inc(counts, p.card.name);
        (rec.board ??= {})[myTurns] = counts;
      }
    }
    const inPlay = (p: PlayerId) =>
      [state.players[p].active, ...state.players[p].bench].filter((x) => !!x);
    if (!rec.mega1 && inPlay(other).some((p) => p!.card.name === 'Mega Lucario ex'))
      rec.mega1 = state.turnNumber;
    if (!rec.drag1 && inPlay(seat).some((p) => p!.card.name === 'Dragapult ex'))
      rec.drag1 = myTurns;
    const who = actingPlayer(state);
    const n = moves.length;
    readingMove(n);
    const action =
      n < liveFrom && recorded[n] ? recorded[n] : decide(who, () => chooseAction(state, who))!;
    if (action.type === 'Attack' && state.turn === who) {
      const name = state.players[who].active?.card.attacks?.[action.attackIndex]?.name ?? '?';
      inc(who === seat ? rec.atk : rec.oatk, name);
      if (who === seat && state.players[other].active)
        defending = {
          id: state.players[other].active!.instanceId,
          name: `${name}>${state.players[other].active!.card.name}`,
          hp: state.players[other].active!.damageCounters,
        };
      if (who === seat) (rec.atk1 ??= {})[name] ??= myTurns;
      if (who === seat && name === 'Phantom Dive' && !rec.dive1) rec.dive1 = myTurns;
    }
    if (
      (action.type === 'EndTurn' || (action.type === 'Attack' && state.turn === seat)) &&
      who === seat &&
      myTurns === 1
    ) {
      const items = state.players[seat].hand.filter((id) => CARD_DB[id].subtypes?.includes('Item'));
      const playable = items.filter((id) => canPlayTrainer(state, seat, id));
      inc((rec.gap ??= {}), 'T1:turns');
      for (const id of playable) inc(rec.gap!, `T1:left:${CARD_DB[id].name}`);
      for (const id of items.filter((i) => !playable.includes(i)))
        inc(rec.gap!, `T1:unplayable:${CARD_DB[id].name}`);
      if (playable.length) inc(rec.gap!, 'T1:anyLeft');
    }
    if (
      action.type === 'EndTurn' &&
      who === seat &&
      (myTurns === 2 || myTurns === 3) &&
      !rec.atk1?.['Night Joker']
    ) {
      const me = state.players[seat];
      const mons = [me.active, ...me.bench].filter((p) => !!p);
      const zoroarks = mons.filter((p) => p!.card.name === "N's Zoroark ex");
      const most = Math.max(-1, ...zoroarks.map((p) => p!.energyCards.length));
      const hand = (n: string) => me.hand.some((id) => CARD_DB[id].name === n);
      const reasons = [
        zoroarks.length === 0
          ? mons.some((p) => p!.card.name === "N's Zorua")
            ? 'zoruaOnly'
            : 'noZorua'
          : '',
        zoroarks.length > 0 && most < 2 ? `energy${most}` : '',
        !mons.some((p) => p!.card.name === "N's Zekrom")
          ? hand("N's Zekrom")
            ? 'zekromHand'
            : 'noZekrom'
          : '',
        zoroarks.length > 0 && most >= 2 && me.active?.card.name !== "N's Zoroark ex"
          ? 'notActive'
          : '',
        handLockReason(state, seat, 'Item') ? 'itemLock' : '',
        me.bench.length >= me.benchLimit ? 'benchFull' : '',
      ].filter(Boolean);
      for (const r of reasons.length ? reasons : ['other'])
        inc((rec.gap ??= {}), `T${myTurns}:${r}`);
      inc(rec.gap!, `T${myTurns}:turns`);
    }
    if (action.type === 'UseTrainer' && who === seat) inc(rec.sup, CARD_DB[action.cardId].name);
    if (action.type === 'UseAbility' && who === seat) {
      const p =
        action.target === 'active'
          ? state.players[seat].active
          : state.players[seat].bench[action.target];
      inc(rec.abil, p?.card.abilities?.[action.abilityIndex]?.name ?? '?');
    }
    if (action.type === 'Retreat' && who === seat) {
      const from = state.players[seat].active;
      const to = state.players[seat].bench[action.benchIndex];
      inc(rec.ret, `${from?.card.name}>${to?.card.name}`);
    }
    if (
      who === seat &&
      action.type === 'UseTrainer' &&
      CARD_DB[action.cardId].name === 'Secret Box'
    ) {
      (rec.box ??= {}).turn = myTurns;
      boxing = true;
    }
    if (
      boxing &&
      who === seat &&
      action.type === 'ResolveChoice' &&
      state.pendingChoice?.handler === 'secretBoxDiscard'
    ) {
      for (const i of action.picks) {
        const o = state.pendingChoice.options[i];
        if (o.kind === 'hand') inc(rec.box!, `cost:${CARD_DB[o.cardId].name}`);
      }
    }
    if (
      who === seat &&
      action.type === 'ResolveSearch' &&
      state.pendingSearch?.source === 'Last-Ditch Catch'
    ) {
      for (const i of action.picks)
        inc((rec.box ??= {}), `meowth:T${myTurns}:${CARD_DB[state.players[seat].deck[i]]?.name}`);
    }
    if (boxing && who === seat && action.type === 'ResolveSearch') {
      for (const i of action.picks)
        inc(rec.box!, `got:${CARD_DB[state.players[seat].deck[i]]?.name}`);
      boxing = false;
    }
    const before = state;
    const next = apply(action);
    if (next === state)
      throw new Error(
        `rejected action, seed ${seed}: ${JSON.stringify(action)} (turn ${state.turnNumber}, ${who})`,
      );
    if (action.type === 'Retreat' && who === seat) {
      const lost = next.players[seat].discard.length - state.players[seat].discard.length;
      if (lost > 0) rec.ret.energy = (rec.ret.energy ?? 0) + lost;
    }
    state = next;
    // Knock Outs: Pokemon that left play into the discard pile (not shuffled or returned to hand).
    for (const [side, m] of [
      [seat, rec.lost],
      [other, rec.took],
    ] as const) {
      const was = [before.players[side].active, ...before.players[side].bench].filter((x) => !!x);
      const now = new Set(
        [state.players[side].active, ...state.players[side].bench]
          .filter((x) => !!x)
          .map((p) => p!.instanceId),
      );
      const prizeDrop =
        before.players[side === seat ? other : seat].prizes.length -
        state.players[side === seat ? other : seat].prizes.length;
      if (prizeDrop <= 0) continue;
      for (const p of was) {
        if (now.has(p!.instanceId)) continue;
        inc(m, p!.card.name);
        if (side === seat)
          inc(rec.how, `${p!.card.name}@${benchAtStart.has(p!.instanceId) ? 'bench' : 'active'}`);
      }
    }
  }
  const zone = (ids: string[]) => ids.filter((id) => CARD_DB[id].name === 'Crushing Hammer').length;
  const me = state.players[seat];
  rec.hammer = {
    deck: zone(me.deck),
    hand: zone(me.hand),
    prizes: zone(me.prizes),
    discard: zone(me.discard),
  };
  const prizesTaken = (p: PlayerId) => 6 - state.players[p].prizes.length;
  rec.won = state.phase === 'game-over' && state.winner ? state.winner === seat : null;
  rec.turns = state.turnNumber;
  rec.pf = prizesTaken(seat);
  rec.pa = prizesTaken(other);
  const loser = rec.won ? other : seat;
  rec.ended =
    state.phase !== 'game-over'
      ? ''
      : prizesTaken(rec.won ? seat : other) >= 6
        ? 'prizes'
        : !state.players[loser].active
          ? 'benchout'
          : 'deckout';
  const seen = endReads();
  const reads: Record<string, number> = {};
  for (const [name, at] of Object.entries(replay?.trace.reads ?? {}))
    if (at < liveFrom) reads[name] = at;
  for (const [name, at] of Object.entries(seen)) reads[name] ??= at;
  keepWhy(false);
  return { rec, trace: { moves, reads, setup, why } };
}
