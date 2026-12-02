import { it } from 'vitest';
import { env, playGame } from './harness';
// Writes a condensed log of game READ=<seed index> (Dragapult vs Mega Lucario, base seed READ_SEED, default 50000) (printed).
it.skipIf(!env.READ)('read', () => {
  const r = playGame('Dragapult', 'Mega Lucario', Number(env.READ), Number(env.READ_SEED ?? 50000));
  const seat = r.state.deckNames?.player === 'Dragapult' ? 'player' : 'bot';
  const lines = r.state.log
    .map((l) => String((l as { text?: string }).text ?? l))
    .filter((l) => !/shuffled their deck|searches their deck|searches the top/.test(l))
    .map((l) => l.replaceAll(seat, 'DRAG').replaceAll(seat === 'player' ? 'bot' : 'player', 'LUC'));
  console.log(`READ first=${r.first} won=${r.won}\n` + lines.join('\n') + '\nREAD END');
}, 60000);
