import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { exportLogText, formatLogLine, splitLogByTurn } from './historyLog';

const LOG = [
  'player won the coin flip.',
  'bot goes first.',
  'bot attached Fighting Energy to Riolu.',
  "player's turn.",
  'player attached Water Energy to Froakie.',
  "bot's turn.",
];

describe('history log', () => {
  it('splits the log into setup and turns', () => {
    const turns = splitLogByTurn(LOG);
    expect(turns.map((t) => [t.number, t.player, t.lines.length])).toEqual([
      [0, null, 2],
      [1, 'bot', 1],
      [2, 'player', 1],
      [3, 'bot', 0],
    ]);
    expect(turns[2].lines[0].index).toBe(4);
  });

  it('reads as sentences', () => {
    const text = (line: string) => formatLogLine(line).text;
    expect(text('player drew 1 card(s) (Run Errand).')).toBe('You drew 1 card (Run Errand).');
    expect(text('bot drew 3 card(s).')).toBe('Opponent drew 3 cards.');
    expect(text('Each player shuffled their hand into their deck. player drew 5, the other 2.')).toBe(
      'Each player shuffled their hand into their deck. You drew 5, the other 2.',
    );
  });

  it('exports text with turn headers', () => {
    const text = exportLogText(LOG, { deckNames: { bot: 'Mega Lucario' }, seed: 7 });
    expect(text).toContain('bot deck: Mega Lucario');
    expect(text).toContain('Seed: 7');
    expect(text).toContain('=== Turn 2 — player (You) ===\n  player attached Water Energy to Froakie.');
  });
});
