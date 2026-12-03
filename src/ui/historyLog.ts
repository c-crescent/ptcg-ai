/**
 * The history log split into turns, and its plain-text export (to share test games and discuss the bot).
 * The engine logs "<player>'s turn." when a turn starts and "<player> goes first." for the first one;
 * everything before the first turn is the setup.
 */
export type LogPlayer = 'player' | 'bot';

export interface LogTurn {
  /** 0 for the setup, then 1, 2, ... counting every player's turn. */
  number: number;
  /** Whose turn it is (null for the setup). */
  player: LogPlayer | null;
  /** The log lines of this turn, with their index in the full log. */
  lines: { index: number; line: string }[];
}

const TURN_START = /^(player|bot)'s turn\.$/;
const FIRST = /^(player|bot) goes first\.$/;

export function splitLogByTurn(log: readonly string[]): LogTurn[] {
  const turns: LogTurn[] = [{ number: 0, player: null, lines: [] }];
  log.forEach((line, index) => {
    const start = TURN_START.exec(line);
    if (start) {
      turns.push({ number: turns.length, player: start[1] as LogPlayer, lines: [] });
      return; // the header says it
    }
    turns[turns.length - 1].lines.push({ index, line });
    // The first turn has no "'s turn." line: it starts right after who goes first is decided.
    const first = FIRST.exec(line);
    if (first && turns.length === 1) {
      turns.push({ number: 1, player: first[1] as LogPlayer, lines: [] });
    }
  });

  return turns;
}

export function turnTitle(turn: LogTurn, names: Record<LogPlayer, string>): string {
  return turn.player ? `Turn ${turn.number} — ${names[turn.player]}` : 'Setup';
}

/** The whole game as text: a header, then each turn with its lines. Engine names are kept so lines stay unambiguous. */
export function exportLogText(
  log: readonly string[],
  info: {
    deckNames?: Partial<Record<LogPlayer, string>>;
    seed?: number;
    winner?: LogPlayer | null;
    date?: Date;
    /** The recorded game (seed, options, actions), written last as one JSON line for scripts/replay.mjs. */
    replay?: unknown;
  },
): string {
  const names: Record<LogPlayer, string> = { player: 'player (You)', bot: 'bot (Opponent)' };
  const out = ['PTCG game log'];
  if (info.date) out.push(`Exported: ${info.date.toISOString()}`);
  if (info.seed !== undefined) out.push(`Seed: ${info.seed}`);
  out.push(`player deck: ${info.deckNames?.player ?? '(custom)'}`);
  out.push(`bot deck: ${info.deckNames?.bot ?? '(unknown)'}`);
  if (info.winner) out.push(`Winner: ${info.winner}`);
  for (const turn of splitLogByTurn(log)) {
    out.push('', `=== ${turnTitle(turn, names)} ===`);
    for (const { line } of turn.lines) out.push(`  ${line}`);
  }
  if (info.replay !== undefined) out.push('', `Replay: ${JSON.stringify(info.replay)}`);
  return out.join('\n') + '\n';
}
