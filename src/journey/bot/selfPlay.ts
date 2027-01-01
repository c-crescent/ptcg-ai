import { expand } from '../../ai/pilot/expand';
import { CARD_DB } from '../../cards/data';
import { actingPlayer } from '../../engine/acting';
import { applyAction, createInitialState, type Action } from '../../engine/actions';
import { other } from '../../engine/helpers';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { BATTLE_DECKS } from '../battleDecks';
import { RIVALS } from '../rivals';
import { journeyAction, setupAction } from './bot';
import { JOURNEY_PLANS } from './plans';
import { type Effort, QUICK } from './think';
import { measure, type Trial, tryNumbers } from './value';

/** Test games between the decks that have a game plan, for `scripts/journey-games.mjs` and the tests. */

export const PLANNED: readonly { id: string; name: string; cards: string[] }[] = [
  ...BATTLE_DECKS,
  ...RIVALS,
].filter((deck) => JOURNEY_PLANS.some((plan) => plan.deck === deck.id));

/** (Owner rule: no test games with a deck that has no game plan.) */
export function plannedDeck(id: string) {
  const deck = PLANNED.find((one) => one.id === id);
  if (!deck) throw new Error(`no game plan for ${id} (src/journey/bot/plans.ts)`);
  return deck;
}

export interface Played {
  a: string;
  b: string;
  seed: number;
  /** The deck that won, or null for a tie. */
  won: string | null;
  first: string;
  turns: number;
  /** Prizes each took. */
  prizes: Record<string, number>;
  how: string;
  /** Moves the game did not take, and decisions that had to be made without thinking: both should be 0. */
  rejected: number;
  /** Moves a player watching would ask about (`sillyMove`), by kind. */
  silly: string[];
  slowest: number;
  ms: number;
  /** The position at the start of each turn, in numbers, as each side sees it (value.ts). */
  lessons: { who: string; parts: number[]; fixed: number }[];
  /** The deck that played with other numbers. */
  tried?: string;
  text: string[];
}

const show = (p: PokemonInPlay | null): string =>
  p
    ? `${p.card.name} ${(p.card.hp ?? 0) - p.damageCounters * 10}/${p.card.hp}` +
      (p.energyCards.length ? ` E${p.energyCards.length}` : '') +
      (p.tools.length ? ` +${p.tools.map((id) => CARD_DB[id].name)}` : '') +
      (p.status.length ? ` ${p.status}` : '')
    : '-';

export function describe(state: GameState, action: Action): string {
  const side = state.players[action.player];
  const at = (slot: 'active' | number) =>
    slot === 'active'
      ? `${side.active?.card.name} (Active)`
      : `${side.bench[slot]?.card.name} (Bench)`;
  const card = 'cardId' in action && action.cardId ? ` ${CARD_DB[action.cardId]?.name}` : '';
  const onto = 'target' in action ? ` -> ${at(action.target)}` : '';
  switch (action.type) {
    case 'Attack':
      return `ATTACK ${side.active?.card.attacks?.[action.attackIndex]?.name}`;
    case 'UseAbility':
      return `Ability of ${at(action.target)}`;
    case 'Retreat':
    case 'Promote':
      return `${action.type} -> ${side.bench[action.benchIndex]?.card.name}`;
    case 'ResolveSearch': {
      const deck = state.players[state.pendingSearch!.deckOwner ?? action.player].deck;
      return `  takes ${action.picks.map((i) => CARD_DB[deck[i]]?.name).join(', ') || 'nothing'}`;
    }
    case 'ResolveChoice':
      return `  chooses ${
        action.picks
          .map((i) => {
            const o = state.pendingChoice!.options[i];
            if (o.kind === 'pokemon') {
              const owner = state.players[o.owner];
              return (o.slot === 'active' ? owner.active : owner.bench[o.slot])?.card.name;
            }
            return 'cardId' in o ? CARD_DB[o.cardId]?.name : 'label' in o ? String(o.label) : '?';
          })
          .join(', ') || 'nothing'
      }`;
    case 'ResolveAttach':
      return `  attaches ${CARD_DB[state.pendingAttach!.cards[action.card]]?.name}${onto}`;
    default:
      return `${action.type}${card}${onto}`;
  }
}

