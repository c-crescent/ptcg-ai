import { it } from 'vitest';
import { env, playGame } from './harness';

const DRAG = new Set(['Dreepy', 'Drakloak', 'Dragapult ex', 'Munkidori', 'Budew', 'Dunsparce', 'Dudunsparce', 'Dudunsparce ex', 'Fezandipiti ex', 'Meowth ex']);
// (Lucario's deck also has Meowth ex; a KO of "Meowth ex" is attributed by who took the Prizes.)

it.skipIf(!env.SHAPE)('shape', () => {
  const n = Number(env.SHAPE_N ?? 400);
  const base = Number(env.SHAPE_SEED ?? 50000);
  type Row = Record<string, number>;
  const agg: Record<'W' | 'L', { games: number; sum: Row; koLost: Row; koTaken: Row; lucAttack: Row; firstDive: number[]; ourTurns: number[] }> = {
    W: { games: 0, sum: {}, koLost: {}, koTaken: {}, lucAttack: {}, firstDive: [], ourTurns: [] },
    L: { games: 0, sum: {}, koLost: {}, koTaken: {}, lucAttack: {}, firstDive: [], ourTurns: [] },
  };
  for (let i = 0; i < n; i++) {
    const r = playGame('Dragapult', 'Mega Lucario', i, base);
    if (r.won === null) continue;
    const seat = r.state.deckNames?.player === 'Dragapult' ? 'player' : 'bot';
    const them = seat === 'player' ? 'bot' : 'player';
    const a = agg[r.won ? 'W' : 'L'];
    a.games++;
    const log = r.state.log.map((l) => String((l as { text?: string }).text ?? l));
    let ourTurn = 0;
    let first = 99;
    let lastKo = '';
    let currentTurn = '';
    for (const line of log) {
      if (line === `${seat}'s turn.`) { ourTurn++; currentTurn = seat; }
      if (line === `${them}'s turn.`) currentTurn = them;
      const atk = line.match(/^(.+?) used (.+?) for (\d+) damage/);
      if (atk && currentTurn === seat && atk[2] === 'Phantom Dive' && first === 99) first = ourTurn;
      if (atk && currentTurn === them) a.lucAttack[`${atk[1]}|${atk[2]}`] = (a.lucAttack[`${atk[1]}|${atk[2]}`] ?? 0) + 1;
      const ko = line.match(/^(.+?) was knocked out!/);
      if (ko) lastKo = ko[1];
      const prize = line.match(/^(player|bot) took (\d+) prize/);
      if (prize && lastKo) {
        const bucket = prize[1] === them ? a.koLost : a.koTaken;
        bucket[lastKo] = (bucket[lastKo] ?? 0) + 1;
        lastKo = '';
      }
    }
    a.firstDive.push(first);
    a.ourTurns.push(ourTurn);
  }
  const med = (xs: number[]) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)];
  const top = (row: Row, games: number) =>
    Object.entries(row).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => `${k} ${(v / games).toFixed(2)}`).join(', ');
  for (const k of ['W', 'L'] as const) {
    const a = agg[k];
    console.log(`SHAPE ${k}: games=${a.games} ourTurns(med)=${med(a.ourTurns)} firstDive(med)=${med(a.firstDive)} neverDived=${a.firstDive.filter((x) => x === 99).length}`);
    console.log(`SHAPE ${k} our Pokemon KO'd per game: ${top(a.koLost, a.games)}`);
    console.log(`SHAPE ${k} their Pokemon we KO'd per game: ${top(a.koTaken, a.games)}`);
    console.log(`SHAPE ${k} Lucario attacks per game: ${top(a.lucAttack, a.games)}`);
  }
  void DRAG;
}, 900000);
