import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
const nm = (id: string) => CARD_DB[id]?.name ?? id;
const mon = (p: PokemonInPlay | null) =>
  p
    ? `${p.card.name.replace('Mega Lucario ex', 'MLex').replace('Dragapult ex', 'DPex')}(${p.damageCounters}c,${p.energyCards.length}e)`
    : '-';

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// One line per turn of Dragapult vs Mega Lucario (Prizes, both boards with damage counters and Energy, hand sizes)
// and the key plays: TURNS=8,9 npx vitest run src/ai/tune/turns
it.skipIf(!env.TURNS)(
  'turns',
  () => {
    for (const i of String(env.TURNS).split(',').map(Number)) {
      const first = i % 2 === 0;
      const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
      const them: PlayerId = seat === 'player' ? 'bot' : 'player';
      let s: GameState = createInitialState(100000 + i, {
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
      let last = -1;
      for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
        const who = actingPlayer(s);
        if (s.turnNumber !== last && s.phase === 'main') {
          last = s.turnNumber;
          const me = s.players[seat],
            op = s.players[them];
          console.log(
            `T${s.turnNumber} ${who === seat ? 'DRAG' : 'LUC '} prizes ${me.prizes.length}-${op.prizes.length} | D: ${mon(me.active)} / ${me.bench.map(mon).join(' ')} h${me.hand.length} | L: ${mon(op.active)} / ${op.bench.map(mon).join(' ')} h${op.hand.length}`,
          );
        }
        const a = chooseAction(s, who);
        if (a.type === 'Attack') {
          const atk =
            s.players[who].active?.card.attacks?.[(a as { attackIndex: number }).attackIndex]?.name;
          console.log(`   ${who === seat ? 'D' : 'L'} attacks ${atk}`);
        } else if (
          a.type === 'UseTrainer' &&
          [
            "Boss's Orders",
            'Judge',
            'Unfair Stamp',
            "Wally's Compassion",
            'Crushing Hammer',
          ].includes(nm(a.cardId))
        ) {
          console.log(`   ${who === seat ? 'D' : 'L'} plays ${nm(a.cardId)}`);
        } else if (
          a.type === 'Evolve' &&
          ['Hariyama', 'Mega Lucario ex', 'Dragapult ex'].includes(nm(a.cardId))
        ) {
          console.log(`   ${who === seat ? 'D' : 'L'} evolves ${nm(a.cardId)}`);
        }
        s = applyAction(s, a);
      }
      console.log('winner', s.winner === seat ? 'DRAGAPULT' : 'LUCARIO');
    }
  },
  600000,
);
