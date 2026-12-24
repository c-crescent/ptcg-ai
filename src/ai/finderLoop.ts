import { CARD_DB } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canPlayBasicToBench,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { inPlay, other } from '../engine/helpers';
import { abilitiesActive, energyOn, heldTargetFits, retreatCostOf } from '../engine/passives';
import { searchChoices } from '../engine/search';
import type { GameState, PendingAttach, PlayerId, PokemonInPlay } from '../engine/types';
import { bestLine } from './koPlan';
import { energyGoal, hasEnergyToAttack, planFor } from './plan';
import { benchCounterDamage } from './matchup';
import { newHandBetter } from './deadHand';
import { settingUp } from './situation';
import type { DeckStrategy } from './strategy/types';
import { threatTo } from './threat';
import { because } from './why';

/**
 * Mega Sharpedo's turn, as the owner described it (2026-12-24): the evolved Sharpedo retreats for free into Tatsugiri,
 * Attract Customers finds the Supporter of the turn, and Pecharunt ex's Subjugating Chains brings a Sharpedo back up,
 * Poisoned. Toxtricity's Sinister Surge only reaches the Bench, so it charges Sharpedo while it is there. The Knock Out
 * search (`surged`, `chained` in koPlan.ts) and `planRetreat` play the way back up.
 */

const hasAbility = (pokemon: PokemonInPlay | null | undefined, name: string) =>
  pokemon?.card.abilities?.findIndex((ability) => ability.name === name) ?? -1;

/** Subjugating Chains can be used now (by a Pecharunt ex in front too: it swaps itself out). */
function chainsReady(state: GameState, me: PlayerId): boolean {
  const { active, bench } = state.players[me];
  const can = (pokemon: PokemonInPlay | null, slot: 'active' | number) => {
    const index = hasAbility(pokemon, 'Subjugating Chains');
    return index >= 0 && abilityUnavailableReason(state, me, slot, index) === null;
  };
  return can(active, 'active') || bench.some(can);
}

const worth = (state: GameState, me: PlayerId) => {
  const line = bestLine(state, me);
  return line ? line.prizes + (line.wins ? 10 : 0) : 0;
};

/** The loop's next move: a missing piece from the hand, the retreat into the finder, or its Ability. */
export function finderStep(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): Action | null {
  const loop = plan?.finderLoop;
  const { active, bench, hand, deck, benchLimit } = state.players[me];
  if (!loop || !active) return null;
  if (!deck.some((id) => CARD_DB[id].subtypes?.includes('Supporter'))) return null;
  const finds = hasAbility(active, 'Attract Customers');
  if (finds >= 0) {
    return abilityUnavailableReason(state, me, 'active', finds) === null
      ? because('look for the Supporter of the turn (finderStep)', {
          type: 'UseAbility',
          player: me,
          target: 'active',
          abilityIndex: finds,
        } as Action)
      : null;
  }
  // The retreat is for this turn's Supporter, and only an evolved attacker leaves for free.
  if (active.card.name !== loop.attacker || state.turnFlags.supporterPlayed) return null;
  if (state.turnFlags.retreated || retreatCostOf(state, me, active).cost > 0) return null;
  const fromHand = (name: string): Action | null => {
    const cardId = hand.find(
      (id) => CARD_DB[id].name === name && canPlayBasicToBench(state, me, id),
    );
    return cardId && bench.length < benchLimit
      ? { type: 'PlayBasicToBench', player: me, cardId }
      : null;
  };
  const slot = bench.findIndex(
    (p) => p.card.name === loop.finder && hasAbility(p, 'Attract Customers') >= 0,
  );
  const benchFinder = slot < 0 ? fromHand(loop.finder) : null;
  if (slot < 0 && !benchFinder) return null;
  const pusherOut = bench.some((p) => hasAbility(p, 'Subjugating Chains') >= 0);
  const benchPusher = pusherOut ? null : fromHand('Pecharunt ex');
  // With no way back up, only a Sharpedo that can't attack this turn steps aside.
  const attacks =
    hasEnergyToAttack(state, active) ||
    hand.some(
      (id) => CARD_DB[id].supertype === 'Energy' && canAttachEnergy(state, me, id, 'active'),
    );
  // (The Poison would Knock it Out before the opponent does.)
  const sturdy = remainingHp(active, state) > POISON_ROOM;
  if (benchFinder || benchPusher) {
    if (attacks && !(sturdy && (benchPusher || pusherOut))) return null;
    return because('a piece of the loop down first (finderStep)', benchFinder ?? benchPusher!);
  }
  if (!abilitiesActive(state, bench[slot])) return null;
  if (retreatUnavailableReason(state, me, slot) !== null) return null;
  const retreat: Action = { type: 'Retreat', player: me, benchIndex: slot };
  const inFront = applyAction(state, retreat);
  const ability = hasAbility(inFront.players[me].active, 'Attract Customers');
  if (ability < 0 || abilityUnavailableReason(inFront, me, 'active', ability) !== null) return null;
  // (Read after the retreat: Sharpedo may be the only one Chains can bring up.)
  if (attacks && !(sturdy && chainsReady(inFront, me))) return null;
  const before = bestLine(state, me);
  if (before?.wins) return null;
  // (Never at the price of a Knock Out the Active has now.)
  if (before && worth(inFront, me) < worth(state, me)) return null;
  return because('step back into the finder (finderStep)', retreat);
}

