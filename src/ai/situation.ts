import { CARD_DB } from '../cards/data';
import { applyAction, attackUnavailableReason, canAttack, other } from '../engine/actions';
import { holds, matches } from './conditions';
import { savedByHealing } from './threat';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import { borrowedAttacks, declaredAttack, retreatCostOf } from '../engine/passives';
import type { Attack, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { attackOutcome } from './outcome';
import {
  attackerEnergy,
  boardSlots,
  hasEnergyToAttack,
  attackerRank,
  planFor,
  rulesFor,
} from './plan';
import { targetEase } from './prizeMap';
import { keyAttacker, keyAttackThisTurn } from './keyAttack';
import { GENERAL_STRATEGY } from './strategy/general';
import type { Purpose } from './strategy/types';

/**
 * What the situation calls for, with or without a deck plan: whether setting up is still the job, whether a
 * gust takes the Prizes, and from that which Trainer to play or search for.
 */

export const purposesOf = (cardId: string): Purpose[] =>
  GENERAL_STRATEGY.purposes[CARD_DB[cardId].name] ?? [];

const isSupporter = (cardId: string) => CARD_DB[cardId].subtypes?.includes('Supporter') ?? false;

/** A hand this small is worth refilling. */
const SMALL_HAND = 4;

/**
 * Still setting up. With a plan: the ideal board has a gap or no attacker has its Energy; without: fewer
 * than 3 Pokemon in play, or none that can attack.
 */
export function settingUp(state: GameState, me: PlayerId): boolean {
  const { active, bench } = state.players[me];
  const inPlay = [active, ...bench].filter((p): p is PokemonInPlay => p !== null);
  const plan = planFor(state, me);
  if (!plan) return inPlay.length < 3 || !inPlay.some((p) => hasEnergyToAttack(state, p));
  const attacking = inPlay.some(
    (p) => attackerRank(plan, p.card.name) !== null && hasEnergyToAttack(state, p),
  );
  return !attacking || boardSlots(plan, state, me).some((slot) => slot.occupant !== slot.card);
}

/** The attacks the Active can use now, its own and borrowed ones. */
export function usableAttacks(state: GameState, me: PlayerId) {
  const active = state.players[me].active;
  if (!active) return [];
  const own = (active.card.attacks ?? []).flatMap((_, index) => {
    const found = declaredAttack(state, active, index);
    return found ? [found] : [];
  });
  const plan = planFor(state, me);
  // (The deck's `only` and `never` rules for an attack: Genesect ex's Protect Charge only against a deck that
  // can attack twice.)
  const allowed = (entry: { source: PokemonInPlay; attack: Attack }) =>
    (plan?.attacks ?? []).every(
      (rule) =>
        rule.pokemon !== entry.source.card.name ||
        rule.attack !== entry.attack.name ||
        rule.use === 'prefer' ||
        holds(state, me, plan!, rule.when) === (rule.use === 'only'),
    );
  return [...own, ...borrowedAttacks(state, active)].filter(
    (entry) =>
      attackUnavailableReason(state, me, entry.index, entry.benchSource) === null && allowed(entry),
  );
}

/**
 * Whether an attack Knocks this opposing Pokemon Out as the Active (a Benched one: once gusted up), counting
 * the attack's own bonuses. Chosen damage to other Pokemon is not counted.
 */
export function knocksOut(
  state: GameState,
  me: PlayerId,
  entry: ReturnType<typeof usableAttacks>[number],
  slot: 'active' | number,
): boolean {
  const opponent = state.players[other(me)];
  const target = slot === 'active' ? opponent.active : opponent.bench[slot];
  if (!target) return false;
  const damage = estimateAttackDamage(state, me, entry, slot);
  return damage > 0 && damage >= remainingHp(target, state);
}

/**
 * The opposing Benched Pokemon worth gusting up: with it Active the bot takes enough Prizes to win, or 2 or
 * more and more than it can without. Chosen damage counts, so no gust is spent on what an attack
 * can already reach. Null when there is none, or no attack to do it with.
 */
export function gustTarget(
  state: GameState,
  me: PlayerId,
): { benchSlot: number; wins: boolean } | null {
  if (!canAttack(state, me)) return null;
  const attacks = usableAttacks(state, me);
  const prizesLeft = state.players[me].prizes.length;
  const value = (gust: 'active' | number) =>
    Math.max(0, ...attacks.map((entry) => attackOutcome(state, me, entry, gust).prizes));
  const now = value('active');
  if (now >= prizesLeft) return null; // already wins without it
  // Of gusts worth the same, the easier Pokemon by the prize map.
  const ease = targetEase(state, me);
  const found = state.players[other(me)].bench
    .map((_, benchSlot) => ({ benchSlot, prizes: value(benchSlot), ease: ease(benchSlot) }))
    .sort((a, b) => b.prizes - a.prizes || a.ease - b.ease)[0];
  if (!found || found.prizes <= now) return null;
  const wins = found.prizes >= prizesLeft;
  const worth = wins || found.prizes >= 2;
  return worth ? { benchSlot: found.benchSlot, wins } : null;
}

/**
 * A gust for Energy denial (the deck's `gustToStall`): with no Prize to take by a gust, and the board set up,
 * the opposing Benched Pokemon that can't attack and can't pay its retreat, while their Active can attack, so
 * their next attachment goes on retreating instead of attacking. The dearest retreat first. Null for none.
 */
export function stallGust(state: GameState, me: PlayerId): number | null {
  const X = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}).EXP ?? '';
  if (X.includes('setupgust')) {
    const found = setupGust(state, me, X);
    if (found !== null) return found;
  }
  const plan = planFor(state, me);
  if (!plan?.gustToStall || settingUp(state, me)) return null;
  const opponent = other(me);
  const side = state.players[opponent];
  if (!side.active || !hasEnergyToAttack(state, side.active)) return null;
  const found = side.bench
    .map((pokemon, benchSlot) => ({
      benchSlot,
      cost: retreatCostOf(state, opponent, pokemon).cost,
      pokemon,
    }))
    .filter(
      ({ pokemon, cost }) =>
        cost >= 2 && pokemon.energyCards.length < cost && !hasEnergyToAttack(state, pokemon),
    )
    .sort((a, b) => b.cost - a.cost)[0];
  return found ? found.benchSlot : null;
}

