import { it } from 'vitest';
import { env, sweep } from './harness';

const on = !!env.TUNE;
const subject = env.TUNE_DECK ?? 'Dragapult';
it.skipIf(!on)(
  'tune Mega Lucario',
  () => {
    const { summary, results } = sweep(
      subject,
      'Mega Lucario',
      Number(env.TUNE_N ?? 500),
      Number(env.TUNE_SEED ?? 1000),
    );
    console.log('TUNE ' + JSON.stringify({ subject, ...summary }));
    if (env.TUNE_LOSSES)
      console.log(
        'LOSSES Mega Lucario ' +
          results
            .filter((r) => r.won === false)
            .map((r) => r.seed)
            .join(','),
      );
  },
  900000,
);
