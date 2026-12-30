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

const FIRST_PERSON_VERBS: Record<string, string> = {
  goes: 'go',
  wins: 'win',
  has: 'have',
  takes: 'take',
  was: 'were',
  searches: 'search',
  chooses: 'choose',
};

/** Engine log lines name players 'player' / 'bot'; show them as You / Opponent. */
export function formatLogLine(line: string): { who: 'player' | 'bot' | null; text: string } {
  const who = /^(player|bot)\b/.exec(line)?.[1] as 'player' | 'bot' | undefined;
  let text = line.replace(/\bplayer's\b/g, 'Your').replace(/\bbot's\b/g, "Opponent's");
  if (who === 'player') {
    // Second person: "player has ... and takes ..." reads "You have ... and take ...".
    text = text
      .replace(/^player /, 'You ')
      .replace(
        /\b(goes|wins|has|takes|was|searches|chooses)\b/g,
        (verb) => FIRST_PERSON_VERBS[verb],
      )
      .replace(/\btheir\b/g, 'your');
  }
  // ("Each player" means both of them.)
  text = text
    .replace(/(?<!\bEach )\bplayer\b/g, 'You')
    .replace(/\bbot\b/g, 'Opponent')
    .replace(/\b(\d+) card\(s\)/g, (_, n: string) => `${n} card${n === '1' ? '' : 's'}`);
  return { who: who ?? null, text: text.charAt(0).toUpperCase() + text.slice(1) };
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
