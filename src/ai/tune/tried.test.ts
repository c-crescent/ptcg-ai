import { expect } from 'vitest';
import { isRejected, provesLittle, readEntries } from '../../../scripts/tried.mjs';
import { describe, it } from '../../testGroup';

const NOTE = `# A deck

## Round one (2026-12-01)

| Idea | Result | Kept |
|---|---|---|
| No Energy on Kangaskhan | +0.3 ± 0.9 | yes |
| Narrows the rule of 2026-11-02 | -0.1 ± 0.4 | no |
| Boss's Orders for 1 Prize | -3.7 ± 1.5 | no: loses |
| The owner's rule dropped | 0.0 ± 0.3 | no |
| ${'A long padded idea'.padEnd(500)} | 0.0 ± 0.3 | **no**, reverted |

### Undated part

| Not kept (500 games) | Result |
|---|---|
| Judge held | +0.2 ± 0.7 |

## Round two (2026-12-20), after the rule of 2026-11-30

| Change | Win | Paired diff |
|---|---|---|
| Tried: Ultra Ball first | 50 | -0.2 ± 0.5 |
| Ultra Ball last | 51 | +0.7 ± 0.5 |
`;
const entries = readEntries('docs/ai/a-deck.md', NOTE);
const row = (words: string) => {
  const found = entries.find((entry) => entry.text.includes(words));
  if (!found) throw new Error(`no entry with "${words}"`);
  return found;
};

describe('the search for ideas already tried', () => {
  it('reads the verdict from the Kept column, not from the idea or its numbers', () => {
    expect(isRejected(row('No Energy on Kangaskhan'))).toBe(false);
    expect(isRejected(row('Narrows the rule'))).toBe(true);
    expect(isRejected(row("Boss's Orders for 1 Prize"))).toBe(true);
    expect(row('A long padded idea').verdict).toBe('no');
    expect(row('A long padded idea').text.length).toBeLessThan(100);
  });

  it('knows a rejected row in a table with no Kept column', () => {
    expect(row('Judge held').verdict).toBe('no');
    expect(row('Tried: Ultra Ball first').verdict).toBe('no');
    expect(isRejected(row('Ultra Ball last'))).toBe(false);
  });

  it('dates a row by its section, never by an older day it mentions', () => {
    const day = (words: string) => new Date(row(words).time).toISOString().slice(0, 10);
    expect(day('Narrows the rule')).toBe('2026-12-01');
    expect(day('Judge held')).toBe('2026-12-01');
    expect(day('Ultra Ball first')).toBe('2026-12-20');
  });

  it('offers only weak rejections for pruning', () => {
    expect(entries.filter(provesLittle).map((entry) => entry.text.slice(2, 12))).toEqual([
      'Narrows th',
      'A long pad',
      'Judge held',
      'Tried: Ult',
    ]);
  });
});
