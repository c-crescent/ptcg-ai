import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { energyOn } from '../../engine/passives';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';

const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
const LINE = ['Dreepy', 'Drakloak', 'Dragapult ex'];

/** A one-line picture of Dragapult's side. */
function snap(s: GameState, me: PlayerId) {
  const p = s.players[me];
  const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);
  const hand = names(p.hand);
  const count = (xs: string[], n: string) => xs.filter((x) => x === n).length;
  const energy = (xs: string[]) => ['Fire', 'Psychic', 'Darkness'].map((t) => `${t[0]}${count(xs, `${t} Energy`)}`).join('');
  const inPlay = [p.active, ...p.bench].filter((x) => !!x);
  const line = inPlay
    .filter((x) => LINE.includes(x!.card.name))
    .map((x) => `${x!.card.name.replace(' ex', '')}${x === p.active ? '*' : ''}[${energyOn(s, x!).join('').replace(/Fire/g, 'F').replace(/Psychic/g, 'P').replace(/Darkness/g, 'D')}]`);
  return {
    text:
      `active=${p.active?.card.name ?? '-'} line=${line.join(' ') || '-'} | hand: ${hand.length} cards, ` +
      `energy ${energy(hand)}, Dreepy ${count(hand, 'Dreepy')} Drakloak ${count(hand, 'Drakloak')} Dragapult ${count(hand, 'Dragapult ex')}, ` +
      `supporters ${hand.filter((_, i) => CARD_DB[p.hand[i]].subtypes?.includes('Supporter')).join('/') || '-'} | deck energy ${energy(names(p.deck))}`,
    dragapults: inPlay.filter((x) => x!.card.name === 'Dragapult ex'),
    drakloaks: inPlay.filter((x) => x!.card.name === 'Drakloak').length,
    dragapultInHand: count(hand, 'Dragapult ex'),
    energyInHand: hand.filter((n) => n.endsWith('Energy')).length,
  };
}

it.skipIf(!env.NODIVE)('no-dive losses: first three turns', () => {
  const n = Number(env.NODIVE_N ?? 400);
  const samples = Number(env.NODIVE_SAMPLES ?? 6);
  const cause: Record<string, number> = {};
  let games = 0;
  let printed = 0;
  for (let i = 0; i < n; i++) {
    const seat: PlayerId = i % 2 ? 'player' : 'bot';
    const them: PlayerId = seat === 'player' ? 'bot' : 'player';
    const names = { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Record<PlayerId, string>;
    let s = createInitialState(50000 + i, { playerDeck: d(names.player), botDeck: d(names.bot), deckNames: names });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: (i >> 1) % 2 ? seat : them });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    const lines: string[] = [];
    let ourTurn = 0;
    let lastTurn = '';
    let endOfTurn3: ReturnType<typeof snap> | null = null;
    let dived = false;
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const key = `${s.turn}:${s.turnNumber}`;
      if (s.turn === seat && s.phase === 'main' && key !== lastTurn) {
        lastTurn = key;
        ourTurn += 1;
        if (ourTurn <= 3) lines.push(`  T${ourTurn} start: ${snap(s, seat).text}`);
      }
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      if (who === seat && ourTurn <= 3) {
        const desc =
          a.type === 'AttachEnergy' ? `attach ${CARD_DB[a.cardId].name} -> ${a.target === 'active' ? 'active ' + s.players[seat].active?.card.name : s.players[seat].bench[a.target]?.card.name}` :
          a.type === 'Evolve' ? `evolve ${CARD_DB[a.cardId].name}` :
          a.type === 'UseTrainer' && CARD_DB[a.cardId].subtypes?.includes('Supporter') ? `supporter ${CARD_DB[a.cardId].name}` :
          a.type === 'Retreat' ? 'retreat' :
          a.type === 'Attack' ? `attack ${s.players[seat].active?.card.attacks?.[a.attackIndex]?.name}` : '';
        if (desc) lines.push(`     ${desc}`);
      }
      if (who === seat && (a.type === 'EndTurn' || a.type === 'Attack') && ourTurn <= 3) {
        const end = snap(s, seat);
        lines.push(`  T${ourTurn} end:   ${end.text}`);
        if (ourTurn === 3) endOfTurn3 = end;
      }
      if (who === seat && a.type === 'Attack' && s.players[seat].active?.card.attacks?.[a.attackIndex]?.name === 'Phantom Dive') dived = true;
      s = applyAction(s, a);
    }
    if (s.winner !== them || dived) continue;
    games += 1;
    // What blocked Phantom Dive by the end of Dragapult's third turn (or when the game ended before it).
    const end = endOfTurn3;
    let c: string;
    if (!end) c = `game over before the end of Dragapult's turn 3 (${ourTurn} turns)`;
    else if (end.dragapults.length === 0)
      c = end.drakloaks === 0 ? 'turn 3: no Drakloak and no Dragapult ex in play'
        : end.dragapultInHand > 0 ? 'turn 3: Drakloak in play, Dragapult ex in hand (held back)'
        : 'turn 3: Drakloak in play, no Dragapult ex card';
    else c = 'turn 3: Dragapult ex in play but short of Fire/Psychic';
    cause[c] = (cause[c] ?? 0) + 1;
    if (printed < samples) {
      printed += 1;
      console.log(`NODIVE game ${50000 + i} (${(i >> 1) % 2 ? 'first' : 'second'}) -> ${c}\n${lines.join('\n')}`);
    }
  }
  console.log(`NODIVE no-dive losses: ${games} of ${n} games`);
  for (const [k, v] of Object.entries(cause).sort((a, b) => b[1] - a[1])) console.log(`NODIVE ${v} ${k}`);
}, 900000);
