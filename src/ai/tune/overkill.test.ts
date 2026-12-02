import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// Counts Phantom Dive / Adrena-Brain counters placed on a Pokemon that already had enough damage to be Knocked Out.
it.skipIf(!env.OVERKILL)('overkill', () => {
  const t = { placed: 0, wasted: 0, dives: 0, divesWasting: 0 };
  for (let i = 0; i < 300; i++) {
    let s = createInitialState(50000 + i, { playerDeck: d('Dragapult'), botDeck: d('Mega Lucario'), deckNames: { player: 'Dragapult', bot: 'Mega Lucario' } });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: i % 2 ? 'player' : 'bot' });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    let wastingThisDive = false;
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      const c = s.pendingChoice;
      if (who === 'player' && c && (c.handler === 'placeCounter' || c.handler === 'adrenaTarget') && a.type === 'ResolveChoice' && a.picks.length) {
        const o = c.options[a.picks[0]];
        if (o.kind === 'pokemon') {
          const side = s.players.bot;
          const p = o.slot === 'active' ? side.active : side.bench[o.slot];
          t.placed++;
          if (p && remainingHp(p, s) <= 0) { t.wasted++; wastingThisDive = true; }
        }
        if (c.handler === 'placeCounter' && Number(c.data?.left) === 1) {
          t.dives++;
          if (wastingThisDive) t.divesWasting++;
          wastingThisDive = false;
        }
      }
      s = applyAction(s, a);
    }
  }
  console.log('OVERKILL', JSON.stringify(t));
}, 600000);
