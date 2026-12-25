import { CARD_DB, CARD_LIST } from '../../cards/data';
import { applyAction, other, type Action } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { hasTag, isBasicPokemon } from '../../engine/helpers';
import { abilityDamagePrevention } from '../../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { holds, matches } from '../conditions';
import { planFor } from '../plan';
import { DISCARD_COST, usableAttacks } from '../situation';

/** Checks of `misplays.ts` from the misplay review of Rocket's Honchkrow (2026-12-25). */

/** On its way to a Pokemon worth 2 Prizes or more. */
const growsBig = (name: string): boolean =>
  CARD_LIST.some((c) => c.evolvesFrom === name && ((c.prizeValue ?? 1) > 1 || growsBig(c.name)));

/**
 * The Pokemon a gust brings up and the one it left: no harder to Knock Out, worth as many Prizes, on its way to a big
 * Pokemon and with 2 Energy more. (Flagged only when the one brought up falls this turn.)
 */
export function lesserGust(
  state: GameState,
  me: PlayerId,
  picks: number[],
): { id: string; detail: string } | null {
  const choice = state.pendingChoice;
  if (choice?.handler !== 'bossOrders' || picks.length !== 1) return null;
  const { bench } = state.players[other(me)];
  const at = (index: number): PokemonInPlay | undefined => {
    const option = choice.options[index];
    return option?.kind === 'pokemon' && option.owner !== me && typeof option.slot === 'number'
      ? bench[option.slot]
      : undefined;
  };
  const up = at(picks[0]);
  if (!up || growsBig(up.card.name)) return null;
  // Behind a wall that Pokemon ex can't damage, the small attacker is the one to bring up (Crustle: Makuhita).
  const wall = state.players[me].active;
  const big = CARD_LIST.find((c) => hasTag(c, 'ex'));
  if (wall && big && abilityDamagePrevention(state, wall, { ...up, card: big })) return null;
  const left = choice.options
    .map((_, index) => at(index))
    .find(
      (p) =>
        !!p &&
        growsBig(p.card.name) &&
        (p.card.prizeValue ?? 1) === (up.card.prizeValue ?? 1) &&
        p.energyCards.length >= up.energyCards.length + 2 &&
        remainingHp(p, state) <= remainingHp(up, state) &&
        (p.card.weakness === up.card.weakness || up.card.weakness === undefined),
    );
  return left ? { id: up.instanceId, detail: `${up.card.name}, not ${left.card.name}` } : null;
}

const FETCHES = /Search your deck for|Draw (?:a card|\d+ cards|cards until)/i;

/** The Active's attack that would find or draw cards with the Energy this move puts on the Bench, when it can use none now. */
export function fetchMissed(
  state: GameState,
  me: PlayerId,
  action: Action & { type: 'AttachEnergy' },
): string | null {
  if (action.target === 'active' || state.turnNumber === 1 || usableAttacks(state, me).length > 0)
    return null;
  const charged = applyAction(state, { ...action, target: 'active' });
  if (charged === state) return null;
  return (
    usableAttacks(charged, me).find((e) => FETCHES.test(e.attack.text ?? ''))?.attack.name ?? null
  );
}

/** The hand holds no Supporter, and nothing else to go on with: 2 cards or fewer. */
export const nothingHeld = (state: GameState, me: PlayerId): boolean => {
  const { hand } = state.players[me];
  return hand.length <= 2 && !hand.some((id) => CARD_DB[id].subtypes?.includes('Supporter'));
};

/**
 * An ACE SPEC paid as a cost while the hand held another Item, Stadium or Tool that wasn't. Not one the plan holds on to
 * (Slowking's Powerglass). One played later in the turn counts: Rocket's Honchkrow kept a Roto-Stick over Miracle Headset.
 */
export function aceSpecPaid(before: GameState, me: PlayerId, paid: string[]): string | null {
  if (!((before.pendingChoice?.source ?? '') in DISCARD_COST)) return null;
  const ace = paid.find((name) => CARD_LIST.some((c) => c.name === name && hasTag(c, 'ACE SPEC')));
  if (!ace) return null;
  const kept = before.players[me].hand.map((id) => CARD_DB[id]);
  for (const name of paid)
    kept.splice(
      kept.findIndex((c) => c.name === name),
      1,
    );
  const plan = planFor(before, me);
  const held = (id: string) =>
    !!plan?.priorities?.keep?.some(
      (entry) => matches(plan, entry.card, id) && holds(before, me, plan, entry.when),
    );
  const { bench, benchLimit } = before.players[me];
  const other = kept.find(
    (c) =>
      (c.supertype === 'Trainer' && !c.subtypes?.includes('Supporter') && !held(c.id)) ||
      (isBasicPokemon(c) && bench.length >= benchLimit),
  );
  return other ? `${ace}, with ${other.name} in hand` : null;
}
