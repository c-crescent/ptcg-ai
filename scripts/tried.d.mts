export interface TriedEntry {
  file: string;
  line: number;
  text: string;
  code: boolean;
  row: boolean;
  heading: string;
  /** When it was written, as far as the note says (0: no date). */
  time: number;
  verdict: 'no' | 'yes' | '';
}
export function readEntries(file: string, source: string): TriedEntry[];
export function isRejected(entry: TriedEntry): boolean;
export function provesLittle(entry: TriedEntry): boolean;
