import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { lineMove } from '../koPlan';
import { wantedSwap } from '../moves';
import { planFor } from '../plan';
import { isExposed } from '../prizeMap';
import { env } from './harness';

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
it.skipIf(!env.DBG)('dbg', () => {
  const i = Number(env.DBG);
  const base = Number(env.DBG_SEED ?? 100000);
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
  for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
    const who = actingPlayer(s);
    const a = chooseAction(s, who);
    if (who === seat && a.type === 'Retreat') {
      const p = s.players[seat];
      const plan = planFor(s, seat)!;
      console.log('RETREAT turn', s.turnNumber, p.active?.card.name, '->', p.bench[a.benchIndex]?.card.name,
        'lineMove', JSON.stringify(lineMove(s, seat)), 'wantedSwap', wantedSwap(s, seat, plan), 'exposed', isExposed(s, seat, plan, p.active!),
        'bench', p.bench.map((b) => b.card.name + ':' + b.energyCards.length).join(','));
    }
    s = applyAction(s, a);
  }
}, 60000);
