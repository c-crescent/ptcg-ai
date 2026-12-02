import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';
import { CARD_DB } from '../../cards/data';
import { threatTo } from '../threat';
import { remainingHp } from '../../engine/damage';
import { energyOn } from '../../engine/passives';

// Step-by-step: what our Pokemon carried when Mega Lucario Knocked them Out, and how bench-outs happen.
// KOS=1 [KOS_N=500] [KOS_SEED=1000] npx vitest run src/ai/tune/kos
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;

it.skipIf(!env.KOS)('kos', () => {
  const n = Number(env.KOS_N ?? 500);
  const base = Number(env.KOS_SEED ?? 1000);
  const t: Record<string, number> = {};
  const inc = (k: string, by = 1) => (t[k] = (t[k] ?? 0) + by);
  for (let i = 0; i < n; i++) {
    // Same seating as harness.playGame.
    const first = i % 2 === 0;
    const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
    const them: PlayerId = seat === 'player' ? 'bot' : 'player';
    const decks = { [seat]: d('Dragapult'), [them]: d('Mega Lucario') } as Record<PlayerId, string[]>;
    let s: GameState = createInitialState(base + i, {
      playerDeck: decks.player,
      botDeck: decks.bot,
      deckNames: { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Partial<Record<PlayerId, string>>,
    });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: first ? seat : them });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    // Damage on each of our Pokemon at the start of Lucario's turn, by instance id.
    let startDamage = new Map<string, number>();
    let lastTurnKey = '';
    let promoted = '';
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const key = `${s.turn}:${s.turnNumber}`;
      if (key !== lastTurnKey) {
        lastTurnKey = key;
        if (s.turn === seat) {
          const me = s.players[seat];
          const act = me.active;
          if (act?.card.name === 'Dragapult ex' && act.damageCounters > 0 && threatTo(s, seat, act) + 30 >= remainingHp(act, s)) {
            const others = me.bench.filter((b) => b.card.name === 'Dragapult ex');
            const drak = me.bench.filter((b) => b.card.name === 'Drakloak').length;
            const healthy = others.filter((b) => threatTo(s, seat, b) + 30 < remainingHp(b, s));
            inc(`turn start: Active Dragapult ex in KO range; benched Dragapult ex ${others.length} (healthy ${healthy.length}, with F+P ${healthy.filter((b) => { const e = energyOn(s, b); return e.includes('Fire') && e.includes('Psychic'); }).length}), Drakloak ${drak}`);
          }
        }
        if (s.turn === them) {
          startDamage = new Map();
          const me = s.players[seat];
          for (const p of [me.active, ...me.bench].filter((x): x is PokemonInPlay => !!x))
            startDamage.set(p.instanceId, p.damageCounters * 10);
        }
      }
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      const before = s;
      if (who === seat && s.turn === seat && (a.type === 'EndTurn' || a.type === 'Attack')) {
        const st = s.stadium ? CARD_DB[s.stadium].name : '-';
        const ruinsInHand = s.players[seat].hand.some((id) => CARD_DB[id].name === 'Risky Ruins');
        const dragInPlay = [s.players[seat].active, ...s.players[seat].bench].some((x) => x?.card.name === 'Dragapult ex' || x?.card.name === 'Drakloak');
        if (ruinsInHand && dragInPlay) inc(`our turn end, Ruins in hand, Drakloak/Dragapult in play, stadium ${st}, stadiumPlayed ${s.turnFlags.stadiumPlayed}`);
      }
      if (who === seat && a.type === 'Promote') {
        const me = s.players[seat];
        const chosen = me.bench[(a as { benchIndex: number }).benchIndex];
        const opts = me.bench.map((b) => b.card.name).sort().join(',');
        const dragReady = (b: PokemonInPlay) => b.card.name === 'Drakloak' && me.hand.some((id) => CARD_DB[id].name === 'Dragapult ex');
        inc(`promote ${chosen?.card.name}${chosen && dragReady(chosen) ? ' (Dragapult ex in hand)' : ''} | from ${opts.length > 70 ? opts.slice(0, 70) + '...' : opts}`);
        promoted = chosen?.instanceId ?? '';
      }
      s = applyAction(s, a);
      if (promoted && s.turn === seat && before.turn !== seat) {
        // First moment of our turn after a promotion: nothing to do here; evaluated at our turn end.
      }
      // A Knock Out of one of ours during their turn.
      if (before.turn === them) {
        const was = [before.players[seat].active, ...before.players[seat].bench].filter((x): x is PokemonInPlay => !!x);
        const now = new Set(
          [s.players[seat].active, ...s.players[seat].bench].filter((x): x is PokemonInPlay => !!x).map((p) => p.instanceId),
        );
        for (const p of was) {
          if (now.has(p.instanceId)) continue;
          if (!s.players[seat].discard.includes(p.card.id) && s.phase !== 'game-over') continue;
          const pre = startDamage.get(p.instanceId) ?? 0;
          const stadium = before.stadium ? CARD_DB[before.stadium].name : "-";
          inc(`KO ${p.card.name} | carried ${pre} into their turn | stadium ${stadium}`);
        }
      }
    }
    const won = s.winner === seat;
    if (!won && !s.players[seat].active) {
      inc(`benchout loss at turn ${Math.min(s.turnNumber, 9)}`);
    }
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('KOS', k, v);
}, 900000);
