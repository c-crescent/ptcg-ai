import {
  abilityUnavailableReason,
  handAbilityName,
  handAbilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import {
  applyAction,
  canAttack,
  canEvolve,
  canPayCost,
  canPlayTrainer,
  trainerKind,
  isBasicPokemon,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { attackCostOf, energyOn } from '../engine/passives';
import { heldAttachable } from '../engine/choice';
import { botChoicePicks, botTakesAddon, TRAINER_EFFECTS } from '../engine/effects';
import { picksFitModes, searchChoices, searchLimits, typeKey } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';
import {
  attackerEnergy,
  attackerRank,
  boardSlots,
  boardWant,
  growsInto,
  hasEnergyToAttack,
  isLateGame,
  isLiability,
  planFor,
} from './plan';
import { abilityNeeded, mayBench } from './needs';
import { attackOutcome, bestCopy, compareOutcomes } from './outcome';
import { gustTarget, trainerPriority, trainersToPlay, usableAttacks } from './situation';
import type { DeckStrategy } from './strategy/types';

const BOT_HOLDS = new Set(['Switch', 'Energy Switch', "AZ's Tranquility", 'Surfer']);
/** Abilities the bot leaves alone for now: it would switch out and Poison its own Pokemon every turn. */
const BOT_HOLDS_ABILITIES = new Set(['Subjugating Chains']);

/** Who must act next: a player who has to choose a new Active Pokemon, otherwise whoever's turn it is. */
export function actingPlayer(state: GameState): PlayerId {
  if (state.pendingSearch) return state.pendingSearch.player;
  if (state.pendingChoice) return state.pendingChoice.player;
  if (state.pendingAttach) return state.pendingAttach.player;
  if (state.pendingConfirm) return state.pendingConfirm.player;
  if (state.phase === 'promotion' && state.pendingPromotions.length > 0) {
    return state.pendingPromotions[0];
  }
  return state.turn;
}

/**
 * A searched card that isn't a Pokemon: a Trainer by what the situation calls for (one already in hand
 * after the rest), anything else in between.
 */
function otherScore(state: GameState, me: PlayerId, cardId: string): number {
  if (CARD_DB[cardId].supertype !== 'Trainer') return 204.5;
  const held = state.players[me].hand.some((id) => CARD_DB[id].name === CARD_DB[cardId].name);
  return 200 + (trainerPriority(state, me, cardId, false) ?? 9) + (held ? 20 : 0);
}

/**
 * How much a plan wants a searched card (lower first): what the board is missing, then attackers, then cards
 * that aren't Pokemon, then other Pokemon; a liability late in the game last.
 */
function searchScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  toHand: boolean,
): number {
  const card = CARD_DB[cardId];
  if (card.supertype !== 'Pokemon') return otherScore(state, me, cardId);
  // Taken to the hand, so that playing it gets the Ability the plan needs.
  const inHand = state.players[me].hand.some((id) => CARD_DB[id].name === card.name);
  if (toHand && !inHand && abilityNeeded(state, me, plan, card.name)) return 50;
  if (isLateGame(state) && isLiability(plan, card)) return 1000;
  // A copy already in hand does the job.
  if (inHand) return 250;
  const want = boardWant(boardSlots(plan, state, me), card);
  if (want !== null) return want;
  const goal = growsInto(plan, card.name);
  return goal ? 100 + goal.rank : 300;
}

/**
 * The bot's answer to a deck search it owes: as many valid cards as it may, the Trainers the situation calls
 * for first, and with a plan the Pokemon it wants (otherwise deck order). A liability is not searched onto
 * the Bench late in the game.
 */
export function chooseSearchAction(state: GameState, me: PlayerId): Action | null {
  const search = state.pendingSearch;
  if (!search || search.player !== me) return null;
  const { max } = searchLimits(state, search);
  // Valid cards in deck order; with a "different types" rule a card whose type is already taken is skipped.
  const picks: number[] = [];
  const types = new Set<string>();
  const plan = planFor(state, me);
  const choices = searchChoices(state, search);
  const toHand = search.destination === 'hand';
  const score = (cardId: string) => {
    if (plan) return searchScore(state, me, plan, cardId, toHand);
    return CARD_DB[cardId].supertype === 'Pokemon' ? 204.5 : otherScore(state, me, cardId);
  };
  choices.sort((a, b) => score(a.cardId) - score(b.cardId));
  for (const choice of choices) {
    if (picks.length >= max) break;
    if (!choice.valid) continue;
    const unwanted =
      plan &&
      search.destination === 'bench' &&
      picks.length >= searchLimits(state, search).min &&
      !mayBench(state, me, plan, CARD_DB[choice.cardId]);
    if (unwanted) continue;
    const type = typeKey(CARD_DB[choice.cardId]);
    if (search.distinct === 'type' && types.has(type)) continue;
    // "Basic Pokemon or Evolution Pokemon": a card must fit an alternative together with the earlier picks.
    const chosen = [...picks.map((i) => state.players[me].deck[i]), choice.cardId];
    if (!picksFitModes(search, chosen)) continue;
    types.add(type);
    picks.push(choice.index);
  }
  return { type: 'ResolveSearch', player: me, picks };
}

/**
 * The bot attaches held Energy cards to its Active Pokemon, one by one, and finishes when none are
 * left to attach.
 */
export function chooseAttachAction(state: GameState, me: PlayerId): Action | null {
  const held = state.pendingAttach;
  if (!held || held.player !== me) return null;
  const index = held.cards.findIndex((_, i) => heldAttachable(held, i));
  if (index >= 0) {
    return { type: 'ResolveAttach', player: me, card: index, target: held.fixedTarget ?? 'active' };
  }
  return { type: 'FinishAttach', player: me };
}

/**
 * Not Rapid Vernier (like Switch, it needs a plan), and Snow Sink only on a Stadium that isn't the bot's own.
 */
function botUsesAbility(state: GameState, me: PlayerId, key: string): boolean {
  if (key === 'Iron Leaves ex|Rapid Vernier') return false;
  if (key === 'Chien-Pao|Snow Sink') return state.stadiumOwner !== me;
  return true;
}

/**
 * The bot says yes to an optional Ability that triggers when it plays a Pokemon, and takes an attack's
 * add-on only when it is what finishes the Defending Pokemon.
 */
export function chooseConfirmAction(state: GameState, me: PlayerId): Action | null {
  const confirm = state.pendingConfirm;
  if (!confirm || confirm.player !== me) return null;
  // A second attack (Festival Lead) is always taken; an on-play Ability unless it would work against the bot.
  const yes =
    confirm.attack && !confirm.attack.again
      ? botTakesAddon(state, me, confirm.attack)
      : botUsesAbility(state, me, confirm.key);
  return { type: 'ResolveConfirm', player: me, yes };
}

/** The bot's answer to a choice (target, hand cards, Energy) it owes. */
export function chooseChoiceAction(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (!choice || choice.player !== me) return null;
  // A gust brings up the Pokemon it was played for.
  if (choice.handler === 'bossOrders') {
    const target = gustTarget({ ...state, pendingChoice: null }, me);
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === target?.benchSlot,
    );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'copyAttack') {
    const attacks = choice.options.flatMap((option) => (option.kind === 'attack' ? [option] : []));
    const index = bestCopy({ ...state, pendingChoice: null }, me, attacks);
    return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'copyAttack') {
    const attacks = choice.options.flatMap((option) => (option.kind === 'attack' ? [option] : []));
    const index = bestCopy({ ...state, pendingChoice: null }, me, attacks);
    return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  return { type: 'ResolveChoice', player: me, picks: botChoicePicks(state, choice) };
}

/**
 * Let the bot answer every deck search and choice it owes (used by the store, like its setup). An
 * effect can ask several questions in a row, so this repeats until nothing is pending for the bot.
 */
export function runBotSearch(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 12; guard += 1) {
    const action =
      chooseConfirmAction(current, me) ??
      chooseSearchAction(current, me) ??
      chooseChoiceAction(current, me) ??
      chooseAttachAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}

/** Pick the Benched Pokemon to promote: one that can attack, then more Energy and HP. */
function promotionScore(state: GameState, me: PlayerId, index: number): number {
  const pokemon = state.players[me].bench[index];
  const energy = energyOn(state, pokemon);
  const bestAttack = (pokemon.card.attacks ?? []).reduce(
    (best, attack) =>
      canPayCost(energy, attackCostOf(state, pokemon, attack))
        ? Math.max(best, attack.damage)
        : best,
    0,
  );
  const score =
    bestAttack * 10 +
    energy.length * 15 +
    remainingHp(pokemon, state) / 10 -
    (pokemon.card.prizeValue ?? 1) * 5;
  const plan = planFor(state, me);
  if (!plan) return score;
  const rank = attackerRank(plan, pokemon.card.name);
  const ready = rank !== null && hasEnergyToAttack(state, pokemon);
  const bonus = ready ? (rank === 0 ? 100000 : 50000) : 0;
  const risk = isLiability(plan, pokemon.card) ? (isLateGame(state) ? 1000000 : 50) : 0;
  return score + bonus - risk;
}

/** The bot's choice of new Active after a Knock Out, or null if it has nothing to choose. */
export function choosePromotion(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'promotion' || !state.pendingPromotions.includes(me)) return null;
  const bench = state.players[me].bench;
  if (bench.length === 0) return null;
  let best = 0;
  bench.forEach((_, index) => {
    if (promotionScore(state, me, index) > promotionScore(state, me, best)) best = index;
  });
  return { type: 'Promote', player: me, benchIndex: best };
}

