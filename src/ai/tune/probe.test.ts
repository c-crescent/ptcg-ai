import { it } from 'vitest';
import { env, playGame } from './harness';

it.skipIf(!env.PROBE)('probe', () => {
  const n = Number(env.PROBE_N ?? 400);
  const base = 50000;
  const t: Record<string, number> = {};
  const inc = (k: string) => (t[k] = (t[k] ?? 0) + 1);
  for (let i = 0; i < n; i++) {
    const r = playGame('Dragapult', 'Mega Lucario', i, base);
    if (r.won !== false) continue;
    const seat = r.state.deckNames?.player === 'Dragapult' ? 'player' : 'bot';
    const them = seat === 'player' ? 'bot' : 'player';
    const log = r.state.log.map((l) => String((l as { text?: string }).text ?? l));
    const dived = log.some((l) => l.startsWith('Dragapult ex used Phantom Dive'));
    const evolved = log.some((l) => l.startsWith(`${seat} evolved Drakloak into Dragapult ex`));
    const drakloak = log.some((l) => l.startsWith(`${seat} evolved Dreepy into Drakloak`));
    const tag = dived ? 'dived' : evolved ? 'noDive-hadDragapult' : drakloak ? 'noDive-onlyDrakloak' : 'noDive-noDrakloak';
    inc(`loss:${tag}`);
    // Each of our KOs: gusted (their Boss/Heave-Ho/Catcher earlier that turn) or not, and what died.
    let turn = '';
    let gusted = false;
    let ourTurns = 0;
    for (const line of log) {
      if (line === `${seat}'s turn.`) { turn = seat; ourTurns++; }
      if (line === `${them}'s turn.`) { turn = them; gusted = false; }
      if (turn === them && /is now the Active Pokémon/.test(line) && line.startsWith(`${seat}'s`)) gusted = true;
      const ko = line.match(/^(.+?) was knocked out!/);
      if (ko && turn === them && ['Dreepy', 'Drakloak', 'Dragapult ex', 'Budew', 'Munkidori', 'Fezandipiti ex', 'Dudunsparce ex', 'Dunsparce', 'Meowth ex'].includes(ko[1])) {
        inc(`${tag} KO ${ko[1]} ${gusted ? 'GUSTED' : 'active'}`);
      }
    }
    inc(`${tag} ourTurns=${Math.min(ourTurns, 8)}`);
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('PROBE', k, v);
}, 900000);
