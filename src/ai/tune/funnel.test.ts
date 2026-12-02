import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { energyOn } from '../../engine/passives';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';

// Where Dragapult's turn-3/4 Phantom Dive is lost: the state of the line at the end of each of its first turns, in
// games without a dive by then, grouped. FUNNEL=1 [FUNNEL_N=1000] [FUNNEL_SEED=100000] npx vitest run src/ai/tune/funnel
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;

function lineState(s: GameState, me: PlayerId): string {
  const p = s.players[me];
  const inPlay = [p.active, ...p.bench].filter((x) => !!x);
  const count = (n: string) => inPlay.filter((x) => x!.card.name === n).length;
  const hand = p.hand.map((id) => CARD_DB[id].name);
  const has = (n: string) => hand.includes(n);
  const fp = (x: (typeof inPlay)[number]) => {
    const e = energyOn(s, x!);
    return `${e.includes('Fire') ? 'F' : ''}${e.includes('Psychic') ? 'P' : ''}`;
  };
  const drag = inPlay.filter((x) => x!.card.name === 'Dragapult ex');
  const drak = inPlay.filter((x) => x!.card.name === 'Drakloak');
  if (drag.length) return `Dragapult ex in play (best ${drag.map(fp).sort().reverse()[0] || '-'})`;
  if (drak.length)
    return `Drakloak x${drak.length} (best ${drak.map(fp).sort().reverse()[0] || '-'}), Dragapult ex in hand: ${has('Dragapult ex')}`;
  if (count('Dreepy'))
    return `Dreepy only x${count('Dreepy')}, Drakloak in hand: ${has('Drakloak')}`;
  return `no line in play, Dreepy in hand: ${has('Dreepy')}`;
}

it.skipIf(!env.FUNNEL)(
  'funnel',
  () => {
    const n = Number(env.FUNNEL_N ?? 1000);
    const base = Number(env.FUNNEL_SEED ?? 100000);
    const t: Record<string, number> = {};
    const inc = (k: string) => (t[k] = (t[k] ?? 0) + 1);
    for (let i = 0; i < n; i++) {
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
      let ourTurn = 0;
      let lastKey = '';
      let dived = false;
      const ends: string[] = [];
      for (let k = 0; s.phase !== 'game-over' && k < 4000 && ourTurn <= 4; k++) {
        const key = `${s.turn}:${s.turnNumber}`;
        if (key !== lastKey && s.turn === seat && s.phase === 'main') {
          lastKey = key;
          ourTurn += 1;
        }
        const who = actingPlayer(s);
        const a = chooseAction(s, who);
        if (
          who === seat &&
          s.turn === seat &&
          (a.type === 'EndTurn' || a.type === 'Attack') &&
          ourTurn <= 4
        ) {
          const name =
            a.type === 'Attack' ? s.players[seat].active?.card.attacks?.[a.attackIndex]?.name : '';
          if (name === 'Phantom Dive') dived = true;
          if (!dived && ends.length < ourTurn) {
            ends.push(lineState(s, seat));
            // FUNNEL_DETAIL=3: the hand and board when the turn ends with a Dragapult ex short of Energy.
            if (
              env.FUNNEL_DETAIL &&
              ourTurn === Number(env.FUNNEL_DETAIL) &&
              ends[ourTurn - 1].startsWith('Dragapult ex in play') &&
              !ends[ourTurn - 1].includes('FP')
            ) {
              const p = s.players[seat];
              const mon = (x: NonNullable<typeof p.active>) =>
                `${x.card.name}[${energyOn(s, x).join('')}]`;
              console.log(
                `DETAIL ${i} attached:${s.turnFlags.energyAttached} sup:${s.turnFlags.supporterPlayed} | hand: ${p.hand.map((id) => CARD_DB[id].name).join(', ')} | ${[
                  p.active,
                  ...p.bench,
                ]
                  .filter((x) => !!x)
                  .map((x) => mon(x!))
                  .join(' ')} | discard E: ${p.discard
                  .filter((id) => CARD_DB[id].supertype === 'Energy')
                  .map((id) => CARD_DB[id].name[0])
                  .join('')}`,
              );
            }
          }
        }
        s = applyAction(s, a);
      }
      const tag = first ? 'first' : 'second';
      if (ends[1]?.startsWith('Dreepy only') && ends[1].endsWith('false'))
        console.log(`FUNNELGAME T2 Dreepy-only ${i}`);
      for (let turn = 2; turn <= 4; turn++) {
        if (ends.length >= turn) inc(`T${turn} end, no dive yet (${tag}): ${ends[turn - 1]}`);
      }
    }
    for (const [k, v] of Object.entries(t).sort()) console.log('FUNNEL', v, k);
  },
  3600000,
);
