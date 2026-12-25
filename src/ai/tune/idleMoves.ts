import { CARD_DB } from '../../cards/data';
import { canPlayBasicToBench, other, type Action } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { abilitiesActive, attackCostOf, energyOn } from '../../engine/passives';
import { searchChoices } from '../../engine/search';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { snipeFalls } from '../matchup';
import { attackOutcome } from '../outcome';
import { shortfall } from '../plan';
import { usableAttacks } from '../situation';
import { inPlayOf } from './gameReplay';

/** Checks of `misplays.ts` from the misplay review of Mega Rayquaza (2026-12-25). */

/** The most damage the Active can do now. */
export const hardest = (state: GameState, me: PlayerId): number =>
  Math.max(0, ...usableAttacks(state, me).map((entry) => attackOutcome(state, me, entry).damage));

/** Energy short of its cheapest attack that does damage. */
const short = (state: GameState, pokemon: PokemonInPlay): number =>
  Math.min(
    ...(pokemon.card.attacks ?? [])
      .filter((a, _, all) => (a.damage ?? 0) > 0 || all.every((other) => !other.damage))
      .map((a) => shortfall(energyOn(state, pokemon), attackCostOf(state, pokemon, a))),
  );

/** The Energy moved to a Pokemon that still can't attack, from one of the same card that was as near its attack. */
export function twinEnergy(before: GameState, after: GameState, me: PlayerId): string | null {
  const was = inPlayOf(before, me);
  const change = (p: PokemonInPlay) =>
    p.energyCards.length - (was.find((x) => x.instanceId === p.instanceId)?.energyCards.length ?? 0);
  const now = inPlayOf(after, me);
  const to = now.find((p) => change(p) > 0);
  const from = now.find((p) => change(p) < 0);
  const source = from && was.find((x) => x.instanceId === from.instanceId);
  if (!to || !source || to.card.name !== source.card.name) return null;
  return short(after, to) > 0 && short(after, to) >= short(before, source) ? to.card.name : null;
}

/** A Supporter this attack's search takes with a copy held or taken, when some other card was there to take. */
export function twinSupporter(state: GameState, me: PlayerId, picks: number[]): string | null {
  const search = state.pendingSearch;
  if (search?.destination !== 'hand') return null;
  const { deck, hand } = state.players[me];
  const held = hand.map((id) => CARD_DB[id].name);
  const found = picks.map((i) => CARD_DB[deck[i]]);
  const twin = found.find(
    (card, i) =>
      card.subtypes?.includes('Supporter') &&
      (held.includes(card.name) || found.slice(0, i).some((other) => other.name === card.name)),
  );
  const names = found.map((card) => card.name);
  return twin &&
    searchChoices(state, search).some(
      (c) => c.valid && ![...held, ...names].includes(CARD_DB[c.cardId].name),
    )
    ? twin.name
    : null;
}

/** Meowth ex benched while its Ability is off, beside another Benched Pokemon. */
export const mutedAbility = (state: GameState, me: PlayerId, cardId: string): boolean =>
  CARD_DB[cardId].name === 'Meowth ex' &&
  state.players[me].bench.length > 0 &&
  !abilitiesActive(state, { card: CARD_DB[cardId] } as PokemonInPlay);

/**
 * The attack Knocks Out their Active and can't be used next turn, where another of the attacker's own took the same Prizes
 * (Mega Lucario review, 2026-12-25).
 */
export function lockedForNothing(
  state: GameState,
  me: PlayerId,
  action: Action & { type: 'Attack' },
): string | null {
  const target = state.players[other(me)].active;
  const own = usableAttacks(state, me).filter((entry) => entry.benchSource === undefined);
  const made = action.benchSource === undefined && own.find((entry) => entry.index === action.attackIndex);
  const locks = (text = '') => /During your next turn, this Pok.mon can't (?:use|attack)/i.test(text);
  if (!target || !made || !locks(made.attack.text)) return null;
  const falls = (entry: (typeof own)[number]) =>
    estimateAttackDamage(state, me, entry, 'active') >= remainingHp(target, state);
  const { prizes } = attackOutcome(state, me, made);
  const instead = own.find(
    (entry) => !locks(entry.attack.text) && falls(entry) && attackOutcome(state, me, entry).prizes >= prizes,
  );
  return prizes > 0 && falls(made) && instead ? `${made.attack.name}, not ${instead.attack.name}` : null;
}

/** Shaymin could go down, and a Benched Pokemon it covers falls to their next attack on the Bench. */
export const uncurtained = (state: GameState, me: PlayerId): boolean =>
  snipeFalls(state, me) &&
  state.players[me].hand.some(
    (id) =>
      CARD_DB[id].name === 'Shaymin' && !!CARD_DB[id].abilities?.length && canPlayBasicToBench(state, me, id),
  );
