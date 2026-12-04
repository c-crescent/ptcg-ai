/**
 * Run a test body once for each row of a table, inside one test (instead of `it.each`, which makes a test of each
 * row). Rows that are arrays are spread into the arguments, as `it.each` does. A failure names the row it came from.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function eachRow<T extends any[] | [any]>(
  rows: ReadonlyArray<T>,
  body: (...args: T) => void,
): void;
export function eachRow<T>(rows: ReadonlyArray<T>, body: (arg: T) => void): void;
export function eachRow(rows: ReadonlyArray<unknown>, body: (...args: any[]) => void): void {
  for (const row of rows) {
    try {
      if (Array.isArray(row)) body(...row);
      else body(row);
    } catch (error) {
      if (error instanceof Error) error.message = `[row ${JSON.stringify(row)}] ${error.message}`;
      throw error;
    }
  }
}