/** HP a Sharpedo needs left to be brought up Poisoned. */
const POISON_ROOM = 20;

/** An attacker on the Bench is still to be brought up by Chains this turn: what moves counters or needs the Active waits. */
export function pushComing(state: GameState, me: PlayerId): boolean {
  const plan = planFor(state, me);
  const { active, bench } = state.players[me];
  return (
    !!plan?.finderLoop &&
    active?.card.name !== plan.finderLoop.attacker &&
    bench.some((p) => p.card.name === plan.finderLoop!.attacker && hasEnergyToAttack(state, p)) &&
    chainsReady(state, me)
  );
}

/**
 * The Supporter Attract Customers takes: one that makes this turn's Knock Out better, else the one the turn wants
 * (Lillie's Determination for an unfinished board or a small hand, Boss's Orders to hold), one not already in hand first.
 */
export function finderPick(state: GameState, me: PlayerId): number[] | null {
  const search = state.pendingSearch;
  if (search?.source !== 'Attract Customers' || !planFor(state, me)?.finderLoop) return null;
  const found = searchChoices(state, search).filter((choice) => choice.valid);
  if (found.length === 0) return null;
  const { hand } = state.players[me];
  const building = settingUp(state, me) || hand.length <= 4;
  const wanted = building
    ? ["Lillie's Determination", "Team Rocket's Petrel", 'Judge', "Boss's Orders"]
    : ["Boss's Orders", "Lillie's Determination", "Team Rocket's Petrel", 'Judge'];
  const scored = found.map((choice) => {
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks: [choice.index] });
    const { name } = CARD_DB[choice.cardId];
    const held = hand.some((id) => CARD_DB[id].name === name) ? 5 : 0;
    const spent = name === 'Judge' && newHandBetter(state, me) ? -2 : 0;
    return {
      index: choice.index,
      takes: next === state ? 0 : worth(next, me),
      rank: (wanted.indexOf(name) + 1 || 9) + held + spent,
    };
  });
  scored.sort((a, b) => b.takes - a.takes || a.rank - b.rank);
  return [scored[0].index];
}

/** How much damage Sinister Surge's 2 counters do to what it charges. */
const SURGE_DAMAGE = 20;

/**
 * The Benched Pokemon Sinister Surge charges, or null for none: the attacker closest to its dearest attack, evolved ones
 * first, not one the 2 counters put in reach of a Knock Out it would survive. With the Energy in hand (`held`), the one
 * that makes the best Knock Out this turn comes first.
 */
export function surgeTarget(
  state: GameState,
  me: PlayerId,
  held: PendingAttach | null = null,
): number | null {
  const plan = planFor(state, me);
  if (!plan?.finderLoop) return null;
  const attacker = plan.finderLoop.attacker;
  const theirs = inPlay(state, other(me));
  const spread = Math.max(
    benchCounterDamage(state, me),
    theirs.some((p) => p.card.name === 'Drakloak') ? 60 : 0,
  );
  const options = state.players[me].bench.flatMap((pokemon, slot) => {
    if (held ? !heldTargetFits(held, pokemon) : pokemon.card.type !== 'Darkness') return [];
    const goal = energyGoal(state, plan, pokemon);
    const left = remainingHp(pokemon, state);
    if (left <= SURGE_DAMAGE) return [];
    const threat = threatTo(state, me, pokemon);
    const after = left - SURGE_DAMAGE;
    // (Phantom Dive's 6 counters Knock Out a Carvanha with 2 on it, and leave a fresh one with 10 HP.)
    const exposes = (threat < left && threat >= after) || (spread < left && spread >= after);
    let takes = 0;
    if (held) {
      const next = applyAction(state, { type: 'ResolveAttach', player: me, card: 0, target: slot });
      takes = next === state ? 0 : worth(next, me);
    }
    // (One about to come up undamaged: the counters add 150 to Hungry Jaws.)
    const primes =
      pokemon.card.name === attacker && pokemon.damageCounters === 0 && pushComing(state, me);
    const wants = (!!goal && goal.short > 0 && goal.rank === 0) || primes;
    if (takes === 0 && (!wants || (exposes && !held))) return [];
    return [
      {
        slot,
        key: [
          -takes,
          Number(!wants),
          Number(exposes),
          Number(!goal?.evolved),
          Number(pokemon.card.name !== attacker && !!goal?.evolved && goal.name === attacker),
          -energyOn(state, pokemon).length,
        ],
      },
    ];
  });
  options.sort((a, b) => {
    const at = a.key.findIndex((value, i) => value !== b.key[i]);
    return at < 0 ? 0 : a.key[at] - b.key[at];
  });
  return options[0]?.slot ?? null;
}
