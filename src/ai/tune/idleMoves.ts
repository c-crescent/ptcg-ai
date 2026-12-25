import { CARD_DB } from '../../cards/data';
import { abilitiesActive, attackCostOf, energyOn } from '../../engine/passives';
import { searchChoices } from '../../engine/search';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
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