/**
 * Experiment (the user's): gust a Benched Pokemon worth 2+ Prizes that the key attack can't Knock Out now but two
 * of them can (with Munkidori's 3 counters each), and that can't use its best attack next turn (one attachment
 * short), so it sits in front taking the first hit and falls with the bench next turn.
 */
function setupGust(state: GameState, me: PlayerId, X: string): number | null {
  const plan = planFor(state, me);
  const key = plan?.keyAttack;
  if (!plan || !key) return null;
  const side = state.players[me];
  const found = keyAttacker(state, me, plan);
  const ready =
    (found && keyAttackThisTurn(state, me, plan, found.pokemon)) ||
    (X.includes('benchdive') &&
      !state.turnFlags.retreated &&
      side.bench.some((p) => p.card.name === key.pokemon && keyAttackThisTurn(state, me, plan, p)));
  if (!ready) return null;
  const damage = CARD_DB[side.deck.concat(side.hand, side.discard).find((id) => CARD_DB[id].name === key.pokemon) ?? '']?.attacks?.find((a) => a.name === key.attack)?.damage
    ?? found?.pokemon.card.attacks?.find((a) => a.name === key.attack)?.damage ?? 200;
  const follow = [side.active, ...side.bench].filter(
    (p) => p?.card.name === 'Munkidori' && p.energyCards.some((id) => CARD_DB[id].name === 'Darkness Energy'),
  ).length * 30;
  const opponent = other(me);
  const best = state.players[opponent].bench
    .map((pokemon, benchSlot) => {
      const hp = remainingHp(pokemon, state);
      const strongest = (pokemon.card.attacks ?? []).reduce(
        (top, a) => ((a.damage ?? 0) > (top?.damage ?? -1) ? a : top),
        undefined as Attack | undefined,
      );
      const cost = strongest?.cost?.length ?? 0;
      const stuck = pokemon.energyCards.length + 1 < cost || X.includes('anyenergy');
      return { benchSlot, prizes: pokemon.card.prizeValue ?? 1, hp, stuck };
    })
    .filter((t) => t.prizes >= 2 && t.hp > damage && t.hp <= 2 * damage + follow && t.stuck)
    .sort((a, b) => b.prizes - a.prizes || a.hp - b.hp)[0];
  return best ? best.benchSlot : null;
}

