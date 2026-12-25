import { CARD_DB } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { inPlay, other } from '../engine/helpers';
import { abilitiesActive, energyOn, heldTargetFits, retreatCostOf } from '../engine/passives';
import { searchChoices } from '../engine/search';
import type { GameState, PendingAttach, PlayerId, PokemonInPlay } from '../engine/types';
import { bestLine, hitLine } from './koPlan';
import { energyGoal, hasEnergyToAttack, planFor, preEvolutions } from './plan';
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
  if (!line || line.wins) return line ? line.prizes + 10 : 0;
  // (One whose attacker falls next turn for the game is worth less than the same Prizes from another: `better` in koPlan.ts.)
  const theirs = state.players[other(me)].prizes.length;
  const loses = (line.stake ?? 0) >= theirs && line.gives >= theirs;
  return line.prizes - (loses ? 0.5 : 0);
};

/**
 * Attract Customers waits for the card that shuffles the hand away (`shuffles`: one is about to be played): what it found
 * went with the hand (Mega Lucario seed 130000, turn 3: Team Rocket's Petrel, then Unfair Stamp), and after it the
 * Supporter is there to play, or stays for the next turn. Not with a Knock Out or a big hit in reach, with a Boss's
 * Orders it might find too: the loop leaves the Active Spot for those.
 */
export function finderWaits(state: GameState, me: PlayerId, shuffles: () => boolean): boolean {
  const { active, hand, deck } = state.players[me];
  if (!planFor(state, me)?.finderLoop || !active) return false;
  const finds = hasAbility(active, 'Attract Customers');
  if (finds < 0 || abilityUnavailableReason(state, me, 'active', finds) !== null) return false;
  if (!shuffles() || bestLine(state, me) || hitLine(state, me)) return false;
  const boss = deck.find((id) => CARD_DB[id].name === "Boss's Orders");
  if (!boss || state.turnFlags.supporterPlayed) return true;
  const side = state.players[me];
  const found = {
    ...state,
    players: { ...state.players, [me]: { ...side, hand: [...hand, boss] } },
  };
  return !bestLine(found, me);
}

/**
 * The step out and back with nothing to find a Supporter for: Subjugating Chains' Poison puts the damage on an undamaged
 * attacker that its next Hungry Jaws needs (120 without, 270 with), and turns on its Binding Mochi for this attack. Only
 * when it stands the opponent's next turn all the same. (Mega Lucario seed 130003, turn 4: 70 on a Mega Lucario ex, then
 * 120 again, with Tatsugiri and Pecharunt ex on the Bench.)
 */
function gainsPoison(state: GameState, me: PlayerId, inFront: GameState): boolean {
  const { active } = state.players[me];
  if (!active || active.status.includes('Poisoned')) return false;
  const mochi = active.tools.some((id) => CARD_DB[id].name === 'Binding Mochi');
  if (active.damageCounters > 0 && !mochi) return false;
  // (Festival Grounds keeps it from being Poisoned.)
  const back = pushedUp(inFront, me, active.instanceId);
  if (!back?.players[me].active?.status.includes('Poisoned')) return false;
  return threatTo(state, me, active) < remainingHp(active, state) - POISON;
}

/** The board after Subjugating Chains brings this Benched Pokemon up, or null when it can't. */
function pushedUp(state: GameState, me: PlayerId, instanceId: string): GameState | null {
  const { active, bench } = state.players[me];
  const slots: ('active' | number)[] = ['active', ...bench.map((_, i) => i)];
  for (const slot of slots) {
    const index = hasAbility(slot === 'active' ? active : bench[slot], 'Subjugating Chains');
    if (index < 0 || abilityUnavailableReason(state, me, slot, index) !== null) continue;
    const asked = applyAction(state, {
      type: 'UseAbility',
      player: me,
      target: slot,
      abilityIndex: index,
    });
    const pick = asked.pendingChoice?.options.findIndex(
      (o) => o.kind === 'pokemon' && typeof o.slot === 'number' && asked.players[me].bench[o.slot]?.instanceId === instanceId,
    );
    const up =
      pick === undefined || pick < 0
        ? asked
        : applyAction(asked, { type: 'ResolveChoice', player: me, picks: [pick] });
    return up.players[me].active?.instanceId === instanceId ? up : null;
  }
  return null;
}

