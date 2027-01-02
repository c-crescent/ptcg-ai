import { it } from 'vitest';
import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { actingPlayer, chooseAction, greedyAction } from '../bot';
import { asLiveGame } from '../rollout';
import { keepWhy, takeWhy } from '../why';
import { env } from './env';

/**
 * Plays back an exported game (see scripts/replay.mjs, which passes the log's `Replay:` line as REPLAY_JSON) up to
 * the start of turn REPLAY_TURN, prints the position, then lets the current bot, as it plays live, play that turn (REPLAY_PLAY=1, the
 * default) so a fix can be checked against the exact game. Not part of `npm test`.
 */
interface Replay {
  seed: number;
  options: Parameters<typeof createInitialState>[1];
  actions: Action[];
}

const name = (id: string) => CARD_DB[id]?.name ?? id;
const mon = (p: PokemonInPlay) => {
  const energy = p.energyCards.map((id) => name(id).replace(/ Energy$/, '')).join('+');
  const tools = p.tools.map(name).join('+');
  return `${p.card.name}${p.damageCounters ? ` [${p.damageCounters * 10} dmg]` : ''}${energy ? ` {${energy}}` : ''}${tools ? ` <${tools}>` : ''}`;
};
function board(state: GameState): string {
  const side = (id: PlayerId) => {
    const p = state.players[id];
    return [
      `${id}: prizes ${p.prizes.length}, deck ${p.deck.length}, discard ${p.discard.length}`,
      `  active: ${p.active ? mon(p.active) : '-'}`,
      `  bench:  ${p.bench.map(mon).join(' | ') || '-'}`,
      `  hand (${p.hand.length}): ${p.hand.map(name).join(', ')}`,
    ].join('\n');
  };
  const stadium = state.stadium ? `${name(state.stadium)} (${state.stadiumOwner})` : '-';
  return `turn ${state.turnNumber} (${state.turn}), phase ${state.phase}, stadium ${stadium}\n${side('bot')}\n${side('player')}`;
}
const describe = (action: Action) => {
  const parts: string[] = [action.type];
  if ('cardId' in action && action.cardId) parts.push(name(action.cardId));
  if ('target' in action && action.target !== undefined) parts.push(`-> ${String(action.target)}`);
  if ('benchIndex' in action) parts.push(`bench ${action.benchIndex}`);
  if ('attackIndex' in action) parts.push(`attack ${action.attackIndex}`);
  if ('picks' in action) parts.push(`picks ${JSON.stringify(action.picks)}`);
  if ('yes' in action) parts.push(`yes=${action.yes}`);
  return parts.join(' ');
};

it.skipIf(!env.REPLAY_JSON)('replay', () => {
  const replay = JSON.parse(env.REPLAY_JSON!) as Replay;
  const turn = Number(env.REPLAY_TURN ?? Infinity);
  let state = createInitialState(replay.seed, replay.options);
  let applied = 0;
  const asked: string[] = [];
  const ask = env.REPLAY_ASK === '1';
  keepWhy(ask);
  for (const action of replay.actions) {
    if (state.turnNumber >= turn && state.phase === 'main') break;
    const next = applyAction(state, action);
    // (--why: what the current bot makes of every decision of the bot's seat, next to the move that was made.)
    if (ask && actingPlayer(state) === 'bot') {
      const at = state;
      if (at.phase === 'main' && at.turn === 'bot' && asked.at(-1) !== `T${at.turnNumber}`) {
        if (!asked.includes(`T${at.turnNumber}`)) asked.push('', board(at), `T${at.turnNumber}`);
      }
      takeWhy();
      const now = asLiveGame(Infinity, () => chooseAction(at, 'bot'));
      const why = takeWhy();
      const plan = at.phase === 'setup' ? now : greedyAction(at, 'bot');
      takeWhy();
      const tell = describe(now);
      asked.push(
        `  ${describe(action)}   hand=[${next.players.bot.hand.map(name).join(', ')}]`,
        ...(tell === describe(action) ? [] : [`      NOW: ${tell}`]),
        ...(describe(plan) === tell ? [] : [`      PLAN: ${describe(plan)}`]),
        `      why: ${(why ?? '').slice(0, 300)}`,
      );
    }
    if (next === state) {
      console.log(
        `REPLAY diverged at action ${applied}: ${describe(action)} was rejected (the engine has changed).`,
      );
      break;
    }
    state = next;
    applied += 1;
  }
  keepWhy(false);
  const out: string[] = [
    ...asked,
    `${applied} of ${replay.actions.length} actions replayed`,
    '',
    board(state),
  ];
  let start = state.log.length - 1;
  while (start > 0 && !/'s turn\.$/.test(state.log[start])) start -= 1;
  const lastTurn = state.log.slice(start);
  out.push('', 'log so far this turn:', ...lastTurn.map((line) => `  ${line}`));
  if (env.REPLAY_PLAY !== '0' && state.phase !== 'game-over') {
    const who = state.turn;
    out.push('', `the current bot playing ${who}'s turn:`);
    const until = state.turnNumber + Number(env.REPLAY_TURNS ?? 1);
    for (
      let step = 0;
      step < 400 && state.turnNumber < until && state.phase !== 'game-over';
      step += 1
    ) {
      if (
        step > 0 &&
        state.phase === 'main' &&
        out[out.length - 1]?.startsWith('  ' + state.turn) === false &&
        /Promote|Attack|ResolveConfirm/.test(out[out.length - 1] ?? '') === false
      ) {
        /* noop */
      }
      const acting = actingPlayer(state);
      // (As in the game it was exported from, but with no time limit.)
      const action = asLiveGame(Infinity, () => chooseAction(state, acting));
      const next = applyAction(state, action);
      if (next.turnNumber !== state.turnNumber)
        out.push(`  --- turn ${next.turnNumber} ---`, board(next));
      out.push(
        `  ${acting}: ${describe(action)}${next === state ? '  (rejected)' : ''}${env.HANDS ? '   hand=[' + next.players[acting].hand.map(name).join(', ') + ']' : ''}`,
      );
      if (next === state) break;
      state = next;
    }
    out.push('', board(state));
  }
  console.log(
    out
      .join('\n')
      .split('\n')
      .map((line) => `REPLAY ${line}`)
      .join('\n'),
  );
});