/** Whether playing this card (every copy in hand: boosts add up) takes Prizes the bot wouldn't otherwise. */
function playingTakesPrizes(state: GameState, me: PlayerId, cardId: string): boolean {
  const prizes = (at: GameState) =>
    Math.max(0, ...usableAttacks(at, me).map((entry) => attackOutcome(at, me, entry).prizes));
  const before = prizes(state);
  let after = state;
  for (let i = 0; i < 4; i += 1) {
    const next = applyAction(after, { type: 'UseTrainer', player: me, cardId });
    if (next === after) break;
    after = next;
    if (prizes(after) > before) return true;
  }
  return false;
}

/**
 * How much the situation calls for this Trainer, lower first, or null when it does nothing useful now (play:
 * keep it; search: take something else if there is anything). `inHand` says it is being played from there.
 */
export function trainerPriority(
  state: GameState,
  me: PlayerId,
  cardId: string,
  inHand: boolean,
): number | null {
  const player = state.players[me];
  const purposes = purposesOf(cardId);
  // The deck's own rules for this card come first.
  const plan = planFor(state, me);
  const all = rulesFor(plan);
  const rules = (all.uses ?? []).filter((rule) => matches(all, rule.card, cardId));
  for (const rule of rules) {
    if (rule.use === 'only' && !holds(state, me, all, rule.when)) return null;
    if (rule.use === 'never' && holds(state, me, all, rule.when)) return null;
    if (rule.use === 'forKnockOut' && inHand) {
      return playingTakesPrizes(state, me, cardId) ? 4 : null;
    }
  }
  if (rules.some((rule) => rule.use === 'fallback')) return 8;
  // 'prefer': ahead of the usual order (after a gust and a saving heal), while its condition holds.
  if (rules.some((rule) => rule.use === 'prefer' && holds(state, me, all, rule.when))) return 0.9;
  // A heal that saves an attacker comes before anything else.
  if (plan && purposes.includes('heal') && savedByHealing(state, me)) return 0.5;
  if (purposes.length === 0) return 5;
  const building = settingUp(state, me);
  const ranked = purposes.flatMap((purpose): number[] => {
    switch (purpose) {
      case 'gust':
        if (state.turnFlags.supporterPlayed) return [];
        if (gustTarget(state, me)) return [0];
        {
          const X = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}).EXP ?? '';
          if (X.includes('gustfirst') && setupGust(state, me, X) !== null) return [0];
        }
        return stallGust(state, me) !== null ? [STALL_GUST] : [];
      case 'draw':
        return [building ? 1 : player.hand.length <= SMALL_HAND ? 3 : 6];
      case 'shuffleDraw': {
        // Not worth throwing a good hand away once set up.
        const small = player.hand.length - (inHand ? 1 : 0) <= SMALL_HAND;
        if (building) return [1];
        if (small) return [3];
        return inHand ? [] : [6];
      }
      case 'search':
        return [building ? 2 : 3];
      case 'energy': {
        const plan = planFor(state, me);
        const wanted = plan
          ? attackerEnergy(state, me, plan) !== null
          : !!player.active && !hasEnergyToAttack(state, player.active);
        return [wanted ? 2 : 5];
      }
      case 'boost':
        return canAttack(state, me) ? [4] : [];
      default:
        return [4];
    }
  });
  return ranked.length > 0 ? Math.min(...ranked) : null;
}

/** Where a gust for Energy denial ranks among the turn's Trainers. */
const STALL_GUST = 2.5;

/** How many other cards a card makes its player discard. */
export const DISCARD_COST: Record<string, number> = { 'Ultra Ball': 2, 'Secret Box': 3 };
const costsDiscards = (cardId: string) => CARD_DB[cardId].name in DISCARD_COST;

/** The order to play Trainers in: Items first (a new hand would lose them), each by what is called for. */
export function trainersToPlay(state: GameState, me: PlayerId, hand: string[]): string[] {
  return hand
    .flatMap((cardId) => {
      const priority = trainerPriority(state, me, cardId, true);
      return priority === null ? [] : [{ cardId, priority }];
    })
    .sort(
      (a, b) =>
        Number(isSupporter(a.cardId)) - Number(isSupporter(b.cardId)) ||
        // A free search may find what a paid one would have been spent on.
        Number(costsDiscards(a.cardId)) - Number(costsDiscards(b.cardId)) ||
        a.priority - b.priority,
    )
    .map((entry) => entry.cardId);
}