/** The loop's next move: a missing piece from the hand, the retreat into the finder, or its Ability. */
export function finderStep(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  shuffles: () => boolean = () => false,
): Action | null {
  const loop = plan?.finderLoop;
  const { active, bench, hand, deck, benchLimit } = state.players[me];
  if (!loop || !active) return null;
  const supporters = deck.some((id) => CARD_DB[id].subtypes?.includes('Supporter'));
  const finds = hasAbility(active, 'Attract Customers');
  if (finds >= 0) {
    if (!supporters || finderWaits(state, me, shuffles)) return null;
    return abilityUnavailableReason(state, me, 'active', finds) === null
      ? because('look for the Supporter of the turn (finderStep)', {
          type: 'UseAbility',
          player: me,
          target: 'active',
          abilityIndex: finds,
        } as Action)
      : null;
  }
  // The retreat is for this turn's Supporter (or for the Poison, `poisonStep`), and only an evolved attacker leaves for
  // free.
  if (active.card.name !== loop.attacker) return null;
  if (state.turnFlags.retreated || retreatCostOf(state, me, active).cost > 0) return null;
  if (!supporters || state.turnFlags.supporterPlayed) return poisonStep(state, me);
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
  if (slot < 0 && !benchFinder) return poisonStep(state, me);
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

/** The retreat for `gainsPoison` alone, into the finder when it is there, else Pecharunt ex, else anyone. */
function poisonStep(state: GameState, me: PlayerId): Action | null {
  const { active, bench, hand } = state.players[me];
  if (!active || !hasEnergyToAttack(state, active)) return null;
  // (Not short of Hungry Jaws' Energy with a Poke Pad or a Toxtricity still to play: out first, it came back up before Sinister
  // Surge could charge it on the Bench, or before the Tatsugiri was there to step into. Mega Lucario seeds 1019, turn 8,
  // and 1018, turn 3.)
  const short = active.card.attacks?.some((attack) => attack.cost.length > active.energyCards.length);
  const toPlay = hand.some(
    (id) =>
      CARD_DB[id].name === 'Poké Pad' ||
      (hasSurge(id) && bench.some((_, i) => canEvolve(state, me, id, i))),
  );
  if (short && toPlay) return null;
  const before = bestLine(state, me);
  if (before?.wins) return null;
  const rank = (p: PokemonInPlay) =>
    hasAbility(p, 'Attract Customers') >= 0 ? 0 : hasAbility(p, 'Subjugating Chains') >= 0 ? 1 : 2;
  const [into] = bench
    .map((p, benchIndex) => ({ p, benchIndex, rank: rank(p) }))
    .filter(({ benchIndex }) => retreatUnavailableReason(state, me, benchIndex) === null)
    .sort((a, b) => a.rank - b.rank);
  if (!into) return null;
  const retreat: Action = { type: 'Retreat', player: me, benchIndex: into.benchIndex };
  const inFront = applyAction(state, retreat);
  if (inFront === state || !gainsPoison(state, me, inFront)) return null;
  if (before && worth(inFront, me) < worth(state, me)) return null;
  return because('out and back up Poisoned (poisonStep)', retreat);
}

/** The card has Sinister Surge (Toxtricity). */
const hasSurge = (id: string) => !!CARD_DB[id].abilities?.some((a) => a.name === 'Sinister Surge');

/** What the Poison does by the opponent's next turn. */
const POISON = 10;

/** HP a Sharpedo needs left to be brought up Poisoned. */
const POISON_ROOM = 20;

/**
 * Before Subjugating Chains or a retreat brings an attacker up (`next`): what Sinister Surge needs to charge it while it is still on
 * the Bench. The Surge itself, or the Toxtricity that has it, from the hand or by Poke Pad. (Mega Lucario seed 130001,
 * turn 4: Sharpedo came up with 1 Energy, and only then Poke Pad found the Toxtricity. Hydrapple Meganium seed 130003,
 * turn 8: the same behind a paid retreat, 70 on a Teal Mask Ogerpon ex instead of 270.)
 */
export function chargeFirst(state: GameState, me: PlayerId, next: Action): Action | null {
  const loop = planFor(state, me)?.finderLoop;
  if (!loop) return null;
  if (next.type === 'AttachEnergy') return surgeForMover(state, me, next);
  const { active, bench, hand, deck } = state.players[me];
  if (next.type === 'UseAbility') {
    const user = next.target === 'active' ? active : bench[next.target];
    if (user?.card.abilities?.[next.abilityIndex]?.name !== 'Subjugating Chains') return null;
  } else if (next.type !== 'Retreat' || bench[next.benchIndex]?.card.name !== loop.attacker) {
    return null;
  }
  if (!deck.some((id) => CARD_DB[id].name === 'Darkness Energy')) return null;
  if (surgeTarget(state, me) === null) return null;
  for (const [i, pokemon] of [active, ...bench].entries()) {
    const target = i === 0 ? 'active' : i - 1;
    const abilityIndex = hasAbility(pokemon, 'Sinister Surge');
    if (abilityIndex >= 0 && abilityUnavailableReason(state, me, target, abilityIndex) === null)
      return because('Sinister Surge before the attacker comes up (chargeFirst)', {
        type: 'UseAbility',
        player: me,
        target,
        abilityIndex,
      } as Action);
  }
  const evolves = (at: GameState, id: string) => bench.findIndex((_, i) => canEvolve(at, me, id, i));
  const held = hand.find(hasSurge);
  if (held) {
    const target = evolves(state, held);
    return target < 0
      ? null
      : because('Toxtricity before the attacker comes up (chargeFirst)', {
          type: 'Evolve',
          player: me,
          cardId: held,
          target,
        } as Action);
  }
  // (Poke Pad takes the first Toxtricity, and a Tatsugiri before it.)
  const wanted = deck.find(hasSurge);
  const pad = hand.find((id) => CARD_DB[id].name === 'Poké Pad');
  const names = [active, ...bench].map((p) => p?.card.name);
  if (!wanted || !pad || !names.includes('Tatsugiri') || names.includes('Toxtricity')) return null;
  const side = state.players[me];
  const with1 = {
    ...state,
    players: { ...state.players, [me]: { ...side, hand: [...hand, wanted] } },
  };
  if (!canPlayTrainer(state, me, pad) || evolves(with1, wanted) < 0) return null;
  return because('Poké Pad for the Toxtricity before the attacker comes up (chargeFirst)', {
    type: 'UseTrainer',
    player: me,
    cardId: pad,
  } as Action);
}

/** A Munkidori in play whose Adrena-Brain only waits for the hand's Energy (and none that can use it already). */
function moverWaits(state: GameState, me: PlayerId): boolean {
  if (state.turnFlags.energyAttached) return false;
  // (Where Toxtricity attacks first, the Energy is for it.)
  const plan = planFor(state, me);
  if (plan?.attackers?.main[0] !== plan?.finderLoop?.attacker) return false;
  const { active, bench, hand } = state.players[me];
  const spots: ('active' | number)[] = ['active', ...bench.map((_, i) => i)];
  const movers = spots.filter((at) => hasAbility(at === 'active' ? active : bench[at], 'Adrena-Brain') >= 0);
  const dark = (p: PokemonInPlay | null) => !!p && p.energyCards.some((id) => CARD_DB[id].name === 'Darkness Energy');
  if (movers.some((at) => dark(at === 'active' ? active : bench[at]))) return false;
  const card = hand.find((id) => CARD_DB[id].name === 'Darkness Energy');
  return !!card && movers.some((at) => canAttachEnergy(state, me, card, at));
}

/** Counters Adrena-Brain takes off this attacker after Sinister Surge has put 2 on it: up to 3, all but one. */
const movedAfterSurge = (pokemon: PokemonInPlay) => Math.min(3, pokemon.damageCounters + 1);

/**
 * The hand's Energy was going on the attacker (`next`): Sinister Surge pays for it from the deck instead, and the hand's goes
 * on Munkidori. The owner (2026-12-25): "munkidori exists so it can be attached with dark energy". Adrena-Brain then takes
 * off more than the Surge's 2 counters. (Mega Lucario seed 130005, turn 8: Sharpedo fell to Mega Brave with Premium Power
 * Pro, 300 of the 290 it had left, with Munkidori idle on the Bench.) Only for the same Knock Out.
 */
function surgeForMover(state: GameState, me: PlayerId, next: Action): Action | null {
  if (next.type !== 'AttachEnergy' || typeof next.target !== 'number') return null;
  if (!moverWaits(state, me)) return null;
  const slot = next.target;
  const { active, bench } = state.players[me];
  for (const [i, pokemon] of [active, ...bench].entries()) {
    const target = i === 0 ? 'active' : i - 1;
    const abilityIndex = hasAbility(pokemon, 'Sinister Surge');
    if (abilityIndex < 0 || abilityUnavailableReason(state, me, target, abilityIndex) !== null) continue;
    const use: Action = { type: 'UseAbility', player: me, target, abilityIndex };
    const asked = applyAction(state, use);
    const pick = asked.pendingSearch && searchChoices(asked, asked.pendingSearch).find((c) => c.valid);
    if (!pick) return null;
    const holding = applyAction(asked, { type: 'ResolveSearch', player: me, picks: [pick.index] });
    if (!holding.pendingAttach || surgeTarget(holding, me, holding.pendingAttach) !== slot) return null;
    const charged = applyAction(holding, { type: 'ResolveAttach', player: me, card: 0, target: slot });
    if (worth(charged, me) < worth(state, me)) return null;
    return because('Sinister Surge pays for the attacker, the hand for Munkidori (surgeForMover)', use);
  }
  return null;
}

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
    // (Brought up by Chains, the Poison takes 10 more before it attacks again.)
    const pushed = pokemon.card.name === attacker && pushComing(state, me);
    // (A Carvanha, whose attack also does 10 to itself, was Knocked Out by it: Dragapult seed 130003, turn 8.)
    const grows = preEvolutions(attacker).includes(pokemon.card.name) && chainsReady(state, me);
    if (left <= SURGE_DAMAGE + (pushed ? POISON : grows ? 2 * POISON : 0)) return [];
    const threat = threatTo(state, me, pokemon);
    // (Adrena-Brain takes them off again when the hand's Energy is Munkidori's.)
    const eased = pokemon.card.name === attacker && goal?.short === 1 && moverWaits(state, me);
    const after = left - SURGE_DAMAGE + (eased ? 10 * movedAfterSurge(pokemon) : 0);
    // (Phantom Dive's 6 counters Knock Out a Carvanha with 2 on it, and leave a fresh one with 10 HP.)
    const exposes = (threat < left && threat >= after) || (spread < left && spread >= after);
    let takes = 0;
    let costs = 0;
    if (held) {
      const next = applyAction(state, { type: 'ResolveAttach', player: me, card: 0, target: slot });
      takes = next === state ? 0 : worth(next, me);
      // (Of the same Prizes, the target that leaves the least to play for them: the Toxtricity the Knock Out needed got
      // neither of two Surges, and a Mega Sharpedo ex went up in its place. Festival Lead seed 130000, turn 7.)
      if (takes > 0) costs = bestLine(next, me)?.cost ?? 0;
    }
    // (One about to come up undamaged: the counters add 150 to Hungry Jaws.)
    const primes =
      pokemon.card.name === attacker && pokemon.damageCounters === 0 && pushComing(state, me);
    // (One that is paid for, for when it comes up: 120 on a Mega Lucario ex from a fresh Sharpedo that had stood next to an
    // idle Toxtricity. Mega Lucario seed 130003, turn 10.)
    const later =
      !primes &&
      !!goal &&
      goal.short === 0 &&
      pokemon.card.name === attacker &&
      pokemon.damageCounters === 0 &&
      state.players[me].deck.filter((id) => CARD_DB[id].name === 'Darkness Energy').length >= 2;
    // (One about to come up that this turn's Energy card pays for: the 2 counters are better on another. Mega Lucario seed
    // 130004, turn 5: they put the Active in reach of Mega Brave.)
    const paidByHand =
      pushed &&
      pokemon.damageCounters > 0 &&
      goal?.short === 1 &&
      !eased &&
      !state.turnFlags.energyAttached &&
      state.players[me].hand.some((id) => canAttachEnergy(state, me, id, slot));
    const wants = (!!goal && goal.short > 0 && goal.rank === 0) || primes || later;
    if (takes === 0 && (!wants || (exposes && !held))) return [];
    return [
      {
        slot,
        key: [
          -takes,
          costs,
          Number(!wants),
          Number(later),
          Number(paidByHand),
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
