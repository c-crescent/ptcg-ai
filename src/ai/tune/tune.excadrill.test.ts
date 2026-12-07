import { it } from 'vitest';
import { env, sweep } from './harness';

const on = !!env.TUNE;
const subject = env.TUNE_DECK ?? 'Dragapult';
it.skipIf(!on)(
  'tune Mega Excadrill',
  () => {
    const { summary, results } = sweep(subject, 'Mega Excadrill', Number(env.TUNE_N ?? 500));
    console.log('TUNE ' + JSON.stringify({ subject, ...summary }));
    if (env.TUNE_LOSSES)
      console.log(
        'LOSSES Mega Excadrill ' +
          results
            .filter((r) => r.won === false)
            .map((r) => r.seed)
            .join(','),
      );
  },
  900000,
);
