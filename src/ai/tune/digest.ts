import { applyAction, type Action } from '../../engine/actions';
import {
  actionText,
  boardText,
  gameDecks,
  optionsFor,
  replayMoves,
  seating,
  type MovePattern,
} from './gameReplay';
import { KINDS, scanGame, type Flag, type MisplayKind } from './misplays';
import type { Doubt } from './oracle';
import {
  CAUSES,
  lossCause,
  turningPoints,
  winCurve,
  type LossCause,
  type TurningPoint,
  type WinCurve,
} from './turningPoints';

/**
 * A tuning session's starting point, from one self-play run (scripts/tune-par.mjs): the misplay counts per 100 games
 * (and their change from an earlier run), why the lost games were lost, and the turns of the lost games most worth
 * reading (the flagged ones, then each lost game's turning point by the learned eval: src/ai/tune/turningPoints.ts),
 * each with the board, the moves and why the bot made them. Written by scripts/tune-digest.mjs, which
 * bundles this file. Each listed turn carries a suggested puzzle (see src/ai/puzzles/puzzles.ts).
 */

export interface TraceLine {
  i: number;
  moves: Action[];
  why?: Record<number, string>;
}

export interface TraceHead {
  deck: string;
  opp: string;
  seed: number;
  exp?: string;
}

interface GameRecord {
  i: number;
  won: boolean | null;
  pf: number;
  pa: number;
  turns: number;
  ended: string;
}

/** Flags per 100 games, by kind, for the subject and for the opponent. */
export type Counts = Record<'subject' | 'opponent', Partial<Record<MisplayKind, number>>>;

/** A turn worth reading, with the puzzle that would pin its misplay down. */
export interface Lead {
  game: number;
  turn: number;
  turnStart: number;
  weight: number;
  flags: Flag[];
  /** The oracle's doubts in this turn (scripts/oracle.mjs), when the lead comes from it. */
  oracle?: Doubt[];
  /** The fall in the eval's win chance over this turn and the reply, when the lead is a turning point. */
  turning?: TurningPoint;
  puzzle: SuggestedPuzzle | null;
}

/** What scripts/oracle.mjs found in this run (its .oracle.json). */
export interface OracleReport {
  settings: { seeds: number; turns: number; minRegret: number; score?: 'prizes' | 'eval' };
  games: number[];
  decisions: number;
  doubted: number;
  doubts: Doubt[];
}

export interface SuggestedPuzzle {
  game: number;
  move: number;
  scope: 'move' | 'turn';
  expect?: MovePattern;
  avoid?: MovePattern;
  note: string;
}

export interface DigestResult {
  markdown: string;
  counts: Counts;
  leads: Lead[];
}

function suggest(flag: Flag, game: number, desc: string): SuggestedPuzzle | null {
  const atMove = { game, move: flag.move, scope: 'move' as const };
  const atTurn = { game, move: flag.turnStart, scope: 'turn' as const };
  const note = `${flag.kind}: ${flag.detail}`;
  switch (flag.kind) {
    case 'missedWin':
    case 'missedKO':
      return {
        ...atMove,
        expect: { type: 'Attack', attack: flag.detail.split(' takes ')[0].split(' wins')[0] },
        note,
      };
    case 'passWithAttack':
      return { ...atMove, expect: { type: 'Attack' }, note };
    case 'idleRetreat':
      return { ...atTurn, avoid: { type: 'Retreat' }, note };
    case 'gustNoPrize':
      return { ...atTurn, avoid: { type: 'UseTrainer', card: flag.detail }, note };
    case 'supporterLeft':
      return {
        ...atTurn,
        expect: { type: 'UseTrainer', card: flag.detail.replace(/ in hand$/, '') },
        note,
      };
    case 'noAttachment':
      return { ...atTurn, expect: { type: 'AttachEnergy' }, note };
    case 'overkill':
      return {
        ...atMove,
        avoid: { type: 'ResolveChoice', took: [flag.detail.split(' more on ')[1]] },
        note,
      };
    case 'searchedThenDiscarded':
      return { ...atTurn, note: `${note} (${desc})` };
    default:
      return null;
  }
}

const pct = (x: number) => `${Math.round(100 * x)}%`;
const per100 = (n: number, games: number) => +((100 * n) / Math.max(1, games)).toFixed(1);

