import { it } from 'vitest';
import { env } from './harness';
import { playRecorded } from './record';

/**
 * One shard of a sweep, run under Vitest: games PAR_FROM..PAR_TO-1, one `GAME {...}` line each. scripts/tune-par.mjs
 * no longer uses it (it runs a build of record.ts in worker threads); kept for running a shard by hand. Not part of
 * `npm test`.
 */
it.skipIf(!env.PAR)(
  'parallel sweep shard',
  () => {
    const subject = env.PAR_DECK ?? 'Dragapult';
    const opponent = env.PAR_OPP ?? 'Mega Lucario';
    const from = Number(env.PAR_FROM ?? 0);
    const to = Number(env.PAR_TO ?? 100);
    const base = Number(env.PAR_SEED ?? 1000);
    for (let i = from; i < to; i += 1)
      console.log('GAME ' + JSON.stringify(playRecorded(subject, opponent, i, base)));
  },
  3600000,
);
