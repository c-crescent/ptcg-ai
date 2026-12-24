import { applyAction, canAttachEnergy, canPlayTrainer, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { idleEnergy } from '../idleEnergy';
import { purposesOf } from '../situation';
import { threatNextTurn } from '../threat';
import { actionText, inPlayOf, type StartOptions } from './gameReplay';
import { crowdedOut, moverKnockOut, thrownAway } from './missedAttack';
import { createInitialState } from '../../engine/actions';

/**
 * Misplay counters: plays a recorded game back and flags moves that are likely mistakes, with no win-rate noise. Each
 * kind has a weight (how sure a flag is to be a real misplay, and how much it costs): the digest
 * (scripts/tune-digest.mjs) counts them per 100 games and lists the heaviest turns of the lost games to read.
 *
 * A flag is a lead, not a verdict: an unattached Energy can be a plan holding it back. Add a kind here when a misplay
 * found by reading games can be told from the moves alone, so the next deck gets checked for it too.
 */
export const KINDS = {
  missedWin: { weight: 10, about: 'another attack this turn won the game' },
  missedKO: { weight: 5, about: 'another attack (or attacking at all) took more Prizes this turn' },
  deckOut: { weight: 5, about: 'lost by drawing from an empty deck' },
  benchOut: { weight: 3, about: 'lost with no Pokemon left to promote' },
  overkill: { weight: 3, about: 'damage put on a Pokemon already at 0 HP' },
  idleRetreat: {
    weight: 2,
    about:
      "paid Energy to retreat, ended the turn without attacking, and the opponent's next turn couldn't have Knocked Out the Pokemon that left",
  },
  gustNoPrize: { weight: 2, about: "played a gust (Boss's Orders...) and took no Prize that turn" },
  searchedThenDiscarded: { weight: 2, about: 'discarded a card it searched for the same turn' },
  missedMover: {
    weight: 3,
    about:
      "an Ability that moves damage counters (Adrena-Brain) could Knock Out a Pokemon, ready or one Energy from the hand away, and it didn't",
  },
  thrownAway: {
    weight: 3,
    about: 'no attack this turn, and a card paid as a cost would have brought the Pokemon for one',
  },
  crowdedOut: {
    weight: 3,
    about:
      'no attack this turn: something benched this turn took the space of a Pokemon in hand that would have given one',
  },
  upThenRetreated: {
    weight: 2,
    about: 'brought a Pokemon up with a card or an Ability, then retreated it the same turn',
  },
  passWithAttack: { weight: 1, about: 'ended the turn with an attack available' },
  idleEnergy: {
    weight: 1,
    about: 'attached a Basic Energy that did nothing for the Pokemon it went on',
  },
  noAttachment: { weight: 1, about: 'ended the turn with no Energy attached while one could be' },
  supporterLeft: {
    weight: 1,
    about: 'ended the turn with no Supporter played while a draw Supporter could be',
  },
} as const;

export type MisplayKind = keyof typeof KINDS;

export interface Flag {
  kind: MisplayKind;
  /** The move the flag is about (for a turn's end: its last move). */
  move: number;
  /** The first move of that turn. */
  turnStart: number;
  turn: number;
  player: PlayerId;
  detail: string;
}

const prizesTaken = (state: GameState, p: PlayerId) => 6 - state.players[p].prizes.length;
const opponentOf = (p: PlayerId): PlayerId => (p === 'player' ? 'bot' : 'player');

/** Plays `first` and then the bot for both sides until the opponent's turn starts: the Prizes it took, and the winner. */
function playOut(
  state: GameState,
  me: PlayerId,
  first: Action,
): { prizes: number; won: boolean } | null {
  let s = applyAction(state, first);
  if (s === state) return null;
  for (let i = 0; i < 80 && s.phase !== 'game-over'; i += 1) {
    if (s.turn !== me && s.phase === 'main' && !s.pendingChoice && !s.pendingSearch) break;
    const next = applyAction(s, greedyAction(s, actingPlayer(s)));
    if (next === s) break;
    s = next;
  }
  return { prizes: prizesTaken(s, me) - prizesTaken(state, me), won: s.winner === me };
}

/** The attacks the Active could make now, played out: the most Prizes, and whether one wins. */
function attackOptions(state: GameState, me: PlayerId) {
  const active = state.players[me].active;
  const out: { name: string; prizes: number; won: boolean }[] = [];
  active?.card.attacks?.forEach((attack, attackIndex) => {
    const result = playOut(state, me, { type: 'Attack', player: me, attackIndex });
    if (result) out.push({ name: attack.name, ...result });
  });
  return out;
}

function energyCouldGo(state: GameState, me: PlayerId): string | null {
  const side = state.players[me];
  const targets: ('active' | number)[] = ['active', ...side.bench.map((_, i) => i)];
  for (const id of side.hand) {
    if (CARD_DB[id].supertype !== 'Energy') continue;
    if (targets.some((t) => canAttachEnergy(state, me, id, t))) return CARD_DB[id].name;
  }
  return null;
}

const countNames = (ids: string[]) => {
  const out = new Map<string, number>();
  for (const id of ids) out.set(CARD_DB[id].name, (out.get(CARD_DB[id].name) ?? 0) + 1);
  return out;
};

/** The cards (by name) that left `p`'s hand for the discard pile between two states. */
function handToDiscard(before: GameState, after: GameState, p: PlayerId): string[] {
  const handWas = countNames(before.players[p].hand);
  const handNow = countNames(after.players[p].hand);
  const pileWas = countNames(before.players[p].discard);
  const pileNow = countNames(after.players[p].discard);
  const out: string[] = [];
  for (const [card, n] of handWas) {
    const left = n - (handNow.get(card) ?? 0);
    const added = (pileNow.get(card) ?? 0) - (pileWas.get(card) ?? 0);
    for (let i = 0; i < Math.min(left, added); i += 1) out.push(card);
  }
  return out;
}

/**
 * The misplays of a whole game. `who` limits the scan to one side (both when left out). Plays the bot to judge
 * alternatives, so run it on the build that played the game: another build may play them differently.
 */
export function scanGame(
  seed: number,
  options: StartOptions,
  moves: Action[],
  who?: PlayerId,
): { flags: Flag[]; final: GameState } {
  const flags: Flag[] = [];
  let state = createInitialState(seed, options);
  let turnStart = 0;
  let turnKey = '';
  let searched: string[] = [];
  // A retreat this turn that cost Energy: its move, and the Pokemon that went to the Bench.
  let paidRetreat: { move: number; id: string } | null = null;
  // Such a retreat with no attack after it, judged at the end of the opponent's next turn: a pivot that shelters a
  // Pokemon (Kadabra behind a Dunsparce, to evolve next turn) is not flagged, so it is flagged only when the
  // Pokemon that left the Active Spot was in no danger, both by the threat model at the end of the turn and by the
  // attack the opponent actually made next (Solar Transfer can power an Ogerpon the threat model counts as short).
  let idle: (Omit<Flag, 'kind' | 'detail'> & { id: string; name: string; danger: boolean }) | null =
    null;
  const settleIdle = () => {
    if (idle && !idle.danger) {
      const { move, turnStart: start, turn, player, name } = idle;
      flags.push({
        kind: 'idleRetreat',
        move,
        turnStart: start,
        turn,
        player,
        detail: `${name} was in no danger`,
      });
    }
    idle = null;
  };
  // The cards paid as a cost this turn, the Pokemon benched, and the one an effect brought up.
  let paid: string[] = [];
  let benchedNow: string[] = [];
  let broughtUp: string | null = null;
  // The Knock Out by moved counters seen this turn: the first move it was there at.
  let energised: string | null = null; // the Pokemon the turn's Energy went on
  let mover: {
    move: number;
    turn: number;
    id: string;
    player: PlayerId;
    turnStart: number;
    energy: boolean;
    prizes: number;
    detail: string;
  } | null = null;
  // A gust played this turn: flagged when the turn passes with no Prize taken.
  let gust: { at: Omit<Flag, 'kind' | 'detail'>; card: string; prizes: number } | null = null;
  const settleGust = () => {
    if (gust && prizesTaken(state, gust.at.player) === gust.prizes)
      flags.push({ kind: 'gustNoPrize', detail: gust.card, ...gust.at });
    gust = null;
  };
  // (Judged once the turn has passed: an attack that asks something, like Night Joker, takes its Prize after.)
  let attacker: string | null = null;
  const settleMover = () => {
    if (mover) {
      const { energy, prizes, id, player, ...at } = mover;
      const still = inPlayOf(state, opponentOf(player)).find((x) => x.instanceId === id);
      // (With the turn's Energy on the Pokemon that then took a Prize, there was no Prize to gain by it.)
      const traded = energy && prizesTaken(state, player) > prizes && energised === attacker;
      if (still && !traded && state.phase !== 'game-over')
        flags.push({ kind: 'missedMover', player, ...at });
    }
    mover = null;
  };
  const watch = (p: PlayerId) => !who || who === p;
  const flag = (kind: MisplayKind, move: number, player: PlayerId, detail: string) =>
    flags.push({ kind, move, turnStart, turn: state.turnNumber, player, detail });

  for (let m = 0; m < moves.length; m += 1) {
    const action = moves[m];
    const key = `${state.turn}:${state.turnNumber}`;
    if (state.phase === 'main' && key !== turnKey) {
      turnKey = key;
      turnStart = m;
      searched = [];
      paidRetreat = null;
      paid = [];
      benchedNow = [];
      broughtUp = null;
      settleMover();
      energised = null;
      attacker = null;
      settleGust();
      if (idle && state.turn === idle.player) settleIdle();
    }
    const p = action.player;
    const mine = state.phase === 'main' && p === state.turn && watch(p);
    const ending =
      mine &&
      (action.type === 'EndTurn' || action.type === 'Attack') &&
      !state.pendingChoice &&
      !state.pendingSearch &&
      !state.pendingAttach &&
      !state.pendingConfirm;

    // (Asked where the Energy of the turn goes, and at the end of it.)
    if (mine && !mover && (ending || action.type === 'AttachEnergy')) {
      const seen = moverKnockOut(state, p);
      if (seen)
        mover = {
          move: m,
          turn: state.turnNumber,
          player: p,
          turnStart,
          energy: seen.energy,
          prizes: prizesTaken(state, p),
          id: seen.falls.instanceId,
          detail: `${seen.mover.card.name}${seen.energy ? ' with one Energy' : ''} Knocks Out ${seen.falls.card.name}`,
        };
    }
    if (ending) {
      attacker = action.type === 'Attack' ? (state.players[p].active?.instanceId ?? null) : null;
      if (action.type === 'EndTurn' && state.turnNumber > 1) {
        const lost = thrownAway(state, p, paid);
        if (lost) flag('thrownAway', m, p, `${lost.card}, which brings ${lost.brings}`);
        const crowd = crowdedOut(state, p, benchedNow);
        if (crowd)
          flag(
            'crowdedOut',
            m,
            p,
            `${crowd.took.join(', ')} benched, ${crowd.from.join(', ')} held`,
          );
      }
      const attacks = attackOptions(state, p);
      const played = playOut(state, p, action);
      const best = attacks.reduce<(typeof attacks)[number] | null>(
        (a, b) => (!a || b.prizes > a.prizes || (b.won && !a.won) ? b : a),
        null,
      );
      const what = actionText(state, action);
      if (played && best) {
        if (best.won && !played.won) flag('missedWin', m, p, `${best.name} wins; played ${what}`);
        else if (best.prizes > played.prizes)
          flag(
            'missedKO',
            m,
            p,
            `${best.name} takes ${best.prizes}; played ${what} (${played.prizes})`,
          );
      }
      if (action.type === 'EndTurn' && attacks.length && !(best && best.prizes > 0))
        flag('passWithAttack', m, p, `could use ${attacks.map((a) => a.name).join(', ')}`);
      const left: PokemonInPlay | null | undefined =
        paidRetreat && state.players[p].bench.find((x) => x.instanceId === paidRetreat!.id);
      if (action.type === 'EndTurn' && paidRetreat && left)
        idle = {
          move: paidRetreat.move,
          turnStart,
          turn: state.turnNumber,
          player: p,
          id: left.instanceId,
          name: left.card.name,
          danger: threatNextTurn(state, p, left) >= remainingHp(left, state),
        };
      if (!state.turnFlags.energyAttached) {
        const energy = energyCouldGo(state, p);
        if (energy) flag('noAttachment', m, p, `${energy} in hand`);
      }
      if (!state.turnFlags.supporterPlayed && state.players[p].deck.length > 5) {
        const supporter = state.players[p].hand.find(
          (id) =>
            CARD_DB[id].subtypes?.includes('Supporter') &&
            purposesOf(id).some((x) => x === 'draw' || x === 'shuffleDraw') &&
            canPlayTrainer(state, p, id),
        );
        if (supporter) flag('supporterLeft', m, p, `${CARD_DB[supporter].name} in hand`);
      }
    }

    if (
      mine &&
      action.type === 'AttachEnergy' &&
      idleEnergy(state, p, action.target, action.cardId)
    )
      flag('idleEnergy', m, p, actionText(state, action));
    if (mine && action.type === 'UseTrainer' && purposesOf(action.cardId).includes('gust'))
      gust ??= {
        at: { player: p, move: m, turnStart, turn: state.turnNumber },
        card: CARD_DB[action.cardId].name,
        prizes: prizesTaken(state, p),
      };
    if (mine && action.type === 'ResolveSearch' && state.pendingSearch?.destination === 'hand')
      for (const i of action.picks) searched.push(CARD_DB[state.players[p].deck[i]]?.name ?? '?');

    if (idle && action.type === 'Attack' && p === opponentOf(idle.player) && p === state.turn) {
      const mineNow = state.players[idle.player];
      const left = [mineNow.active, ...mineNow.bench].find((x) => x?.instanceId === idle!.id);
      const source =
        action.benchSource === undefined
          ? state.players[p].active
          : state.players[p].bench[action.benchSource];
      const attack = source?.card.attacks?.[action.attackIndex];
      if (left && source && attack) {
        const board = {
          ...state,
          players: { ...state.players, [idle.player]: { ...mineNow, active: left } },
        };
        if (
          estimateAttackDamage(board, p, { attack, source }, 'active') >= remainingHp(left, state)
        )
          idle.danger = true;
      }
    }

    if (mine && action.type === 'AttachEnergy') {
      const side = state.players[p];
      const onto = action.target === 'active' ? side.active : side.bench[action.target];
      energised = onto?.instanceId ?? null;
    }
    const before = state;
    const next = applyAction(state, action);
    if (next === state)
      throw new Error(
        `move ${m} (${actionText(state, action)}) is rejected: the engine has changed`,
      );
    state = next;

    if (mine && action.type === 'PlayBasicToBench')
      for (const now of state.players[p].bench)
        if (!before.players[p].bench.some((x) => x.instanceId === now.instanceId))
          benchedNow.push(now.instanceId);
    if (mine) {
      const was = before.players[p].active?.instanceId;
      const now = state.players[p].active;
      if (action.type === 'Retreat') {
        if (broughtUp && broughtUp === was)
          flag('upThenRetreated', m, p, before.players[p].active!.card.name);
        broughtUp = null;
      } else if (now && was && now.instanceId !== was) broughtUp = now.instanceId;
    }
    if (mine && action.type === 'Retreat') {
      const was = before.players[p].active?.energyCards.length ?? 0;
      const moved: PokemonInPlay | undefined = state.players[p].bench.find(
        (x) => x.instanceId === before.players[p].active?.instanceId,
      );
      if (moved && moved.energyCards.length < was) paidRetreat = { move: m, id: moved.instanceId };
    }
    if (mine && action.type === 'ResolveChoice') {
      for (const card of handToDiscard(before, state, p)) {
        paid.push(card);
        const at = searched.indexOf(card);
        if (at < 0) continue;
        searched.splice(at, 1);
        flag('searchedThenDiscarded', m, p, card);
      }
    }
    if (before.phase === 'main' && watch(before.turn)) {
      const foe = opponentOf(before.turn);
      for (const was of inPlayOf(before, foe)) {
        if (remainingHp(was, before) > 0) continue;
        const now = inPlayOf(state, foe).find((x) => x.instanceId === was.instanceId);
        if (now && now.damageCounters > was.damageCounters)
          flag(
            'overkill',
            m,
            before.turn,
            `${(now.damageCounters - was.damageCounters) * 10} more on ${was.card.name}`,
          );
      }
    }
  }
  settleGust();
  if (state.phase !== 'game-over') settleIdle();

  if (state.phase === 'game-over' && state.winner) {
    const loser = opponentOf(state.winner);
    if (watch(loser) && prizesTaken(state, state.winner) < 6) {
      const last = moves.length - 1;
      const kind: MisplayKind =
        state.players[loser].deck.length === 0 && state.players[loser].active
          ? 'deckOut'
          : 'benchOut';
      flags.push({
        kind,
        move: last,
        turnStart,
        turn: state.turnNumber,
        player: loser,
        detail: '',
      });
    }
  }
  return { flags, final: state };
}