export function digest(
  label: string,
  head: TraceHead,
  traces: TraceLine[],
  records: GameRecord[],
  options: { top?: number; prev?: { label: string; counts: Counts }; oracle?: OracleReport } = {},
): DigestResult {
  const top = options.top ?? 8;
  const byIndex = new Map(records.map((r) => [r.i, r]));
  const raw: Record<'subject' | 'opponent', Partial<Record<MisplayKind, number>>> = {
    subject: {},
    opponent: {},
  };
  const leads: Lead[] = [];
  const turning: Lead[] = [];
  const lostGames = new Map<number, { curve: WinCurve; cause: LossCause }>();
  let lostUnflagged = 0;
  let errors = 0;
  for (const trace of traces) {
    const { seat } = seating(trace.i);
    const decks = gameDecks(head.deck, head.opp, trace.i);
    const record = byIndex.get(trace.i);
    let flags: Flag[];
    let curve: WinCurve | null = null;
    try {
      flags = scanGame(head.seed + trace.i, optionsFor(decks), trace.moves).flags;
      if (record?.won === false)
        curve = winCurve(head.seed + trace.i, optionsFor(decks), trace.moves, seat);
    } catch {
      errors += 1;
      continue;
    }
    for (const flag of flags) {
      const side = flag.player === seat ? 'subject' : 'opponent';
      raw[side][flag.kind] = (raw[side][flag.kind] ?? 0) + 1;
    }
    if (!record || record.won !== false || !curve) continue;
    lostGames.set(trace.i, { curve, cause: lossCause(curve, record.ended) });
    // Each lost game's biggest fall, so the reading spreads over the games.
    const [point] = turningPoints(curve, 1);
    if (point)
      turning.push({
        game: trace.i,
        turn: point.turn,
        turnStart: point.move,
        weight: +point.drop.toFixed(2),
        flags: [],
        turning: point,
        puzzle: {
          game: trace.i,
          move: point.move,
          scope: 'turn',
          note: `turning point: win chance ${pct(point.from)} -> ${pct(point.to)}`,
        },
      });
    const mine = flags.filter((f) => f.player === seat);
    if (mine.length === 0) lostUnflagged += 1;
    const turns = new Map<number, Flag[]>();
    // (How a game was lost is counted, but it has no turn to read: the turns before it are where it went wrong.)
    for (const flag of mine.filter((f) => f.kind !== 'deckOut' && f.kind !== 'benchOut'))
      turns.set(flag.turnStart, [...(turns.get(flag.turnStart) ?? []), flag]);
    for (const [turnStart, list] of turns) {
      const weight = list.reduce((sum, f) => sum + KINDS[f.kind].weight, 0);
      const heaviest = [...list].sort((a, b) => KINDS[b.kind].weight - KINDS[a.kind].weight)[0];
      leads.push({
        game: trace.i,
        turn: heaviest.turn,
        turnStart,
        weight,
        flags: list,
        puzzle: suggest(heaviest, trace.i, `${head.deck} vs ${head.opp}`),
      });
    }
  }
  const games = traces.length - errors;
  const counts: Counts = { subject: {}, opponent: {} };
  for (const side of ['subject', 'opponent'] as const)
    for (const kind of Object.keys(KINDS) as MisplayKind[])
      counts[side][kind] = per100(raw[side][kind] ?? 0, games);
  leads.sort((a, b) => b.weight - a.weight || a.game - b.game || a.turnStart - b.turnStart);
  const shown = leads.slice(0, top);
  turning.sort((a, b) => b.weight - a.weight || a.game - b.game);
  const turningShown = turning.slice(0, top);

  const lost = records.filter((r) => r.won === false);
  const won = records.filter((r) => r.won === true);
  const out: string[] = [];
  out.push(`# Digest: ${label}`, '');
  out.push(
    `${head.deck} vs ${head.opp}${head.exp ? ` (switches: ${head.exp})` : ''}: ${records.length} games, ` +
      `won ${won.length} (${per100(won.length, records.length)}%), lost ${lost.length}.` +
      (errors
        ? ` ${errors} games could not be played back (another build?) and are left out.`
        : ''),
    '',
  );
  out.push('## Misplay counts per 100 games', '');
  const prev = options.prev;
  out.push(
    `| kind | ${head.deck} | ${head.opp} |${prev ? ` ${head.deck} in ${prev.label} | change |` : ''} what it flags |`,
    `|---|---|---|${prev ? '---|---|' : ''}---|`,
  );
  for (const kind of Object.keys(KINDS) as MisplayKind[]) {
    const mine = counts.subject[kind] ?? 0;
    const theirs = counts.opponent[kind] ?? 0;
    const before = prev?.counts.subject[kind];
    const change =
      before === undefined ? '' : `${mine - before > 0 ? '+' : ''}${(mine - before).toFixed(1)}`;
    out.push(
      `| ${kind} | ${mine} | ${theirs} |${prev ? ` ${before ?? '-'} | ${change} |` : ''} ${KINDS[kind].about} |`,
    );
  }
  out.push('');
  out.push('## Why the lost games were lost', '');
  const causes = new Map<LossCause, number>();
  for (const { cause } of lostGames.values()) causes.set(cause, (causes.get(cause) ?? 0) + 1);
  if (lostGames.size) {
    out.push(
      "One cause per lost game, the first that fits, from the learned eval's win chance at the start of each of " +
        `${head.deck}'s turns (src/ai/tune/turningPoints.ts).`,
      '',
      '| cause | games | what it means |',
      '|---|---|---|',
      ...(Object.keys(CAUSES) as LossCause[]).map(
        (c) => `| ${c} | ${causes.get(c) ?? 0} | ${CAUSES[c]} |`,
      ),
      '',
    );
  } else out.push('none lost', '');
  out.push(
    `Prizes taken in the lost games: ${(lost.reduce((s, r) => s + r.pf, 0) / Math.max(1, lost.length)).toFixed(1)} on average. ` +
      `${lostUnflagged} of ${lost.length} lost games have no flag at all: read a few of those too, the counters can't see their misplays.`,
    '',
  );
  out.push(`## Turns to read (${shown.length} of ${leads.length} flagged turns in lost games)`, '');
  /** The board at the start of a lead's turn and the turn's moves, with why the bot made each. */
  const turnBlock = (lead: Lead, mark: (m: number) => string) => {
    const trace = traces.find((t) => t.i === lead.game)!;
    const decks = gameDecks(head.deck, head.opp, lead.game);
    let state = replayMoves(head.seed + lead.game, optionsFor(decks), trace.moves, lead.turnStart);
    const { seat } = seating(lead.game);
    out.push('```', boardText(state, decks), '');
    const turnKey = `${state.turn}:${state.turnNumber}`;
    for (let m = lead.turnStart; m < trace.moves.length; m += 1) {
      if (
        m > lead.turnStart &&
        state.phase === 'main' &&
        `${state.turn}:${state.turnNumber}` !== turnKey
      )
        break;
      const action = trace.moves[m];
      const who = action.player === seat ? head.deck : head.opp;
      out.push(`${m}. ${who}: ${actionText(state, action)}${mark(m)}`);
      const why = trace.why?.[m];
      if (why) out.push(`     why: ${why}`);
      state = applyAction(state, action);
    }
    out.push('```', '');
  };
  const keepLine = (lead: Lead, n: number) => {
    if (!lead.puzzle) return;
    out.push(
      `Keep it as a puzzle: \`node scripts/puzzle.mjs save --digest ${label} --lead ${n} --id <name>\`` +
        (lead.puzzle.expect || lead.puzzle.avoid
          ? ` (suggested: ${lead.puzzle.scope} at move ${lead.puzzle.move}, ` +
            `${lead.puzzle.expect ? `expect ${JSON.stringify(lead.puzzle.expect)}` : ''}${lead.puzzle.avoid ? `avoid ${JSON.stringify(lead.puzzle.avoid)}` : ''})`
          : ` --expect '<pattern>' or --avoid '<pattern>' (no suggestion for this kind; ${lead.puzzle.scope} at move ${lead.puzzle.move})`),
      '',
    );
  };
  for (const [k, lead] of shown.entries()) {
    out.push(
      `### ${k + 1}. Game ${lead.game}, turn ${lead.turn} (weight ${lead.weight})`,
      '',
      ...lead.flags.map((f) => `- **${f.kind}** at move ${f.move}: ${f.detail}`),
      '',
    );
    turnBlock(lead, (m) => (lead.flags.some((f) => f.move === m) ? '  <-- flagged' : ''));
    keepLine(lead, k + 1);
  }
  const changed = traces.flatMap((t) =>
    Object.entries(t.why ?? {})
      .filter(([, why]) => why.includes('look-ahead: '))
      .map(([move, why]) => ({ trace: t, move: Number(move), why: why.split('look-ahead: ')[1] })),
  );
  const agreed = traces
    .flatMap((t) => Object.values(t.why ?? {}))
    .filter((why) => why.includes('look-ahead agrees')).length;
  if (changed.length + agreed > 0) {
    out.push(
      `## Plays the look-ahead changed (${changed.length} of ${changed.length + agreed} asked)`,
      '',
      'Both sides, every game (src/ai/lookahead.ts). Read each on the board: the numbers are the greedy bot playing on.',
      '',
    );
    for (const { trace, move, why } of changed) {
      const decks = gameDecks(head.deck, head.opp, trace.i);
      let state = replayMoves(head.seed + trace.i, optionsFor(decks), trace.moves, 0);
      let turnStart = 0;
      let turnKey = '';
      for (let m = 0; m <= move; m += 1) {
        const key = `${state.turn}:${state.turnNumber}`;
        if (state.phase === 'main' && key !== turnKey) [turnKey, turnStart] = [key, m];
        if (m < move) state = applyAction(state, trace.moves[m]);
      }
      const { player } = trace.moves[move];
      out.push(
        `### Game ${trace.i}, turn ${state.turnNumber}, ${decks[player]}`,
        '',
        `- ${why}`,
        '',
      );
      turnBlock(
        { game: trace.i, turn: state.turnNumber, turnStart, weight: 0, flags: [], puzzle: null },
        (m) => (m === move ? '  <-- look-ahead' : ''),
      );
    }
  }
  if (turningShown.length) {
    out.push(
      `## Turning points of the lost games (${turningShown.length} of ${turning.length} lost games)`,
      '',
      `Each lost game's turn of ${head.deck} after which its win chance (the learned eval's, from the start of the ` +
        'turn to the start of its next one, so the reply counts) fell the most, biggest fall first. A lead to read, ' +
        "not a misplay: a strong turn of the opponent's lowers it too.",
      '',
    );
    for (const [j, lead] of turningShown.entries()) {
      const n = shown.length + j + 1;
      const t = lead.turning!;
      const game = lostGames.get(lead.game)!;
      const flagged = shown.findIndex(
        (l) => l.game === lead.game && l.turnStart === lead.turnStart,
      );
      out.push(
        `### ${n}. Game ${lead.game}, turn ${lead.turn} (win chance ${pct(t.from)} -> ${pct(t.to)})`,
        '',
        `- cause of the loss: **${game.cause}**; Prizes over this turn and the reply: took ${t.took.mine}, gave up ${t.took.theirs}` +
          (flagged >= 0 ? ` (also #${flagged + 1} above, flagged)` : ''),
        `- win chance at the start of each turn: ${game.curve.points
          .map((p, k) =>
            k === game.curve.points.length - 1 ? `end ${pct(p.chance)}` : pct(p.chance),
          )
          .join(' · ')}`,
        '',
      );
      turnBlock(lead, () => '');
      keepLine(lead, n);
    }
  }
  const oracleLeads = options.oracle ? oracleTurns(options.oracle, top) : [];
  if (options.oracle) {
    const o = options.oracle;
    out.push(
      `## Turns the oracle doubts (${oracleLeads.length} turns shown, ${o.doubts.length} decisions listed)`,
      '',
      `scripts/oracle.mjs rolled every legal move out ${o.settings.turns} turns with the bot on both sides, ` +
        `${o.settings.seeds} guesses at the hidden cards, in ${o.games.length} lost games (${o.decisions} decisions). ` +
        `Listed: another move scored ${o.settings.minRegret}+ ${o.settings.score === 'eval' ? "of the eval's win chance" : 'Prize difference'} better on average and better on most guesses. ` +
        "A lead to check, not a verdict: the rollouts are the greedy bot, so a line it can't follow up scores low.",
      '',
    );
    for (const [j, lead] of oracleLeads.entries()) {
      const n = shown.length + turningShown.length + j + 1;
      const regret = Math.max(...lead.oracle!.map((d) => d.regret));
      out.push(`### ${n}. Game ${lead.game}, turn ${lead.turn} (regret ${regret})`, '');
      for (const d of lead.oracle!)
        out.push(
          `- move ${d.move}: played **${d.played.text}** (${d.played.mean}), the oracle prefers **${d.best.text}** ` +
            `(${d.best.mean}); better on ${d.better} of ${d.played.n} guesses, worse on ${d.worse}` +
            (d.others.length
              ? `. Next: ${d.others.map((x) => `${x.text} (${x.mean})`).join(', ')}`
              : ''),
        );
      out.push('');
      turnBlock(lead, (m) => {
        const d = lead.oracle!.find((x) => x.move === m);
        return d ? `  <-- oracle: ${d.best.text} (+${d.regret})` : '';
      });
      keepLine(lead, n);
    }
  }
  return {
    markdown: out.join('\n'),
    counts,
    leads: [...shown, ...turningShown, ...oracleLeads],
  };
}

/** The oracle's doubts grouped by turn, the turns with the most regret first. */
function oracleTurns(report: OracleReport, top: number): Lead[] {
  const turns = new Map<string, Doubt[]>();
  for (const d of report.doubts) {
    const key = `${d.game}:${d.turnStart}`;
    turns.set(key, [...(turns.get(key) ?? []), d]);
  }
  return [...turns.values()]
    .map((list): Lead => {
      const first = [...list].sort((a, b) => b.regret - a.regret)[0];
      return {
        game: first.game,
        turn: first.turn,
        turnStart: first.turnStart,
        weight: first.regret,
        flags: [],
        oracle: [...list].sort((a, b) => a.move - b.move),
        puzzle: {
          game: first.game,
          move: first.move,
          scope: 'move',
          avoid: first.playedPattern,
          note: `oracle: ${first.played.text} (${first.played.mean}) where ${first.best.text} scored ${first.best.mean}`,
        },
      };
    })
    .sort((a, b) => b.weight - a.weight || a.game - b.game || a.turnStart - b.turnStart)
    .slice(0, top);
}
