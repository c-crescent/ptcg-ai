import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
const nm = (id: string) => CARD_DB[id]?.name ?? id;

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
it.skipIf(!env.DBG4)('dbg4', () => {
  const tally: Record<string, number> = {};
  const ids = String(env.DBG4).split(',').map(Number);
  for (const i of ids) {
    const first = i % 2 === 0;
    const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
    const them: PlayerId = seat === 'player' ? 'bot' : 'player';
    let s: GameState = createInitialState(100000 + i, {
      playerDeck: seat === 'player' ? d('Dragapult') : d('Mega Lucario'),
      botDeck: seat === 'bot' ? d('Dragapult') : d('Mega Lucario'),
      deckNames: { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Partial<Record<PlayerId, string>>,
    });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: first ? seat : them });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    // Where Dragapult ex sits when the Dragapult player's turn 2 and 3 start.
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) s = applyAction(s, chooseAction(s, actingPlayer(s)));
    const p = s.players[seat];
    for (const [zone, list] of [['prizes', p.prizes], ['discard', p.discard], ['deck', p.deck], ['hand', p.hand]] as const) {
      for (const id of list) {
        const n = nm(id);
        if (['Dragapult ex', 'Drakloak', 'Dreepy'].includes(n)) tally[`${n}@${zone}`] = (tally[`${n}@${zone}`] ?? 0) + 1;
      }
    }
  }
  console.log('games', ids.length);
  for (const [k, v] of Object.entries(tally).sort()) console.log(k, (v / ids.length).toFixed(2));
}, 600000);
