import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
const nm = (id: string) => CARD_DB[id]?.name ?? id;

// Each Pokemon in play, the Active first: name[Energy initials]+damage counters.
const board = (s: GameState, side: PlayerId) =>
  [s.players[side].active, ...s.players[side].bench]
    .map((x) =>
      x
        ? `${x.card.name}[${x.energyCards.map((id) => nm(id)[0]).join('')}]${x.damageCounters ? '+' + x.damageCounters : ''}`
        : '-',
    )
    .join(' ');
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
// The Dragapult side's hand at the start of each of its turns and every action it takes, against Mega Lucario (dev
// seeds): TRACE=17,41 [TRACE_TURNS=8] [TRACE_SEED=100000] [TRACE_BOARD=1] npx vitest run src/ai/tune/trace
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
            `T${s.turnNumber} hand: ${p.hand.map(nm).join(', ')} | ${board(s, seat)} | prizes ${p.prizes.length}`,
          );
          if (env.TRACE_BOARD) {
            const energy = (ids: string[]) =>
              ids
                .filter((id) => CARD_DB[id]?.supertype === 'Energy')
                .map((id) => nm(id)[0])
                .sort()
                .join('');
            console.log(
              `   them: ${board(s, them)} | hand ${s.players[them].hand.length} || our Energy deck ${energy(p.deck)} prizes ${energy(p.prizes)} discard ${energy(p.discard)}`,
            );
          }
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
        if (env.TRACE_BOARD && who === seat && a.type !== 'EndTurn')
          console.log(`     -> ${board(s, seat)}`);
      }
      console.log('end phase', s.phase, 'winner', s.winner);
    }
  },
  600000,
);
