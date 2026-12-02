import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { trainerPriority } from '../situation';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
const nm = (id: string) => CARD_DB[id]?.name ?? id;

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// DBG6=game:turn — stop when the Dragapult side is about to attack on that turn, and look at the hand.
it.skipIf(!env.DBG6)('dbg6', () => {
  const [i, turn] = String(env.DBG6).split(':').map(Number);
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
  for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
    const who = actingPlayer(s);
    const a = chooseAction(s, who);
    if (who === seat && s.turnNumber === turn && a.type === 'Attack') break;
    s = applyAction(s, a);
  }
  const p = s.players[seat];
  console.log('hand', p.hand.map(nm).join(', '));
  for (const id of p.hand) console.log(nm(id), 'prio', trainerPriority(s, seat, id, true));
  const pad = p.hand.find((id) => nm(id) === 'Poké Pad');
  if (pad) {
    let after = applyAction(s, { type: 'UseTrainer', player: seat, cardId: pad });
    console.log('pad applied', after !== s);
    for (let g = 0; g < 8 && actingPlayer(after) === seat; g++) {
      if (!after.pendingSearch && !after.pendingChoice && !after.pendingAttach) break;
      const a = chooseAction(after, seat);
      console.log(' step', JSON.stringify(a).slice(0, 200));
      after = applyAction(after, a);
    }
    console.log('hand after', after.players[seat].hand.map(nm).join(', '));
    console.log('next action', JSON.stringify(chooseAction(after, seat)));
  }
}, 600000);
