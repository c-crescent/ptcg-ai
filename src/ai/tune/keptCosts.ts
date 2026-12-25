import { canPlayTrainer, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../../engine/damage';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { DISCARD_COST, purposesOf } from '../situation';
import { threatNextTurn } from '../threat';

// Checks found in the Mega Lopunny review (2026-12-25): what a play cost that the same turn could have kept. Each judges
// the board, not the bot's own rules. The counting is in misplays.ts.

const other = (me: PlayerId): PlayerId => (me === 'player' ? 'bot' : 'player');
const prizesOf = (pokemon: PokemonInPlay) => pokemon.card.prizeValue ?? 1;

/**
 * A free search Item (Buddy-Buddy Poffin, Poké Pad) discarded as a cost, playable when the card was played (`start`), with another card left in hand
 * that could have paid (`after`).
 */
export function freeSearchPaid(
  start: GameState,
  after: GameState,
  me: PlayerId,
  discarded: string[],
): string | null {
  if (after.players[me].hand.length === 0) return null;
  const id = start.players[me].hand.find(
    (held) =>
      discarded.includes(CARD_DB[held].name) &&
      !(CARD_DB[held].name in DISCARD_COST) &&
      !!CARD_DB[held].subtypes?.includes('Item') &&
      purposesOf(held).includes('search') &&
      // (Not one that only looks at the top cards, Pokégear 3.0: it may find nothing.)
      /search your deck/i.test(CARD_DB[held].text ?? '') &&
      canPlayTrainer(start, me, held),
  );
  return id ? CARD_DB[id].name : null;
}

/** A Basic benched into Risky Ruins' damage counters, with another Stadium in hand to play first. */
export function ruinedBench(before: GameState, after: GameState, me: PlayerId): string | null {
  if (!before.stadium || CARD_DB[before.stadium].name !== 'Risky Ruins') return null;
  const hurt = after.players[me].bench.find(
    (now) =>
      now.damageCounters > 0 &&
      ![before.players[me].active, ...before.players[me].bench].some(
        (was) => was?.instanceId === now.instanceId,
      ),
  );
  const stadium = before.players[me].hand.find(
    (id) => CARD_DB[id].subtypes?.includes('Stadium') && canPlayTrainer(before, me, id),
  );
  return hurt && stadium ? `${hurt.card.name}, with ${CARD_DB[stadium].name} in hand` : null;
}

/** The Active evolved into a Pokemon worth their last Prizes, which it was not before, and their next attack takes it. */
export function evolvedIntoLoss(
  before: GameState,
  after: GameState,
  me: PlayerId,
  action: Action,
): string | null {
  if (action.type !== 'Evolve' || action.target !== 'active') return null;
  const was = before.players[me].active;
  const now = after.players[me].active;
  const left = after.players[other(me)].prizes.length;
  return was && now && prizesOf(was) < left && prizesOf(now) >= left ? now.card.name : null;
}

/** Their next attack Knocks Out this Pokemon. */
export const falls = (state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean =>
  threatNextTurn(state, me, pokemon) >= remainingHp(pokemon, state);

/** The Wally's Compassion in hand that keeps the Active alive: it falls to their next attack as it is, not once healed. */
export function healHeld(state: GameState, me: PlayerId): string | null {
  const { active, hand } = state.players[me];
  if (!active || active.damageCounters === 0) return null;
  const card = hand.find(
    (id) => CARD_DB[id].name === "Wally's Compassion" && canPlayTrainer(state, me, id),
  );
  if (!card || !falls(state, me, active)) return null;
  const healed = { ...active, damageCounters: 0 };
  const board = {
    ...state,
    players: { ...state.players, [me]: { ...state.players[me], active: healed } },
  };
  return falls(board, me, healed) ? null : card;
}