/** A move that looks silly at a glance: a check on the bot, not a rule it plays by. */
function sillyMove(state: GameState, me: PlayerId, action: Action): string | null {
  if (action.type === 'ResolveSearch' && action.picks.length === 0 && state.turn === me) {
    const search = state.pendingSearch!;
    const deck = state.players[search.deckOwner ?? me].deck;
    return deck.some(
      (_, i) => applyAction(state, { type: 'ResolveSearch', player: me, picks: [i] }) !== state,
    )
      ? 'search for nothing'
      : null;
  }
  if (action.type !== 'EndTurn') return null;
  const moves = expand(state, me);
  const foe = state.players[other(me)].active;
  const hits = moves.some(({ action: one, next }) => {
    if (one.type !== 'Attack') return false;
    const attack = state.players[me].active!.card.attacks![one.attackIndex];
    if (attack.damage === 0 || /this Pok.mon can't|discard/i.test(attack.text ?? '')) return false;
    const now = next.players[other(me)].active;
    return !now || now.instanceId !== foe?.instanceId || now.damageCounters > foe.damageCounters;
  });
  if (hits) return 'free attack not made';
  return moves.some(({ action: one }) => one.type === 'AttachEnergy')
    ? 'Energy kept in hand'
    : null;
}

/** One game. Seat and first turn alternate with the seed. */
export function playGame(
  a: string,
  b: string,
  seed: number,
  efforts: { a?: Effort; b?: Effort } = {},
  /** Other numbers (value.ts, or `QUICK`) for one of the two. */
  trial?: { side: 'a' | 'b'; numbers: Trial },
): Played {
  const decks = [plannedDeck(a), plannedDeck(b)];
  const seat: PlayerId = seed % 2 === 0 ? 'player' : 'bot';
  const ids = { [seat]: a, [other(seat)]: b } as Record<PlayerId, string>;
  const effortOf = { [seat]: efforts.a ?? QUICK, [other(seat)]: efforts.b ?? QUICK } as Record<
    PlayerId,
    Effort
  >;
  let state = createInitialState(seed, {
    playerDeck: decks[seat === 'player' ? 0 : 1].cards,
    botDeck: decks[seat === 'player' ? 1 : 0].cards,
    deckNames: ids,
  });
  const tries = trial && (trial.side === 'a' ? seat : other(seat));
  const began = performance.now();
  const text: string[] = [];
  let rejected = 0;
  let slowest = 0;
  const first = (seed >> 1) % 2 === 0 ? seat : other(seat);
  state = applyAction(state, { type: 'ChooseFirst', player: state.setup!.coinWinner, first });
  for (const who of ['player', 'bot'] as const)
    for (let i = 0; i < 60; i += 1) {
      const action = setupAction(state, who);
      if (!action) break;
      const next = applyAction(state, action);
      if (next === state) {
        rejected += 1;
        break;
      }
      state = next;
    }
  let turn = 0;
  const lessons: Played['lessons'] = [];
  const silly: string[] = [];
  for (let step = 0; state.phase !== 'game-over' && step < 1500; step += 1) {
    const who = actingPlayer(state);
    if (state.turnNumber !== turn && state.phase === 'main') {
      turn = state.turnNumber;
      for (const side of ['player', 'bot'] as const)
        lessons.push({ who: ids[side], ...measure(state, side, state.turn) });
      const me = state.players[state.turn];
      const them = state.players[other(state.turn)];
      text.push(
        '',
        `== Turn ${turn}: ${ids[state.turn]} (Prizes left ${me.prizes.length} v ${them.prizes.length}, deck ${me.deck.length})`,
        `   mine: ${show(me.active)} | ${me.bench.map(show).join('; ')}`,
        `   theirs: ${show(them.active)} | ${them.bench.map(show).join('; ')}`,
        `   hand: ${me.hand.map((id) => CARD_DB[id].name).join(', ')}`,
      );
    }
    const before = performance.now();
    tryNumbers(who === tries ? trial!.numbers : undefined);
    let weighed = '';
    const effort = who === tries ? { ...effortOf[who], ...trial!.numbers } : effortOf[who];
    const action = journeyAction(state, who, effort, Infinity, (considered) => {
      if (considered.length > 1)
        weighed = `   {${considered
          .filter((one, i) => i < 4 || one.action.type === 'Attack')
          .map((one) => `${describe(state, one.action).trim()} ${one.value.toFixed(3)}`)
          .join(' / ')}}`;
    });
    slowest = Math.max(slowest, performance.now() - before);
    const next = applyAction(state, action);
    const odd = sillyMove(state, who, action);
    if (odd && !(tries && who !== tries)) silly.push(odd);
    text.push(
      `${odd ? `[?? ${odd}] ` : ''}${who === state.turn ? '' : `(${ids[who]}) `}${describe(state, action)}${weighed}`,
    );
    if (next === state) {
      rejected += 1;
      break;
    }
    state = next;
  }
  tryNumbers();
  const winner = state.winner && ids[state.winner];
  const left = (id: string) => 6 - state.players[id === a ? seat : other(seat)].prizes.length;
  const loser = state.winner && state.players[other(state.winner)];
  return {
    a,
    b,
    seed,
    won: winner,
    first: ids[first],
    turns: state.turnNumber,
    prizes: { [a]: left(a), [b === a ? `${b}*` : b]: 6 - state.players[other(seat)].prizes.length },
    how: !loser
      ? state.phase === 'game-over'
        ? 'tie'
        : 'unfinished'
      : state.players[state.winner!].prizes.length === 0
        ? 'prizes'
        : loser.active === null
          ? 'no Pokemon left'
          : 'deck out',
    rejected,
    silly,
    slowest,
    ms: performance.now() - began,
    lessons,
    tried: tries && ids[tries],
    text: [...text, ...state.log.slice(-3)],
  };
}
