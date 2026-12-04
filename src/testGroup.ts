import { describe as vitestDescribe, it as vitestIt } from 'vitest';

/**
 * `describe` and `it` that run every `it` of a `describe` block as one test: the checks run in order, a failure names
 * the check, and the suite reports one test per block instead of one per check. An `it` outside any block is an
 * ordinary test. (Blocks with `beforeEach` / `afterEach` hooks should keep vitest's own, which runs them per test.)
 */
interface Check {
  name: string;
  fn: () => unknown;
  timeout?: number;
}

const DEFAULT_TIMEOUT = 5_000;
let collecting: Check[] | null = null;

export function describe(name: string, body: () => void): void {
  vitestDescribe(name, () => {
    const outer = collecting;
    const checks: Check[] = [];
    collecting = checks;
    try {
      body();
    } finally {
      collecting = outer;
    }
    if (checks.length === 0) return;
    const timeout = checks.reduce((sum, check) => sum + (check.timeout ?? DEFAULT_TIMEOUT), 0);
    const title = checks.length === 1 ? checks[0].name : `${checks.length} checks`;
    vitestIt(
      title,
      async () => {
        for (const check of checks) {
          try {
            await check.fn();
          } catch (error) {
            if (error instanceof Error) error.message = `[${check.name}] ${error.message}`;
            throw error;
          }
        }
      },
      timeout,
    );
  });
}

export function it(name: string, fn: () => unknown, timeout?: number): void {
  if (collecting) collecting.push({ name, fn, timeout });
  else vitestIt(name, fn, timeout);
}
