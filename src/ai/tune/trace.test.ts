import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
const nm = (id: string) => CARD_DB[id]?.name ?? id;

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// The Dragapult side's hand at the start of each of its turns and every action it takes, against Mega Lucario (dev
// seeds): TRACE=17,41 [TRACE_TURNS=8] [TRACE_SEED=100000] npx vitest run src/ai/tune/trace
it.skipIf(!env.TRACE)(
  'trace',
  () => {
    const maxTurn = Number(env.TRACE_TURNS ?? 4);
    for (const i of String(env.TRACE).split(',').map(Number)) {
      const base = Number(env.TRACE_SEED ?? 100000);
      const first = i % 2 === 0;
      const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
      const them: PlayerId = seat === 'player' ? 'bot' : 'player';
      let s: GameState = createInitialState(base + i, {
        playerDeck: seat === 'player' ? d('Dragapult') : d('Mega Lucario'),
        botDeck: seat === 'bot' ? d('Dragapult') : d('Mega Lucario'),
        deckNames: { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Partial<
          Record<PlayerId, string>
        >,
      });
      s = applyAction(s, {
        type: 'ChooseFirst',
        player: s.setup!.coinWinner,
        first: first ? seat : them,
      });
      s = runBotSetup(runBotSetup(s, 'player'), 'bot');
      console.log('=== game', i, 'first', first);
      let lastTurn = -1;
      for (let k = 0; s.phase !== 'game-over' && k < 4000 && s.turnNumber <= maxTurn; k++) {
        const who = actingPlayer(s);
        const p = s.players[seat];
        if (s.turnNumber !== lastTurn && who === seat) {
          lastTurn = s.turnNumber;
          console.log(
            `T${s.turnNumber} hand: ${p.hand.map(nm).join(', ')} | active ${p.active?.card.name} bench ${p.bench.map((b) => b.card.name).join(',')} | prizes ${p.prizes.length}`,
          );
        }
        const a = chooseAction(s, who);
        if (who === seat) {
          const x = a as unknown as Record<string, unknown>;
          const card = typeof x.cardId === 'string' ? nm(x.cardId) : '';
          console.log(`  ${a.type} ${card ?? ''} ${JSON.stringify(a).slice(0, 140)}`);
        } else if (a.type === 'Attack' || a.type === 'UseTrainer') {
          const x = a as unknown as Record<string, unknown>;
          const card = typeof x.cardId === 'string' ? nm(x.cardId) : '';
          console.log(`    opp ${a.type} ${card} ${JSON.stringify(a).slice(0, 100)}`);
        }
        s = applyAction(s, a);
      }
      console.log('end phase', s.phase, 'winner', s.winner);
    }
  },
  600000,
);
