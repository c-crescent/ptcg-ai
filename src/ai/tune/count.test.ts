import { it } from 'vitest';
import { env, playGame } from './harness';
it.skipIf(!env.COUNT)('count', () => {
  const pats = env.COUNT!.split('|');
  for (const opp of ['Mega Lucario', 'Mega Excadrill']) {
    const c: Record<string, number> = {};
    const g: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      const r = playGame('Dragapult', opp, i);
      const seat = r.state.deckNames?.player === 'Dragapult' ? 'player' : 'bot';
      for (const p of pats) {
        const n = r.state.log.filter((l) => String((l as { text?: string }).text ?? l).replace('SEAT', '').includes(p.replace('SEAT', seat))).length;
        c[p] = (c[p] ?? 0) + n;
        if (n) g[p] = (g[p] ?? 0) + 1;
      }
    }
    console.log('COUNT', opp, JSON.stringify(c), 'games', JSON.stringify(g));
  }
}, 600000);
