import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { energyOn } from '../../engine/passives';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';

// Jet Headbutt in Dragapult vs Mega Lucario: how Dragapult ex came to be Active that turn, with what Energy, and
// whether it was Knocked Out on the opponent's next turn.
// HEADBUTT=1 [HEADBUTT_N=500] [HEADBUTT_SEED=1000] npx vitest run src/ai/tune/headbutt
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;

it.skipIf(!env.HEADBUTT)('jet headbutt', () => {
  const n = Number(env.HEADBUTT_N ?? 500);
  const base = Number(env.HEADBUTT_SEED ?? 1000);
  const t: Record<string, number> = {};
  const inc = (k: string, by = 1) => (t[k] = (t[k] ?? 0) + by);
  for (let i = 0; i < n; i++) {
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
    let lastKey = '';
    let how = '';
    let watch: { id: string; tag: string } | null = null;
    let headbutts = 0;
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const key = `${s.turn}:${s.turnNumber}`;
      if (key !== lastKey) {
        lastKey = key;
        if (s.turn === seat) {
          // Our turn: the Pokemon watched since our last Jet Headbutt is still in play, so it survived.
          if (watch) {
            const alive = [s.players[seat].active, ...s.players[seat].bench].some((p) => p?.instanceId === watch!.id);
            inc(`${watch.tag} -> ${alive ? 'survived' : 'KNOCKED OUT'}`);
            watch = null;
          }
          const active = s.players[seat].active;
          how = active?.card.name === 'Dragapult ex' ? 'already Active at turn start' : '';
        }
      }
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      if (who === seat && s.turn === seat) {
        if (a.type === 'Evolve' && a.target === 'active' && CARD_DB[a.cardId].name === 'Dragapult ex') how = 'evolved in the Active Spot';
        if (a.type === 'Retreat' && s.players[seat].bench[a.benchIndex]?.card.name === 'Dragapult ex') how = 'retreated into';
        if (a.type === 'Promote' && s.players[seat].bench[a.benchIndex]?.card.name === 'Dragapult ex') how = 'promoted';
        if (a.type === 'Attack') {
          const active = s.players[seat].active!;
          const name = active.card.attacks?.[a.attackIndex]?.name;
          if (active.card.name === 'Dragapult ex' && name === 'Jet Headbutt') {
            headbutts++;
            const e = energyOn(s, active).map((x) => x[0]).join('') || '-';
            const hand = s.players[seat].hand.map((id) => CARD_DB[id].name);
            const benchDragapult = s.players[seat].bench.some((p) => p.card.name === 'Dragapult ex');
            const tag = `${how || 'promoted (their turn)'} | energy ${e}`;
            inc(`HB ${tag}`);
            inc(`HB energy in hand: ${hand.some((h) => h.endsWith('Energy')) ? 'yes' : 'no'}; attached this turn: ${s.turnFlags.energyAttached}`);
            inc(`HB other Dragapult ex on Bench: ${benchDragapult}`);
            inc(`HB how: ${how || 'promoted (their turn)'}`);
            watch = { id: active.instanceId, tag: `after HB (${how || 'promoted (their turn)'})` };
          }
        }
      }
      if (who === seat && a.type === 'Promote' && s.players[seat].bench[a.benchIndex]?.card.name === 'Dragapult ex') how = 'promoted';
      s = applyAction(s, a);
    }
    if (watch) inc(`${watch.tag} -> game ended`);
    const won = s.winner === seat;
    inc(`${won ? 'W' : 'L'} games`);
    inc(`${won ? 'W' : 'L'} games with a Jet Headbutt`, headbutts > 0 ? 1 : 0);
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('HB', k, v);
}, 900000);
