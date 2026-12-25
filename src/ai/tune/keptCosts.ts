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
 * A free Item that benches Pokemon (Buddy-Buddy Poffin) discarded as a cost, playable when the card was played (`start`),
 * with another card left in hand that could have paid (`after`) and 3 places free. (With fewer, the decks keep them for a
 * main attacker; a Poké Pad or Pokégear 3.0 is often the cheapest card. Those were 49 flags in 380 games, nearly all fine.)
 */
export function freeSearchPaid(
  start: GameState,
  after: GameState,
  me: PlayerId,
  discarded: string[],
): string | null {
  const { bench, benchLimit, hand } = after.players[me];
  if (hand.length === 0 || benchLimit - bench.length < 3) return null;
  const id = start.players[me].hand.find(
    (held) =>
      discarded.includes(CARD_DB[held].name) &&
      !(CARD_DB[held].name in DISCARD_COST) &&
      !!CARD_DB[held].subtypes?.includes('Item') &&
      purposesOf(held).includes('search') &&
      /onto your Bench/i.test(CARD_DB[held].text ?? '') &&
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

/**
 * The Wally's Compassion in hand that keeps an Active alive that Knocks Out theirs: it falls to the next attack of the
 * Pokemon they have left as it is, not once healed.
 */
export function healHeld(state: GameState, me: PlayerId): string | null {
  const { active, hand } = state.players[me];
  if (!active || active.damageCounters === 0) return null;
  const card = hand.find(
    (id) => CARD_DB[id].name === "Wally's Compassion" && canPlayTrainer(state, me, id),
  );
  if (!card) return null;
  const foe = other(me);
  const reply = (mine: PokemonInPlay): GameState => ({
    ...state,
    players: {
      ...state.players,
      [me]: { ...state.players[me], active: mine },
      [foe]: { ...state.players[foe], active: null },
    } as GameState['players'],
  });
  const healed = { ...active, damageCounters: 0 };
  return falls(reply(active), me, active) && !falls(reply(healed), me, healed) ? card : null;
}

/**
 * A card just taken from the deck that does nothing on this board: the Stadium already in play, or an Item that benches Pokemon
 * with no room for one. (Festival Lead review, 2026-12-25: Boom Boom Groove took a Buddy-Buddy Poffin with a full Bench.
 * Only a search for one card: Secret Box's Stadium costs nothing and pays for the next Ultra Ball.)
 */
export function uselessFind(before: GameState, me: PlayerId, picks: number[]): string | null {
  const { bench, benchLimit, deck } = before.players[me];
  const search = before.pendingSearch;
  // (Nor a look at the top of the deck: Recon Directive must take 1 of 2.)
  if (search && (search.max > 1 || search.scope.kind === 'top')) return null;
  for (const index of picks) {
    const card = CARD_DB[deck[index]];
    if (!card) continue;
    const stands = !!before.stadium && CARD_DB[before.stadium].name === card.name;
    if (card.subtypes?.includes('Stadium') && stands) return `${card.name}, already in play`;
    const benches = card.subtypes?.includes('Item') && /onto your Bench/i.test(card.text ?? '');
    if (benches && bench.length >= benchLimit) return `${card.name}, with a full Bench`;
  }
  return null;
}

// Checks found in the Crustle review (2026-12-25).

/**
 * Buddy-Buddy Poffin in hand and playable, with a Basic of 70 HP or less in the deck, while the only Pokemon in play falls to
 * their next attack.
 */
export function poffinLeft(state: GameState, me: PlayerId): string | null {
  const { active, bench, hand, deck } = state.players[me];
  if (!active || bench.length > 0 || state.turnNumber < 2 || !falls(state, me, active)) return null;
  // (Worth their last Prizes, it ends the game with or without a Bench.)
  if (prizesOf(active) >= state.players[other(me)].prizes.length) return null;
  const poffin = hand.find(
    (id) => CARD_DB[id].name === 'Buddy-Buddy Poffin' && canPlayTrainer(state, me, id),
  );
  const body = deck.find((id) => {
    const card = CARD_DB[id];
    return card.supertype === 'Pokemon' && !card.evolvesFrom && (card.hp ?? 999) <= 70;
  });
  return poffin && body ? `${active.card.name} alone, ${CARD_DB[body].name} in the deck` : null;
}

/** Their Active, just brought up, shuffles itself away whenever its owner likes. */
export function gustedLeaver(state: GameState, me: PlayerId): string | null {
  const up = state.players[other(me)].active;
  const ability = up?.card.abilities?.find((a) => ['Run Away Draw', 'Teleporter'].includes(a.name));
  return up && ability ? `${up.card.name} (${ability.name})` : null;
}

/** A retreat for 2 or more Energy with a Switch there to play instead. */
export const switchHeld = (before: GameState, me: PlayerId, paid: number): boolean =>
  paid >= 2 &&
  before.players[me].hand.some(
    (id) => CARD_DB[id].name === 'Switch' && canPlayTrainer(before, me, id),
  );
