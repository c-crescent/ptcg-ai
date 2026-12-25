import { it } from 'vitest';
// @ts-expect-error no Node types in this project (see env.ts); vitest runs it under Node
import { readFileSync, writeFileSync } from 'node:fs';
import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { OPPONENT_DECKS } from '../../opponents';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { env } from './env';

// Scratch (tuning session): DUMP=<label> DUMP_GAMES=0,1,2 writes .tune/<label>-<i>.txt, a readable log of each
// traced game with the board at the start of every turn.
const name = (id: string) => CARD_DB[id]?.name ?? id;
const mon = (p: PokemonInPlay) => {
  const energy = p.energyCards.map((id) => name(id).replace(/ Energy$/, '')).join('+');
  const tools = p.tools.map(name).join('+');
  return `${p.card.name}${p.damageCounters ? ` [${p.damageCounters * 10}]` : ''}${energy ? ` {${energy}}` : ''}${tools ? ` <${tools}>` : ''}`;
};
const board = (state: GameState, names: Record<PlayerId, string>) =>
  (['player', 'bot'] as const)
    .map((id) => {
      const p = state.players[id];
      return [
        `  # ${names[id]}: prizes ${p.prizes.length}, deck ${p.deck.length}, discard ${p.discard.length}`,
        `  #   active: ${p.active ? mon(p.active) : '-'}`,
        `  #   bench:  ${p.bench.map(mon).join(' | ') || '-'}`,
        `  #   hand: ${p.hand.map(name).join(', ')}`,
      ].join('\n');
    })
    .join('\n');

// The cards that came to a hand and those that went to its discard pile, by name: the log only counts them.
const gained = (before: string[], after: string[]): string[] => {
  const left = before.slice();
  return after.filter((id) => {
    const at = left.indexOf(id);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
};
const handChange = (before: GameState, after: GameState): string =>
  (['player', 'bot'] as const)
    .flatMap((id) => {
      const drew = gained(before.players[id].hand, after.players[id].hand);
      const lost = gained(before.players[id].discard, after.players[id].discard);
      return [
        ...(drew.length > 0 ? [`    ${id} to hand: ${drew.map(name).join(', ')}`] : []),
        ...(lost.length > 0 ? [`    ${id} discards: ${lost.map(name).join(', ')}`] : []),
      ];
    })
    .join('\n');

it.skipIf(!env.DUMP)('dump games', () => {
  const label = env.DUMP!;
  const lines = readFileSync(`.tune/${label}.trace.jsonl`, 'utf8').trim().split('\n');
  const head = JSON.parse(lines[0]);
  const deckOf = (n: string) => OPPONENT_DECKS.find((d) => d.name === n)!.cards;
  const wanted = env.DUMP_GAMES!.split(',').map(Number);
  for (const line of lines.slice(1)) {
    const { i, moves, why } = JSON.parse(line) as {
      i: number;
      moves: Action[];
      why?: Record<number, string>;
    };
    if (!wanted.includes(i)) continue;
    const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
    const other: PlayerId = seat === 'player' ? 'bot' : 'player';
    const names = { [seat]: head.deck, [other]: head.opp } as Record<PlayerId, string>;
    const decks = { [seat]: deckOf(head.deck), [other]: deckOf(head.opp) } as Record<PlayerId, string[]>;
    const options = { playerDeck: decks.player, botDeck: decks.bot, deckNames: names };
    let state = createInitialState(head.seed + i, options);
    const out: string[] = [`game ${i} seed ${head.seed + i}: ${names.player} = player, ${names.bot} = bot`];
    let logAt = 0;
    let turnSeen = -1;
    const flush = () => {
      for (; logAt < state.log.length; logAt += 1) out.push(state.log[logAt]);
    };
    for (const [m, action] of moves.entries()) {
      if (state.phase === 'main' && state.turnNumber !== turnSeen) {
        flush();
        turnSeen = state.turnNumber;
        out.push('', `=== turn ${state.turnNumber}: ${names[state.turn]} ===`, board(state, names));
      }
      const before = state;
      state = applyAction(state, action);
      flush();
      const cards = handChange(before, state);
      if (cards) out.push(cards);
      // Why the bot made the move (see src/ai/why.ts), under what it did.
      if (why?.[m]) out.push(`    [${m}] why: ${why[m]}`);
    }
    flush();
    out.push('', `winner: ${state.winner ? names[state.winner] : '-'}`);
    out.push('', `Replay: ${JSON.stringify({ seed: head.seed + i, options, actions: moves })}`);
    writeFileSync(`.tune/${label}-${i}.txt`, out.join('\n') + '\n');
  }
});
