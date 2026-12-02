import { it } from 'vitest';
import { env, playGame } from './harness';

// What stands out in Dragapult vs Mega Lucario: how games end, who gives up Prizes, which cards win or lose.
// STANDOUT=1 [STANDOUT_N=500] [STANDOUT_SEED=1000] npx vitest run src/ai/tune/standout
it.skipIf(!env.STANDOUT)('standout', () => {
  const n = Number(env.STANDOUT_N ?? 500);
  const base = Number(env.STANDOUT_SEED ?? 1000);
  const t: Record<string, number> = {};
  const inc = (k: string, by = 1) => (t[k] = (t[k] ?? 0) + by);
  // Per-card: games where it was played (or benched) at least once, and wins among them.
  const card: Record<string, { g: number; w: number }> = {};
  const mark = (k: string, won: boolean) => {
    card[k] ??= { g: 0, w: 0 };
    card[k].g++;
    if (won) card[k].w++;
  };
  for (let i = 0; i < n; i++) {
    const r = playGame('Dragapult', 'Mega Lucario', i, base);
    if (r.won === null) { inc('noResult'); continue; }
    const W = r.won;
    const res = W ? 'W' : 'L';
    const seat = r.state.deckNames?.player === 'Dragapult' ? 'player' : 'bot';
    const them = seat === 'player' ? 'bot' : 'player';
    const log = r.state.log.map((l) => String((l as { text?: string }).text ?? l));
    const st = r.state;
    // How the game ended.
    const loser = W ? them : seat;
    const winnerP = W ? seat : them;
    const how =
      st.players[winnerP].prizes.length === 0 ? 'prizes'
      : !st.players[loser].active ? 'no Pokemon in play'
      : st.players[loser].deck.length === 0 ? 'deck out' : 'other';
    inc(`end ${res} ${how}`);

    let turn = '';
    let ourTurns = 0;
    let lastKo = '';
    let attackedThisTurn = false;
    let dragActiveAtEnd = false;
    const seen = new Set<string>();
    let lastPrizeLine = -1;
    const prizesConceded: Record<string, number> = {};
    let firstTurnBench = -1;
    let benchCount = 0;
    let budewPollen = 0;
    let megaBraveTurns = 0;
    let prevLucAttack = '';
    for (let li = 0; li < log.length; li++) {
      const line = log[li];
      if (line === `${seat}'s turn.` || line === `${them}'s turn.`) {
        if (turn === seat) {
          if (!attackedThisTurn) inc(`${res} our turns with no attack`);
          if (!attackedThisTurn && dragActiveAtEnd) inc(`${res} turn ended, no attack, Dragapult ex Active`);
          if (ourTurns === 1 && firstTurnBench < 0) firstTurnBench = benchCount;
        }
        turn = line === `${seat}'s turn.` ? seat : them;
        if (turn === seat) ourTurns++;
        attackedThisTurn = false;
        dragActiveAtEnd = false;
      }
      if (line.startsWith(`${seat} benched `) || line.startsWith(`${seat} took `) && line.includes('to the Bench')) benchCount++;
      const atk = line.match(/^(.+?) used (.+?) for (\d+) damage/);
      if (atk && turn === seat) {
        attackedThisTurn = true;
        inc(`${res} our attack ${atk[1]}|${atk[2]}`);
        if (atk[2] === 'Itchy Pollen') budewPollen++;
      }
      if (atk && turn === them) {
        if (atk[2] === 'Mega Brave') {
          megaBraveTurns++;
          if (prevLucAttack === 'Mega Brave') inc('Mega Brave twice in a row (should not happen)');
        }
        prevLucAttack = atk[2];
      }
      if (line.includes('evolved Drakloak into Dragapult ex') && line.startsWith(seat)) dragActiveAtEnd = false;
      const played = line.match(/^(player|bot) played (?:the Stadium )?(.+?)\.$/);
      if (played && played[1] === seat) seen.add(played[2]);
      const benched = line.match(/^(player|bot) benched (.+?)\.$/);
      if (benched && benched[1] === seat) seen.add(`benched ${benched[2]}`);
      const toBench = line.match(/^(player|bot) took \d+ cards? to the Bench: (.+)\.$/);
      if (toBench && toBench[1] === seat) for (const c of toBench[2].split(', ')) seen.add(`benched ${c}`);
      const ko = line.match(/^(.+?) was knocked out!/);
      if (ko) lastKo = ko[1];
      const prize = line.match(/^(player|bot) took (\d+) prize/);
      if (prize && lastKo) {
        if (prize[1] === them) {
          prizesConceded[lastKo] = (prizesConceded[lastKo] ?? 0) + Number(prize[2]);
          lastPrizeLine = li;
          // Gusted? Look back to their turn start for a Boss.
          let k = li;
          while (k > 0 && log[k] !== `${them}'s turn.`) k--;
          const gusted = log.slice(k, li).some((l) => l.startsWith(`${them} played Boss's Orders`));
          inc(`${res} conceded ${lastKo}${gusted ? ' (Boss)' : ''}`, Number(prize[2]));
        }
        lastKo = '';
      }
    }
    // What took their last Prize(s)?
    if (!W && how === 'prizes' && lastPrizeLine >= 0) {
      let k = lastPrizeLine;
      while (k > 0 && !/ was knocked out!/.test(log[k])) k--;
      inc(`L final KO: ${log[k].replace(' was knocked out!', '')}`);
    }
    for (const c of seen) mark(c, W);
    mark('ALL', W);
    inc(`${res} first-turn bench size ${Math.min(firstTurnBench, 4)}`);
    inc(`${res} Itchy Pollen uses`, budewPollen);
    inc(`${res} Mega Brave uses`, megaBraveTurns);
    inc(`${res} games`);
    inc(`${res} our turns`, ourTurns);
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('STAND', k, v);
  for (const [k, v] of Object.entries(card).sort((a, b) => b[1].g - a[1].g))
    console.log('CARD', k.padEnd(34), String(v.g).padStart(4), `${((100 * v.w) / v.g).toFixed(1)}%`);
}, 900000);