/** Let the bot make any pending promotion choice (used by the store after every change). */
export function runBotPromotions(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 5; guard += 1) {
    const action = choosePromotion(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * The Basic Pokemon card to bench, if any. With a plan: what the board is missing first, then one whose
 * Ability is needed; others only while that leaves room for the rest of the board; no liability late in the
 * game unless its Ability is needed or the Bench is empty.
 */
function basicToBench(state: GameState, me: PlayerId): string | undefined {
  const player = state.players[me];
  if (player.bench.length >= player.benchLimit) return undefined;
  const basics = player.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
  const plan = planFor(state, me);
  if (!plan) return basics[0];
  const slots = boardSlots(plan, state, me);
  const allowed = basics.filter((id) => mayBench(state, me, plan, CARD_DB[id]));
  const wanted = allowed
    .flatMap((id) => {
      const want = boardWant(slots, CARD_DB[id]);
      return want === null ? [] : [{ id, want }];
    })
    .sort((a, b) => a.want - b.want);
  if (wanted.length > 0) return wanted[0].id;
  const needed = allowed.find((id) => abilityNeeded(state, me, plan, CARD_DB[id].name));
  if (needed) return needed;
  const toFill = slots.filter((slot) => slot.occupant === null).length;
  const spare = player.benchLimit - player.bench.length > toFill;
  return spare || player.bench.length === 0 ? allowed[0] : undefined;
}

/** The evolutions in hand in the order to make them: what the board wants, then toward an attacker. */
function evolutionOrder(state: GameState, me: PlayerId): string[] {
  const hand = state.players[me].hand;
  const plan = planFor(state, me);
  if (!plan) return hand;
  const slots = boardSlots(plan, state, me);
  const score = (id: string) =>
    boardWant(slots, CARD_DB[id]) ?? (growsInto(plan, CARD_DB[id].name) ? 100 : 200);
  return hand.slice().sort((a, b) => score(a) - score(b));
}

/**
 * A retreat the plan calls for: into an attacker that has its Energy when the Active isn't one, or to get a
 * liability out of the Active Spot late in the game.
 */
function planRetreat(state: GameState, me: PlayerId): Action | null {
  const plan = planFor(state, me);
  const { active, bench } = state.players[me];
  if (!plan || !active || state.turnNumber === 1) return null;
  if (attackerRank(plan, active.card.name) !== null && hasEnergyToAttack(state, active)) {
    return null;
  }
  const late = isLateGame(state);
  const hiding = late && isLiability(plan, active.card);
  const options = bench
    .map((pokemon, benchIndex) => ({
      benchIndex,
      pokemon,
      rank:
        attackerRank(plan, pokemon.card.name) !== null && hasEnergyToAttack(state, pokemon)
          ? attackerRank(plan, pokemon.card.name)!
          : 2,
    }))
    .filter(({ pokemon, benchIndex, rank }) => {
      if (late && isLiability(plan, pokemon.card)) return false;
      if (rank === 2 && !hiding) return false;
      return retreatUnavailableReason(state, me, benchIndex) === null;
    })
    .sort((a, b) => a.rank - b.rank);
  return options.length > 0
    ? { type: 'Retreat', player: me, benchIndex: options[0].benchIndex }
    : null;
}

/**
 * Greedy bot. Attacking ends the turn, so it develops first (evolve, use Abilities, attach Energy,
 * bench Basics, play Trainers), then attacks with the affordable attack that does the most, otherwise passes.
 * Deterministic given the state, so it is easy to test and can later be swapped for a searching AI.
 */
export function chooseAction(state: GameState, me: PlayerId): Action {
  if (state.pendingSearch || state.pendingChoice || state.pendingAttach || state.pendingConfirm) {
    return (
      chooseConfirmAction(state, me) ??
      chooseSearchAction(state, me) ??
      chooseChoiceAction(state, me) ??
      chooseAttachAction(state, me) ?? { type: 'EndTurn', player: me }
    );
  }
  if (state.phase === 'promotion') {
    // Only the players with a pending choice can act; anyone else just waits (a rejected no-op).
    return choosePromotion(state, me) ?? { type: 'EndTurn', player: me };
  }
  const player = state.players[me];
  const active = player.active;
  const opponentActive = state.players[other(me)].active;

  const plan = planFor(state, me);

  // Abilities that work from the hand (they are free, like the ones in play).
  for (const cardId of player.hand) {
    if (
      handAbilityName(cardId) &&
      handAbilityUnavailableReason(state, me, cardId) === null &&
      (!plan || mayBench(state, me, plan, CARD_DB[cardId]))
    ) {
      return { type: 'UseAbilityFromHand', player: me, cardId };
    }
  }

  // Evolve anything that can evolve (Active first, then the Bench).
  const targets: ('active' | number)[] = ['active', ...player.bench.map((_, index) => index)];
  for (const cardId of evolutionOrder(state, me)) {
    for (const target of targets) {
      if (canEvolve(state, me, cardId, target)) {
        return { type: 'Evolve', player: me, cardId, target };
      }
    }
  }

  // Use any Ability that is available (they are free: using one does not end the turn).
  for (const target of targets) {
    const pokemon = target === 'active' ? active : player.bench[target];
    for (let index = 0; index < (pokemon?.card.abilities?.length ?? 0); index += 1) {
      if (
        !BOT_HOLDS_ABILITIES.has(pokemon!.card.abilities![index].name) &&
        abilityUnavailableReason(state, me, target, index) === null
      ) {
        return { type: 'UseAbility', player: me, target, abilityIndex: index };
      }
    }
  }

  // The Stadium's effect, when there is one the bot can use (Community Center after a Supporter).
  // (Not Academy at Night: putting a card back is only worth it with a plan for the top of the deck.)
  if (
    stadiumEffectName(state) &&
    stadiumEffectName(state) !== 'Academy at Night' &&
    stadiumEffectUnavailableReason(state, me) === null
  ) {
    return { type: 'UseStadium', player: me };
  }

  if (active && !state.turnFlags.energyAttached) {
    const toAttacker = plan ? attackerEnergy(state, me, plan) : null;
    if (toAttacker) return { type: 'AttachEnergy', player: me, ...toAttacker };
    const energyCard = player.hand.find((id) => CARD_DB[id].supertype === 'Energy');
    if (energyCard) {
      return { type: 'AttachEnergy', player: me, cardId: energyCard, target: 'active' };
    }
  }

  const basic = basicToBench(state, me);
  if (basic) {
    return { type: 'PlayBasicToBench', player: me, cardId: basic };
  }

  // Only Trainers the rules currently allow (Supporter/Stadium limits, first-turn Supporter ban).
  // Items and Supporters whose effect isn't implemented yet would just be thrown away.
  // (Switch and Energy Switch need a plan the bot doesn't have yet, so it keeps them.)
  const worthPlaying = (id: string) =>
    trainerKind(CARD_DB[id]) === 'Stadium' ||
    (CARD_DB[id].name in TRAINER_EFFECTS && !BOT_HOLDS.has(CARD_DB[id].name));
  // A retreat comes first, so what a gust or a boost is for is judged with the Pokemon that will attack.
  const retreat = planRetreat(state, me);
  if (retreat) return retreat;

  const playable = player.hand.filter((id) => worthPlaying(id) && canPlayTrainer(state, me, id));
  const trainer = trainersToPlay(state, me, playable)[0];
  if (trainer) {
    return { type: 'UseTrainer', player: me, cardId: trainer };
  }

  if (active && opponentActive && canAttack(state, me)) {
    // Its own attacks and any it can borrow (Memory Helix): the one that takes the most Prizes, then does the
    // most damage (the printed number settles a tie).
    const [best] = usableAttacks(state, me)
      .map((entry) => ({ ...entry, outcome: attackOutcome(state, me, entry) }))
      .sort((a, b) => compareOutcomes(b.outcome, a.outcome) || b.attack.damage - a.attack.damage);
    if (best) {
      return {
        type: 'Attack',
        player: me,
        attackIndex: best.index,
        benchSource: best.benchSource,
      };
    }
  }

  return { type: 'EndTurn', player: me };
}

/** Prefer a Basic that gives up fewer Prizes, then the one with the most HP. */
function activeScore(cardId: string): number {
  const card = CARD_DB[cardId];
  const hasAttack = (card.attacks?.length ?? 0) > 0 ? 1 : 0;
  return hasAttack * 100000 - (card.prizeValue ?? 1) * 1000 + (card.hp ?? 0);
}

/**
 * The bot's next setup step, or null when it has nothing to do right now (waiting for the
 * opponent's first-player choice, or already ready). Setup is bookkeeping, so this never searches.
 */
export function chooseSetupAction(state: GameState, me: PlayerId): Action | null {
  const setup = state.setup;
  if (state.phase !== 'setup' || !setup) return null;

  if (state.firstPlayer === null) {
    return setup.coinWinner === me ? { type: 'ChooseFirst', player: me, first: me } : null;
  }

  const stage = setup.stage[me];
  if (stage === 'ready') return null;
  const player = state.players[me];

  if (stage === 'bonus' && setup.bonusDraws[me] > 0) {
    return { type: 'DrawMulliganBonus', player: me, count: setup.bonusDraws[me] };
  }

  const basics = player.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
  if (stage === 'place' && !player.active) {
    const best = basics.reduce((a, b) => (activeScore(b) > activeScore(a) ? b : a));
    return { type: 'SetActive', player: me, cardId: best };
  }
  const bench = basicToBench(state, me);
  if (bench) {
    return { type: 'PlayBasicToBench', player: me, cardId: bench };
  }
  return { type: 'ConfirmSetup', player: me };
}

/** Run every setup step the bot can take right now (used when a game is created). */
export function runBotSetup(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 60; guard += 1) {
    const action = chooseSetupAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}
