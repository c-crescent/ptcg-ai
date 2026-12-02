import { it } from 'vitest';
import { applyAction, canPayCost, createInitialState } from '../../engine/actions';
import { attackCostOf, energyOn } from '../../engine/passives';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// Where Dragapult's Crushing Hammer heads land, and whether they cost the target its best attack.
it.skipIf(!env.HAMMER)('hammer', () => {
  const t: Record<string, number> = {};
  const inc = (k: string) => (t[k] = (t[k] ?? 0) + 1);
  for (let i = 0; i < 300; i++) {
    let s = createInitialState(50000 + i, { playerDeck: d('Dragapult'), botDeck: d('Mega Lucario'), deckNames: { player: 'Dragapult', bot: 'Mega Lucario' } });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: i % 2 ? 'player' : 'bot' });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      const c = s.pendingChoice;
      if (who === 'player' && c?.handler === 'crushingHammer' && a.type === 'ResolveChoice') {
        const o = c.options[a.picks[0]];
        if (o.kind === 'energy') {
          const p = o.slot === 'active' ? s.players.bot.active! : s.players.bot.bench[o.slot];
          const best = (e: ReturnType<typeof energyOn>) =>
            Math.max(-1, ...(p.card.attacks ?? []).map((at) => (canPayCost(e, attackCostOf(s, p, at)) ? at.damage : -1)));
          const now = energyOn(s, p);
          const after = now.slice(0, -1);
          inc(`heads on ${p.card.name} (${o.slot === 'active' ? 'Active' : 'Bench'}) energy=${now.length}${best(after) < best(now) ? ' WEAKENS' : ''}`);
        }
      }
      s = applyAction(s, a);
    }
  }
  for (const [k, v] of Object.entries(t).sort((x, y) => y[1] - x[1])) console.log('HAMMER', v, k);
}, 600000);
