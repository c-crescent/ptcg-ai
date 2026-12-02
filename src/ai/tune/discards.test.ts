import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
it.skipIf(!env.DISCARDS)('discards', () => {
  for (const opp of ['Mega Lucario', 'Mega Excadrill']) {
    const tally: Record<string, number> = {};
    const early: Record<string, number> = {};
    let balls = 0;
    for (let i = 0; i < 200; i++) {
      let s = createInitialState(7000 + i, { playerDeck: d('Dragapult'), botDeck: d(opp), deckNames: { player: 'Dragapult', bot: opp } });
      s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: i % 2 ? 'player' : 'bot' });
      s = runBotSetup(runBotSetup(s, 'player'), 'bot');
      for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
        const who = actingPlayer(s);
        const a = chooseAction(s, who);
        const c = s.pendingChoice;
        if (who === 'player' && c?.handler === 'ultraBallDiscard' && a.type === 'ResolveChoice') {
          balls++;
          const turn = Math.ceil(s.turnNumber / 2);
          for (const p of a.picks) {
            const o = c.options[p];
            const name = o.kind === 'hand' ? CARD_DB[o.cardId].name : '?';
            tally[name] = (tally[name] ?? 0) + 1;
            if (turn <= 2) early[name] = (early[name] ?? 0) + 1;
          }
        }
        s = applyAction(s, a);
      }
    }
    const fmt = (t: Record<string, number>) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`DISC ${opp}: ${balls} Ultra Balls\n  all: ${fmt(tally)}\n  turns 1-2: ${fmt(early)}`);
  }
}, 600000);
