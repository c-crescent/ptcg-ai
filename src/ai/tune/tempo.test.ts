import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';

// Tempo in Dragapult vs Mega Lucario: when Phantom Dive first comes, the Prizes each Dragapult attack takes,
// Rosa's Encouragement held but blocked by its Prize condition, and Lillie's Determination for 8 on each side.
// TEMPO=1 [TEMPO_N=500] [TEMPO_SEED=1000] npx vitest run src/ai/tune/tempo
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;

it.skipIf(!env.TEMPO)('tempo', () => {
  const n = Number(env.TEMPO_N ?? 500);
  const base = Number(env.TEMPO_SEED ?? 1000);
  const t: Record<string, number> = {};
  const inc = (k: string, by = 1) => (t[k] = (t[k] ?? 0) + by);
  for (let i = 0; i < n; i++) {
    const first = i % 2 === 0;
    const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
    const them: PlayerId = seat === 'player' ? 'bot' : 'player';
    let s: GameState = createInitialState(base + i, {
      playerDeck: seat === 'player' ? d('Dragapult') : d('Mega Lucario'),
      botDeck: seat === 'bot' ? d('Dragapult') : d('Mega Lucario'),
      deckNames: { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Partial<Record<PlayerId, string>>,
    });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: first ? seat : them });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    let lastKey = '';
    let ourTurn = 0;
    let firstDive = 0;
    let gustSeen = '';
    const order = first ? 'first' : 'second';
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const key = `${s.turn}:${s.turnNumber}`;
      if (key !== lastKey) {
        lastKey = key;
        if (s.turn === seat) {
          ourTurn++;
          const me = s.players[seat];
          const names = me.hand.map((id) => CARD_DB[id].name);
          if (names.includes("Rosa's Encouragement")) {
            const stage2 = [me.active, ...me.bench].some((p) => p?.card.name === 'Dragapult ex');
            const energy = me.discard.filter((id) => CARD_DB[id].supertype === 'Energy').length;
            const behind = me.prizes.length > s.players[them].prizes.length;
            if (stage2 && energy > 0) inc(`Rosa in hand, Dragapult ex in play, Energy in discard: ${behind ? 'playable' : 'BLOCKED (not behind)'}`);
          }
        }
      }
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      if (who === seat && s.turn === seat && s.phase === 'main' && key !== gustSeen) {
        gustSeen = key;
        const megas = s.players[them].bench.filter((p) => p.card.name === 'Mega Lucario ex');
        const boss = s.players[seat].hand.some((id) => CARD_DB[id].name === "Boss's Orders");
        if (megas.length) inc(`turn start: benched Mega (energy ${megas.map((m) => m.energyCards.length).join('/')}), Boss in hand ${boss}, Supporter in hand ${s.players[seat].hand.filter((id) => CARD_DB[id].subtypes?.includes('Supporter')).length}`);
      }
      if (who === seat && s.pendingChoice?.handler === 'bossOrders' && a.type === 'ResolveChoice') {
        const opt = s.pendingChoice.options[a.picks[0]];
        const slot = opt?.kind === 'pokemon' ? opt.slot : null;
        const target = typeof slot === 'number' ? s.players[them].bench[slot] : null;
        inc(`Boss target: ${target?.card.name ?? '?'} (energy ${target?.energyCards.length ?? '?'})`);
      }
      if (a.type === 'UseTrainer' && CARD_DB[a.cardId].name === "Lillie's Determination" && s.turn === who) {
        const prizes = s.players[who].prizes.length;
        inc(`Lillie's by ${who === seat ? 'Dragapult' : 'Lucario'}: ${prizes === 6 ? 'draws 8' : 'draws 6'}`);
      }
      if (who === seat && a.type === 'Attack') {
        const name = s.players[seat].active?.card.attacks?.[a.attackIndex]?.name ?? '?';
        const before = s.players[seat].prizes.length;
        const next = applyAction(s, a);
        // Resolve the attack's own choices (counters) before counting.
        let after = next;
        for (let j = 0; j < 20 && after.pendingChoice && actingPlayer(after) === seat; j++)
          after = applyAction(after, chooseAction(after, seat));
        const taken = before - after.players[seat].prizes.length;
        if (name === 'Phantom Dive') {
          if (!firstDive) firstDive = ourTurn;
          inc(`Phantom Dive took ${Math.min(taken, 4)} Prizes`);
          const kos = after.log.slice(s.log.length).filter((l) => / was knocked out!/.test(String((l as { text?: string }).text ?? l))).length;
          inc(`Phantom Dive Knocked Out ${Math.min(kos, 3)}`);
        }
        s = after;
        continue;
      }
      s = applyAction(s, a);
    }
    const won = s.winner === seat;
    inc(`${order}: games`);
    inc(`${order}: wins`, won ? 1 : 0);
    for (const by of [2, 3, 4])
      inc(`${order}: dived by our turn ${by}`, firstDive && firstDive <= by ? 1 : 0);
    if (firstDive && firstDive <= 3) inc(`${order}: won when dived by turn 3`, won ? 1 : 0);
    if (!firstDive || firstDive > 3) inc(`${order}: won when not dived by turn 3`, won ? 1 : 0);
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('TEMPO', k, v);
}, 900000);
