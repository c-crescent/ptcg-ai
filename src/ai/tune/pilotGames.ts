import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId } from '../../engine/types';
import { botDeck, SETTLED_ASC_DECKS, SETTLED_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { Reader, type Inputs, type Vocabulary } from '../pilot/board';
import { expand } from '../pilot/expand';
import { Net, type NetFile } from '../pilot/net';
import { withPilot } from '../pilot/lead';
import type { Verdict } from '../pilot/judge';
import { judgedMove, pilotMove } from '../pilot/pilot';
import { offPlan } from '../pilot/rules';
import { deal, reveals, think, turnOver, type Mind } from '../pilot/search';
import { asRollout } from '../rollout';
import { DECK_STRATEGIES, hasCustomPlan, isAscDeck, requireCustomPlans } from '../strategy/decks';
import { gameDecks, optionsFor, seating } from './gameReplay';

/** Training games of the pilot (scripts/pilot-train.mjs): the subject's positions, and who won. */

/** The settled decks with a plan in this deck's format: an ASC deck is only ever played against ASC decks. */
const poolOf = (deck: string) =>
  (isAscDeck(deck) ? SETTLED_ASC_DECKS : SETTLED_DECKS).filter((d) => hasCustomPlan(d.name));

/** The decks this one learns from and is tested against: all the others of its format with a plan. */
export function opponentsOf(deck: string): string[] {
  const trialOf = DECK_STRATEGIES.find((s) => s.deck === deck)?.trialOf;
  return poolOf(deck)
    .map((d) => d.name)
    .filter((d) => d !== deck && d !== trialOf);
}

export function vocabularyFor(deck: string): Vocabulary {
  const names = (cards: string[]) => [...new Set(cards.map((id) => CARD_DB[id].name))].sort();
  const all = poolOf(deck).flatMap((d) => d.cards);
  const mine = botDeck(deck)!.cards;
  return {
    own: names(mine),
    foes: names(all.filter((id) => CARD_DB[id].hp !== undefined)),
    stadiums: names(all.filter((id) => CARD_DB[id].subtypes?.includes('Stadium'))),
    ...(isAscDeck(deck) ? { ids: [...new Set(mine)].sort() } : {}),
  };
}

export interface PlayOptions {
  /** The pilot's net; without one the committed bot plays (its games are what the first net learns from). */
  net?: NetFile;
  worlds?: number;
  width?: number;
  nodes?: number;
  /** The share of the subject's decisions made at random, so that the net sees what the best move is better than. */
  random?: number;
  /** Among moves nearly as good, how loosely one is picked (0: the best). */
  loose?: number;
  /** The opponent leaves out its slowest checks (as in a rollout): training games only, never a measurement. */
  quick?: boolean;
  /** The net that judges where lines lead: the pilot's lines are played on (pilot/judge.ts). */
  worth?: NetFile;
  lines?: number;
  deals?: number;
  ahead?: number;
  margin?: number;
  sure?: number;
  /** Record this many other ends of each turn: what the player of the game preferred its own end to. */
  lessons?: number;
  /** Grade a lesson's ends: the opponent's reply is played on this many guesses, and `worth` says what is left. */
  grade?: number;
  /** Each lesson is the committed bot's turn from the position the pilot's turn began in. */
  asked?: boolean;
  /** The committed bot plays, and the net only finds the ends to compare its turns with. */
  watch?: boolean;
  /** The subject plays as shipped in live games, with its own pilot (pilot/lead.ts): for the final test, without `net`. */
  pilot?: boolean;
  /** Each line that beat the usual one is checked: both are played to the end of the game on this many guesses. */
  audit?: number;
  /** Each game thinks with one of the nets. */
  single?: boolean;
}

interface Sample {
  at: number[];
  x: number[];
  v: number;
  /** The turn's other ends. */
  alts?: (Inputs & { q?: number })[];
  /** The grade of this end. */
  q?: number;
  /** Not a position of the game itself: its result says nothing about it. */
  aside?: 1;
}

/** A line that beat the usual one, what the net said it gains, and what it gained played to the end of the game. */
export interface Checked {
  turn: number;
  moves: string[];
  instead: string[];
  claimed: number;
  gains: number[];
}

export interface Played {
  index: number;
  opp: string;
  first: boolean;
  won: boolean | null;
  turns: number;
  ms: number;
  size: number;
  samples: Sample[];
  checks?: Checked[];
  verdicts?: { asked: number; judged: number; changed: number; gain: number; played: number };
}

const nets = new WeakMap<NetFile, Net>();
const readers = new Map<string, Reader>();

export function playPilot(
  deck: string,
  opp: string,
  index: number,
  base: number,
  options: PlayOptions,
): Played {
  requireCustomPlans(deck, opp);
  if (isAscDeck(deck) !== isAscDeck(opp))
    throw new Error(`${deck} and ${opp} are decks of different formats`);
  const { seat, other, first } = seating(index);
  let reader = readers.get(deck);
  if (!reader)
    readers.set(deck, (reader = new Reader(options.net?.vocabulary ?? vocabularyFor(deck))));
  let net: Net | undefined;
  if (options.net) {
    net = nets.get(options.net);
    if (!net) nets.set(options.net, (net = new Net(options.net)));
  }
  let seedling = Math.imul(base + index, 2654435761) >>> 0;
  const rand = () => {
    seedling = (Math.imul(seedling, 1664525) + 1013904223) >>> 0;
    return seedling / 2 ** 32;
  };
  let state = createInitialState(base + index, optionsFor(gameDecks(deck, opp, index)));
  state = applyAction(state, {
    type: 'ChooseFirst',
    player: state.setup!.coinWinner,
    first: first ? seat : other,
  });
  state = runBotSetup(runBotSetup(state, 'player'), 'bot');
  const samples: Played['samples'] = [];
  const only = options.single ? index : undefined;
  let ms = 0;
  const mind: Mind | undefined = net && {
    net,
    reader,
    worlds: options.worlds ?? 2,
    width: options.width ?? 8,
    nodes: options.nodes ?? 800,
    only,
    answer: chooseAction,
    ...(isAscDeck(deck)
      ? { skips: offPlan((at, who) => asRollout(() => chooseAction(at, who))) }
      : {}),
    actor: actingPlayer,
  };
  let wild = false;
  /** My turn so far, move by move. */
  let turn: GameState[] = [];
  let sure = 0;
  type End = Inputs & { q?: number; state: GameState };
  const others = (mine: Inputs): End[] => {
    const seen = new Set([`${mine.at}|${mine.x}`]);
    const out: End[] = [];
    const add = (inputs: Inputs, end: GameState) => {
      const key = `${inputs.at}|${inputs.x}`;
      if (!seen.has(key)) out.push({ ...inputs, state: end });
      seen.add(key);
    };
    const most = options.lessons ?? 0;
    if (mind) {
      // (Only from where no more cards were seen: before that, the real deck would tell which turn gets lucky.)
      const ends: { inputs: Inputs; value: number; end: GameState }[] = [];
      think(turn[Math.min(sure, turn.length - 1)], seat, {
        ...mind,
        worlds: 1,
        open: true,
        collect: (inputs, value, end) => ends.push({ inputs, value, end }),
      });
      ends.sort((a, b) => b.value - a.value);
      // (Graded: the best and, further and further apart, worse ones. Otherwise the best, which are taken to be wrong.)
      for (
        let i = 0;
        i < ends.length && out.length < most * (options.grade ? 0.75 : 0.5);
        i += options.grade ? Math.max(1, i >> 1) : 1
      )
        add(ends[i].inputs, ends[i].end);
    }
    for (let i = 0; i < most * 2 && out.length < most; i += 1) {
      let at = turn[Math.floor(rand() * turn.length)];
      const patience = rand() * 0.5;
      for (let k = 0; k < 60 && !turnOver(at, seat, actingPlayer(at)); k += 1) {
        const who = actingPlayer(at);
        if (who !== seat) {
          at = applyAction(at, chooseAction(at, who));
          continue;
        }
        let steps = expand(at, seat);
        if (!steps.length) break;
        if (steps.length > 1 && rand() > patience)
          steps = steps.filter((s) => s.action.type !== 'EndTurn');
        at = steps[Math.floor(rand() * steps.length)].next;
      }
      if (at.phase !== 'game-over' && turnOver(at, seat, actingPlayer(at)))
        add(reader.read(at, seat, true), at);
    }
    return out;
  };
  const worth = options.worth && (nets.get(options.worth) ?? new Net(options.worth));
  if (options.worth && worth) nets.set(options.worth, worth);
  /** What each of these turn ends is worth after the opponent's reply, on the same guesses at the hidden cards. */
  const graded = (ends: GameState[]): number[] =>
    ends.map((end) => {
      let sum = 0;
      for (let world = 0; world < options.grade!; world += 1) {
        let at = deal(end, seat, (base + index * 131 + end.turnNumber * 7 + world * 104729) >>> 0);
        for (let i = 0; i < 400 && at.phase !== 'game-over'; i += 1) {
          if (at.turn === seat && at.phase === 'main') break;
          const from = at;
          const who = actingPlayer(at);
          at = applyAction(
            from,
            asRollout(() => chooseAction(from, who)),
          );
          if (at === from) break;
        }
        sum +=
          at.phase === 'game-over'
            ? at.winner === seat
              ? 1
              : 0
            : worth!.value(reader.read(at, seat, false));
      }
      return Math.round((1000 * sum) / options.grade!) / 1000;
    });
  /** The turn end `end` with its alternatives, graded where asked. */
  const lesson = (inputs: Inputs, end: GameState, alts: End[]) => {
    const q =
      options.grade && worth && alts.length ? graded([end, ...alts.map((a) => a.state)]) : null;
    return {
      ...inputs,
      v: 1,
      ...(alts.length
        ? { alts: alts.map(({ at, x }, i) => ({ at, x, ...(q ? { q: q[i + 1] } : {}) })) }
        : {}),
      ...(q ? { q: q[0] } : {}),
    };
  };
  /** What the committed bot makes of the turn that begins here, against what the pilot made of it. */
  const ask = (start: GameState, pilots: Inputs, pilotsEnd: GameState) => {
    let at = start;
    turn = [];
    sure = 0;
    for (let k = 0; k < 200 && !turnOver(at, seat, actingPlayer(at)); k += 1) {
      const who = actingPlayer(at);
      if (who === seat) turn.push(at);
      const from = at;
      const action = asRollout(() => chooseAction(from, who));
      const next = applyAction(at, action);
      if (next === at) return;
      if (reveals(at, next) && !turnOver(next, seat, actingPlayer(next))) sure = turn.length;
      at = next;
    }
    if (at.phase === 'game-over' || !turn.length) return;
    const end = reader.read(at, seat, true);
    const alts = others(end);
    if (`${end.at}|${end.x}` !== `${pilots.at}|${pilots.x}`)
      alts.push({ ...pilots, state: pilotsEnd });
    if (alts.length) samples.push({ ...lesson(end, at, alts), aside: 1 });
  };
  const court = mind &&
    worth &&
    !options.grade && {
      mind,
      worth,
      policy: (at: GameState, who: PlayerId) => asRollout(() => chooseAction(at, who)),
      // (As in play, pilot/lead.ts. With quick=1 the subject's own play is the quick one.)
      ...(isAscDeck(deck) && !options.quick
        ? { usual: (at: GameState, who: PlayerId) => chooseAction(at, who) }
        : {}),
      lines: options.lines ?? 4,
      deals: options.deals ?? 12,
      turns: options.ahead ?? 1,
      margin: options.margin ?? 0.01,
      sure: options.sure ?? 2,
    };
  const checks: Checked[] = [];
  const check = (at: GameState, { moves, instead, gain }: Verdict): Checked => {
    const finish = (world: number, line: Action[]) => {
      let now = deal(at, seat, (base + index * 977 + at.turnNumber * 31 + world * 15485863) >>> 0);
      for (const move of line) now = applyAction(now, move);
      for (let i = 0; i < 3000 && now.phase !== 'game-over'; i += 1) {
        const from = now;
        now = applyAction(
          from,
          asRollout(() => chooseAction(from, actingPlayer(from))),
        );
        if (now === from) break;
      }
      return now.winner === seat ? 1 : 0;
    };
    return {
      turn: at.turnNumber,
      moves: moves.map(told),
      instead: instead.map(told),
      claimed: gain,
      gains: Array.from(
        { length: options.audit! },
        (_, w) => finish(w, moves) - finish(w, instead),
      ),
    };
  };
  const told = (action: Action) => {
    const a = action as Action & { cardId?: string; target?: unknown };
    return [a.type, a.cardId && CARD_DB[a.cardId].name, a.target]
      .filter((v) => v !== undefined && v !== '')
      .join(' ');
  };
  const verdicts = { asked: 0, judged: 0, changed: 0, gain: 0, played: 0 };
  const decide = (at: GameState, who: PlayerId): Action => {
    if (who !== seat)
      return options.quick ? asRollout(() => chooseAction(at, who)) : chooseAction(at, who);
    if (options.pilot) return withPilot(() => chooseAction(at, who));
    if (options.random && at.phase === 'main' && at.turn === seat && rand() < options.random) {
      // (Not one that ends the turn: that is a big mistake, not a different turn.)
      const steps = expand(at, seat).filter((s) => s.action.type !== 'EndTurn');
      wild = true;
      if (steps.length) return steps[Math.floor(rand() * steps.length)].action;
    }
    if (!mind || options.watch)
      return options.quick ? asRollout(() => chooseAction(at, who)) : chooseAction(at, who);
    if (court)
      return (
        judgedMove(at, seat, court, (v) => {
          verdicts.asked += 1;
          verdicts.judged += v.judged > 1 ? 1 : 0;
          verdicts.changed += v.usual ? 0 : 1;
          verdicts.gain += v.gain;
          verdicts.played += v.played;
          if (options.audit && !v.usual) checks.push(check(at, v));
        }) ?? (options.quick ? asRollout(() => chooseAction(at, who)) : chooseAction(at, who))
      );
    const loose = options.loose ?? 0;
    return (
      pilotMove(at, seat, mind, (thought) => {
        if (!loose) return thought.action;
        const weights = thought.roots.map((r) => Math.exp((r.value - thought.value) / loose));
        let left = rand() * weights.reduce((a, b) => a + b, 0);
        return thought.roots[
          Math.max(
            0,
            weights.findIndex((w) => (left -= w) <= 0),
          )
        ].action;
      }) ?? chooseAction(at, who)
    );
  };
  let mineLast = false;
  let lastTurn = -1;
  const keep = (over: boolean) => {
    const inputs = reader.read(state, seat, over);
    if (over && options.asked && options.lessons && turn.length) ask(turn[0], inputs, state);
    const alts =
      over && options.lessons && !options.asked && !wild && turn.length ? others(inputs) : [];
    samples.push(over ? lesson(inputs, state, alts) : { ...inputs, v: 0 });
  };
  for (let steps = 0; state.phase !== 'game-over' && steps < 3000; steps += 1) {
    const who = actingPlayer(state);
    if (mineLast && who !== seat && turnOver(state, seat, who)) keep(true);
    if (
      state.phase === 'main' &&
      state.turn === seat &&
      who === seat &&
      state.turnNumber !== lastTurn
    ) {
      lastTurn = state.turnNumber;
      turn = [];
      sure = 0;
      wild = false;
      keep(false);
    }
    if (options.lessons && who === seat && state.phase === 'main' && state.turn === seat)
      turn.push(state);
    const t = performance.now();
    const action = decide(state, who);
    if (who === seat) ms += performance.now() - t;
    mineLast = who === seat && state.phase === 'main' && state.turn === seat;
    const next = applyAction(state, action);
    if (next === state)
      throw new Error(
        `rejected ${JSON.stringify(action)} seed ${base + index} turn ${state.turnNumber}`,
      );
    // (A move that ends the turn shows cards too, but nothing was decided after it.)
    if (options.lessons && reveals(state, next) && !turnOver(next, seat, actingPlayer(next)))
      sure = turn.length;
    state = next;
  }
  return {
    index,
    opp,
    first,
    won: state.phase === 'game-over' && state.winner ? state.winner === seat : null,
    turns: state.turnNumber,
    ms,
    size: reader.size,
    samples,
    ...(court ? { verdicts } : {}),
    ...(checks.length ? { checks } : {}),
  };
}
